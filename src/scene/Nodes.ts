import { Color3, type Material, Mesh, MeshBuilder, TransformNode, Vector3 } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { oreMat, RAIL_Z, mat, trackZ } from "./EnvironmentBuilder.ts";
import { ZONES, zoneOpen } from "./Zones.ts";
import { bus } from "../core/EventBus.ts";
import { state } from "../core/GameState.ts";
import { floorHeight, rockLump } from "./Cave.ts";
import { softPool } from "./Props.ts";

/* Gisements posés au sol : on les pioche, ils s'épuisent puis repoussent. */
export interface OreNode {
    id: number; zone: number; root: TransformNode; pos: Vector3; hp: number; max: number; timer: number;
    chunks: TransformNode[]; glow: TransformNode;
    /** Tressaillement après un coup (1 juste après, puis décroît vers 0). */
    kick: number;
    /** Minerai de mauvaise qualité (gris, terne) : chaque coup rapporte moitié moins. */
    poor: boolean;
    /** Cristaux du gisement, pour changer leur matériau quand il repousse (riche ou pauvre). */
    crystals: { mesh: Mesh; good: Material }[];
    /** Durée totale de la repousse en cours (pour la jauge). */
    regrow: number;
    /** Jauge au-dessus du gisement : fond sombre et barre de remplissage. */
    bar: TransformNode; fill: Mesh;
}
export const nodes: OreNode[] = [];
const MAX_HP = 14;
/* Plus on descend, plus c'est riche : chaque coup de pioche rapporte plus, et les gisements sont plus gros.
   Au fond (zones 3 et 4), on trouve un autre minerai, vert et lumineux : de l'uranium, qui rapporte bien plus à chaque coup. */
export const ZONE_RICH = [1, 1.5, 1.5, 2, 2.5];
/** Le minerai d'une zone est de l'uranium (zones du fond). */
export const isUranium = (zone: number): boolean => zone >= 3;
const uraniumMat = mat("uranium", "#7dff6a", { emissive: new Color3(0.25, 0.9, 0.2) });
const RESPAWN = 14;          // secondes avant qu'un gisement épuisé repousse (moins avec la prospection)
/* Minerai de mauvaise qualité : gris, sans éclat, il rapporte moitié moins par coup.
   Il est courant dans la première galerie (1 gisement sur 3) et très rare dans les galeries rouvertes (1 sur 25).
   Le tirage est refait chaque fois que le gisement repousse. */
const poorMat = mat("poorOre", "#6d6a66", { spec: 0.05 });
const POOR_CHANCE = (zone: number): number => (zone === 0 ? 0.33 : 0.04);
/** Coefficient de rendement d'un gisement (moitié moins pour le minerai pauvre). */
export const nodeYield = (id: number): number => (nodes[id]?.poor ? 0.5 : 1);
function setPoor(n: OreNode, poor: boolean): void {
    n.poor = poor;
    for (const c of n.crystals) c.mesh.material = poor ? poorMat : c.good;
    n.glow.getChildMeshes().forEach(m => m.visibility = poor ? 0.35 : 1);   // halo très faible : il brille moins
}
/* matériaux des jauges : couleurs pleines, non éclairées, pour rester lisibles dans l'ombre */
function flat(name: string, hex: string): Material {
    const m = mat(name, hex, { emissive: Color3.FromHexString(hex) });
    m.disableLighting = true;
    return m;
}
const barBack = flat("barBack", "#14110e"), barOre = flat("barOre", "#ff9a3c"), barUranium = flat("barUranium", "#7dff6a");
const barPoor = flat("barPoor", "#9a958e"), barRegrow = flat("barRegrow", "#5a8ad0");
const veinGlow = mat("veinGlow", "#ffb060", { emissive: new Color3(0.9, 0.45, 0.15) });
veinGlow.alpha = 0.16;
veinGlow.disableLighting = true;


