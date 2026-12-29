import { MeshBuilder, TransformNode, Vector3 } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { mat, miningBurst, woodMat } from "./EnvironmentBuilder.ts";
import { floorHeight } from "./Cave.ts";
import { openInside, zoneOpen, ZONES } from "./Zones.ts";
import { trackZ } from "./Layout.ts";
import { nodes } from "./Nodes.ts";
import { state } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";
import { HIDDEN_ORDER } from "../data/ExtraTexts.ts";

/* Tas de décombres : des éboulis de pierres sans minerai, avec parfois une planche cassée.
   On les casse à la pioche (quelques coups). Il n'y a rien à vendre dedans… mais certains cachent un objet
   oublié (une montre, une médaille, une photo…) qui réveille un souvenir de Volkov : un flashback (ui/Flashback.ts),
   puis l'objet est rangé dans le registre, au chapitre « Souvenirs ».
   Les tas cassés le restent (sauvegardés dans state.debrisDone). */

const HITS = 3;                                         // coups de pioche pour casser un tas
const PER_ZONE = [3, 2, 2, 2, 1];                       // nombre de tas par galerie (10 en tout)
const rockMat = mat("debrisRock", "#57524c", { spec: 0.04 });
const rockDark = mat("debrisRockDark", "#3f3b37", { spec: 0.04 });

interface Pile { id: number; zone: number; root: TransformNode; pos: Vector3; hp: number; kick: number }
export const piles: Pile[] = [];

// tirage pseudo-aléatoire fixe : les tas sont toujours aux mêmes endroits d'une partie à l'autre
let seed = 917;
const r = (): number => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

/** Un endroit libre : dans la galerie, loin des gisements, de la voie et des autres tas. */
function freeSpot(zone: number): [number, number] | null {
    const b = ZONES[zone].nodes;
    for (let tries = 0; tries < 200; tries++) {
        const x = b.x0 + r() * (b.x1 - b.x0), z = b.z0 + r() * (b.z1 - b.z0);
        if (!openInside(x, z) || !openInside(x + 0.8, z) || !openInside(x - 0.8, z) || !openInside(x, z + 0.8) || !openInside(x, z - 0.8)) continue;
        if (zone === 0 && Math.abs(z - trackZ(x)) < 1.8) continue;         // pas sur la voie du convoi
        if (zone === 0 && x > -9) continue;                                // pas à côté du quai et du bureau
        if (nodes.some(n => Math.hypot(n.pos.x - x, n.pos.z - z) < 2.2)) continue;
        if (piles.some(p => Math.hypot(p.pos.x - x, p.pos.z - z) < 3)) continue;
        return [x, z];
    }
    return null;
}

/** Construit un tas : 6 à 8 pierres anguleuses empilées, et parfois une planche d'étai cassée. */
function buildPile(zone: number, x: number, z: number): void {
    const id = piles.length;
    const root = new TransformNode("debris" + id, scene);
    root.position.set(x, floorHeight(x, z), z);
    const n = 6 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
        const s = 0.28 + r() * 0.32;
        const rock = MeshBuilder.CreatePolyhedron("debrisRock", { type: 2, size: s / 2 }, scene);
        const a = r() * Math.PI * 2, d = i < 2 ? 0 : 0.2 + r() * 0.35;
        rock.position.set(Math.cos(a) * d, s * 0.35 + (i < 2 ? 0.12 : 0), Math.sin(a) * d);
        rock.rotation.set(r() * 3, r() * 3, r() * 3);
        rock.scaling.y = 0.7;
        rock.material = r() < 0.5 ? rockMat : rockDark;
        rock.parent = root;
    }
    if (r() < 0.6) {
        const plank = MeshBuilder.CreateBox("debrisPlank", { width: 1.1, height: 0.06, depth: 0.16 }, scene);
        plank.position.set(0, 0.32, 0.05);
        plank.rotation.set(0.15, r() * 3, 0.35);
        plank.material = woodMat;
        plank.parent = root;
    }
    for (const m of root.getChildMeshes()) m.metadata = { act: "debris", id };
    piles.push({ id, zone, root, pos: new Vector3(x, root.position.y, z), hp: HITS, kick: 0 });
}
PER_ZONE.forEach((count, zone) => { for (let i = 0; i < count; i++) { const p = freeSpot(zone); if (p) buildPile(zone, p[0], p[1]); } });

/** Montre seulement les tas des galeries ouvertes et pas encore cassés. */
function refresh(): void { for (const p of piles) p.root.setEnabled(zoneOpen(p.zone) && !state.debrisDone.includes(p.id)); }
refresh();
bus.on("ZONE_OPENED", refresh);
bus.on("RESET", () => { for (const p of piles) p.hp = HITS; refresh(); });

/** Position d'un tas (pour que le mineur se place à côté et se tourne vers lui). */
export const pilePos = (id: number): Vector3 => piles[id].pos;

/** Un coup de pioche sur le tas « id ». Au dernier coup, il s'effondre, et peut révéler un objet caché. */
export function hitPile(id: number): void {
    const p = piles[id];
    if (!p || !p.root.isEnabled()) return;
    p.hp--;
    p.kick = 1;
    miningBurst(p.pos.add(new Vector3(0, 0.4, 0)));
    if (p.hp > 0) { p.root.scaling.y = 0.6 + 0.4 * (p.hp / HITS); return; }
    // le tas est cassé
    p.root.setEnabled(false);
    state.debrisDone.push(p.id);
    // reste-t-il des objets à trouver ? On en cache un dans presque chaque tas : il y a 7 objets pour 10 tas,
    // donc un tas peut être vide seulement s'il reste plus de tas que d'objets
    const left = HIDDEN_ORDER.filter(k => !state.keepsakes.includes(k));
    const pilesLeft = piles.filter(x => !state.debrisDone.includes(x.id)).length;
    const empty = left.length === 0 || (pilesLeft >= left.length && Math.random() < 0.3);
    if (empty) { bus.emit("NOTICE", { t: "Rien que des pierres", s: "Ce tas de décombres ne cachait rien.", kind: "info" }); return; }
    const key = left[0];
    state.keepsakes.push(key);
    bus.emit("FOUND", key);
}

/** Petit tressaillement du tas après un coup (appelé à chaque image). */
export function updateDebris(dt: number): void {
    for (const p of piles) {
        if (p.kick <= 0) continue;
        p.kick = Math.max(0, p.kick - dt * 5);
        p.root.position.x = p.pos.x + Math.sin(p.kick * 40) * 0.03 * p.kick;
    }
}