let seed = 777;
const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const taken: Vector3[] = [];
for (const Z of ZONES) {
let guard = 0, made = 0;
while (made < Z.nodeCount && guard++ < 800) {
    const x = Z.nodes.x0 + r() * (Z.nodes.x1 - Z.nodes.x0);
    const z = Z.nodes.z0 + r() * (Z.nodes.z1 - Z.nodes.z0);
    if (Math.abs(z - trackZ(x)) < 2.4 && x > -33) continue;  // couloir de la voie (suit ses courbes)
    if (x < -25 && x > -33 && Math.abs(z - RAIL_Z) < 5) continue; // autour de l'extracteur
    if (taken.some(t => Math.hypot(t.x - x, t.z - z) < 3.4)) continue;
    taken.push(new Vector3(x, 0, z));
    const root = new TransformNode("node." + nodes.length, scene);
    root.position.set(x, 0, z);
    root.rotation.y = r() * 6.28;
    const chunks: TransformNode[] = [];
    const crystals: OreNode["crystals"] = [];
    root.position.y = floorHeight(x, z);
    // socle de roche
    for (let i = 0; i < 3; i++) {
        const l = rockLump(0.5, 3, nodes.length * 3 + i, 0.75);
        const sc = 0.65 + r() * 0.5;
        l.parent = root;
        l.position.set((r() - 0.5) * 0.9, 0.2 * sc, (r() - 0.5) * 0.9);
        l.scaling.setAll(sc);
        l.isPickable = false;
    }
    // cristaux de minerai : prismes effilés qui sortent de la roche
    for (let i = 0; i < 6; i++) {
        const len = 0.3 + r() * 0.4;
        const c = MeshBuilder.CreateCylinder("nodeOre", { diameterTop: 0.0, diameterBottom: 0.14 + r() * 0.16, height: len, tessellation: 5 }, scene);
        c.material = isUranium(Z.id) ? uraniumMat : oreMat;
        c.parent = root;
        c.position.set((r() - 0.5) * 1.0, 0.3 + len * 0.4, (r() - 0.5) * 1.0);
        c.rotation.set((r() - 0.5) * 0.8, r() * 6, (r() - 0.5) * 0.8);
        c.isPickable = false;
        chunks.push(c);
        crystals.push({ mesh: c, good: c.material! });
    }
    // halo chaud : fait ressortir le gisement dans l'ombre
    const glow = new TransformNode("nodeGlow", scene);
    glow.parent = root;
    softPool(3.2, glow, 0.5);
    const hit = MeshBuilder.CreateSphere("nodeHit", { diameter: 2.1, segments: 6 }, scene);
    hit.position.y = 0.6;
    hit.parent = root;
    hit.visibility = 0.001;
    hit.metadata = { act: "node", id: nodes.length };
    // jauge : ce qu'il reste dans le gisement (ou, s'il est épuisé, l'avancée de la repousse)
    const bar = new TransformNode("nodeBar", scene);
    bar.parent = root;
    bar.position.y = 1.55;
    bar.billboardMode = Mesh.BILLBOARDMODE_ALL;              // toujours tournée vers la caméra
    const back = MeshBuilder.CreatePlane("nodeBarBack", { width: 0.9, height: 0.12 }, scene);
    back.material = barBack; back.parent = bar; back.isPickable = false;
    const fill = MeshBuilder.CreatePlane("nodeBarFill", { width: 0.86, height: 0.08 }, scene);
    fill.parent = bar; fill.position.z = -0.01; fill.isPickable = false;
    fill.setPivotPoint(new Vector3(-0.43, 0, 0));            // la barre se remplit de gauche à droite
    made++;
    root.setEnabled(zoneOpen(Z.id));
    const hp = Math.round(MAX_HP * ZONE_RICH[Z.id]);
    const node: OreNode = { id: nodes.length, zone: Z.id, root, pos: new Vector3(x, root.position.y, z), hp, max: hp, timer: 0, chunks, glow, kick: 0, poor: false, crystals, regrow: RESPAWN, bar, fill };
    setPoor(node, r() < POOR_CHANCE(Z.id));
    nodes.push(node);
}
}

/** Retire du minerai au gisement ; renvoie la quantité effectivement obtenue. */
export function hitNode(id: number, amount: number): number {
    const n = nodes[id];
    if (!n || n.hp <= 0) return 0;
    const got = Math.min(amount, n.hp);
    n.hp -= got;
    n.kick = 1;
    // la prospection géologique fait repousser les gisements plus vite
    if (n.hp <= 0) { n.timer = n.regrow = RESPAWN / (1 + 0.35 * state.lv.rich); setLook(n); }
    return got;
}
export const nodeDepleted = (id: number): boolean => !nodes[id] || nodes[id].hp <= 0;

function setLook(n: OreNode): void {
    const k = n.hp <= 0 ? 0 : Math.max(0.35, n.hp / n.max);
    n.chunks.forEach((c, i) => c.setEnabled(n.hp > 0 && i < Math.ceil(k * n.chunks.length)));
    n.glow.setEnabled(n.hp > 0);
}

/** Secondes avant que le gisement « id » repousse (0 s'il n'est pas épuisé). */
export const regrowLeft = (id: number): number => Math.max(0, nodes[id]?.hp > 0 ? 0 : nodes[id]?.timer ?? 0);

/** Couleur de la jauge selon le minerai : orange (fer), vert (uranium), gris (minerai pauvre), bleu (repousse). */
function barColor(n: OreNode): Material { return n.hp <= 0 ? barRegrow : n.poor ? barPoor : isUranium(n.zone) ? barUranium : barOre; }

/** Appelé à chaque image. near : position du mineur (les jauges ne s'affichent que près de lui). */
export function updateNodes(dt: number, near?: Vector3): void {
    for (const n of nodes) {
        // jauge visible à moins de 7 m du mineur
        const show = !!near && Math.hypot(near.x - n.pos.x, near.z - n.pos.z) < 7;
        n.bar.setEnabled(show);
        if (show) {
            const k = n.hp > 0 ? n.hp / n.max : 1 - n.timer / Math.max(0.1, n.regrow);
            n.fill.scaling.x = Math.max(0.02, k);
            n.fill.material = barColor(n);
        }
        // tressaillement : le gisement s'écrase un peu puis reprend sa forme
        if (n.kick > 0) {
            n.kick = Math.max(0, n.kick - dt * 5);
            const s = 1 - 0.09 * n.kick * Math.cos(n.kick * 9);
            n.root.scaling.set(1 + (1 - s) * 0.6, s, 1 + (1 - s) * 0.6);
        }
        if (n.hp <= 0) {
            n.timer -= dt;
            if (n.timer <= 0) { n.max = Math.round((MAX_HP + 3 * state.lv.rich) * ZONE_RICH[n.zone]); n.hp = n.max; setPoor(n, Math.random() < POOR_CHANCE(n.zone)); setLook(n); }
        } else if (n.hp < n.max) setLook(n);
    }
}

/** Les gisements d'une zone n'apparaissent qu'une fois la zone ouverte. */
bus.on("ZONE_OPENED", () => { for (const o of nodes) o.root.setEnabled(zoneOpen(o.zone)); });
