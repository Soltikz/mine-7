import { Color3, DynamicTexture, Mesh, MeshBuilder, StandardMaterial, TransformNode, Vector3 } from "@babylonjs/core";
import { glow, scene } from "./MineScene.ts";
import { box, cyl, darkIronMat, ironMat, oreMat, mat, woodDarkMat, woodMat } from "./EnvironmentBuilder.ts";
import { floorHeight, rockLump } from "./Cave.ts";
import { ZONES, zoneOpen } from "./Zones.ts";
import { addMix, emptyMix, state, takeMix, type Mix } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";

/* Wagonnets de galerie : dans chaque galerie rouverte à la dynamite, un petit wagonnet attend près de l'entrée.
   On y vide son sac sur place (clic ou E) au lieu de traverser toute la mine jusqu'au convoi.
   Une benne suspendue à un rail sous le plafond vient prendre son minerai et l'emporte jusqu'au quai,
   où elle le verse dans le convoi (voir scene/OreLines.ts) : on voit tout le trajet du minerai. */

/** Contenance d'un wagonnet de galerie : 25, et 10 de plus par niveau de l'achat « wagonnets agrandis ». */
export const zcartCap = (): number => 25 + 10 * state.lv.zcap;
/** L'extracteur et l'ouvrier de la galerie s'arrêtent à 60 % : il reste toujours de la place pour que le joueur vide son sac. */
const rigStop = (): number => zcartCap() * 0.6;
const uraniumMat = mat("zcartUranium", "#7dff6a", {});
const rigRed = mat("zrigRed", "#a8231a", { spec: 0.1 });
const rigBrass = mat("zrigBrass", "#b08a36", { spec: 0.6 });
/** Niveau de l'extracteur de la galerie « zone » (0 = pas acheté). */
const rigLevel = (zone: number): number => state.lv[`xz${zone}` as "xz1"] ?? 0;

interface ZCart { zone: number; root: TransformNode; lumps: Mesh[]; ore: number; mix: Mix; pos: Vector3; shake: number; dropT?: number; rig: TransformNode; wheel: Mesh; drop: Mesh; led: Mesh; rise: TransformNode }
export const zcarts: ZCart[] = [];

/** Peinture de l'écriteau (la même pour toutes les galeries). */
let signM: StandardMaterial | null = null;
function signMat(): StandardMaterial {
    if (signM) return signM;
    const tex = new DynamicTexture("zcartSign", { width: 368, height: 176 }, scene, true);
    const c = tex.getContext() as CanvasRenderingContext2D;
    c.fillStyle = "#e6d9b4"; c.fillRect(0, 0, 368, 176);
    c.strokeStyle = "#a8231a"; c.lineWidth = 10; c.strokeRect(5, 5, 358, 166);
    c.textAlign = "center"; c.fillStyle = "#a8231a"; c.font = "bold 44px Impact, 'Arial Black', sans-serif"; c.fillText("▲ VERS LE CONVOI", 184, 72);   // (▲ : par la benne, au-dessus)
    c.fillStyle = "#1a1714"; c.font = "bold 27px Arial, sans-serif"; c.fillText("Videz votre sac ici :", 184, 118); c.fillText("la benne l'emporte", 184, 149);
    tex.update();
    signM = new StandardMaterial("zcartSignMat", scene);
    signM.emissiveTexture = tex; signM.diffuseColor = signM.specularColor = Color3.Black();
    signM.emissiveColor = new Color3(0.32, 0.32, 0.32); signM.disableLighting = true;      // (comme les panneaux de dynamite : lisible sans éblouir)
    return signM;
}
/** Construit le wagonnet de la galerie « zone » : caisse en fer sur 4 roues, tas de minerai dedans. */
function build(zone: number): void {
    const p = ZONES[zone].plug!;
    // à 3 m à l'intérieur de la galerie, et 2,2 m sur le côté du passage pour ne pas le boucher
    const x = p.axis === "x" ? p.x + 2.2 : p.x - 3.2;
    const z = p.axis === "x" ? p.z - 3.2 : p.z + 2.2;
    const root = new TransformNode("zcart" + zone, scene);
    root.position.set(x, floorHeight(x, z), z);
    root.rotation.y = p.axis === "x" ? 0 : Math.PI / 2;
    box("zcartBody", 1.3, 0.6, 0.9, ironMat, 0, 0.62, 0, root);
    box("zcartRim", 1.36, 0.06, 0.96, darkIronMat, 0, 0.94, 0, root);
    for (const [wx, wz] of [[-0.45, -0.47], [0.45, -0.47], [-0.45, 0.47], [0.45, 0.47]]) {
        const w = cyl("zcartWheel", 0.3, 0.08, darkIronMat, wx, 0.2, wz, root, 10);
        w.rotation.x = Math.PI / 2;
    }
    // petit bout de rail sous les roues : on comprend qu'il roule
    for (const rz of [-0.47, 0.47]) box("zcartRail", 2.4, 0.05, 0.06, darkIronMat, 0, 0.03, rz, root);
    // écriteau planté à côté, tourné vers l'entrée : le minerai versé ici part au convoi
    const sx = p.axis === "x" ? 1.55 : -1.55;
    box("zcartPost", 0.08, 1.75, 0.08, woodDarkMat, sx, 0.87, 0, root);
    box("zcartBoard", 0.98, 0.5, 0.05, woodDarkMat, sx, 1.55, 0.05, root);
    const sign = MeshBuilder.CreatePlane("zcartSign", { width: 0.92, height: 0.44 }, scene);
    sign.material = signMat(); sign.parent = root; sign.position.set(sx, 1.55, 0.08); sign.rotation.y = Math.PI;
    glow.addExcludedMesh(sign);
    const lumps: Mesh[] = [];
    for (let i = 0; i < 8; i++) {
        const l = rockLump(0.18, 2, 1300 + zone * 10 + i, 0.75);
        l.material = zone >= 3 ? uraniumMat : oreMat;
        l.parent = root;
        l.position.set(-0.4 + (i % 4) * 0.27, 0.95 + Math.floor(i / 4) * 0.1, i < 4 ? -0.15 : 0.15);
        l.isPickable = false;
        lumps.push(l);
    }
    // rehausses en planches (achat « wagonnets agrandis ») : plus hautes à chaque niveau, cachées avant le premier
    const rise = new TransformNode("zcartRise", scene);
    rise.parent = root; rise.position.y = 0.96;
    for (const s of [-1, 1]) {
        box("zcartPlank", 1.36, 1, 0.05, woodMat, 0, 0.5, s * 0.45, rise);
        box("zcartPlank", 0.05, 1, 0.9, woodMat, s * 0.65, 0.5, 0, rise);
    }
    rise.setEnabled(false);
    // tout le wagonnet est cliquable, sauf le minerai qu'il contient
    for (const m of root.getChildMeshes()) if (!lumps.includes(m as Mesh)) m.metadata = { act: "zcart", id: zone };
    // l'extracteur de galerie (achat « xz1 » à « xz4 ») : un portique au-dessus du wagonnet, un moteur, un volant qui tourne
    // et une goulotte d'où tombe le minerai ; caché tant qu'il n'est pas acheté
    const rig = new TransformNode("zrig" + zone, scene);
    rig.parent = root;
    for (const [px, pz] of [[-0.72, -0.52], [0.72, -0.52], [-0.72, 0.52], [0.72, 0.52]]) box("zrigPost", 0.08, 1.9, 0.08, darkIronMat, px, 0.95, pz, rig);
    box("zrigBeam", 1.6, 0.1, 1.15, darkIronMat, 0, 1.9, 0, rig);
    box("zrigMotor", 0.75, 0.5, 0.6, ironMat, 0, 2.2, 0, rig);
    box("zrigBand", 0.78, 0.08, 0.63, rigRed, 0, 2.35, 0, rig);
    box("zrigChute", 0.24, 0.55, 0.24, ironMat, 0.25, 1.6, 0, rig);
    const wheel = cyl("zrigWheel", 0.55, 0.06, rigBrass, -0.45, 2.2, 0.36, rig, 12);
    wheel.rotation.x = Math.PI / 2;
    for (let i = 0; i < 2; i++) { const s = box("zrigSpoke", 0.5, 0.04, 0.04, darkIronMat, 0, 0, 0.04, wheel); s.rotation.y = i * Math.PI / 2; s.rotation.x = Math.PI / 2; }
    const led = MeshBuilder.CreateSphere("zrigLed", { diameter: 0.1 }, scene);
    led.parent = rig; led.position.set(0.3, 2.3, -0.31); led.material = mat("zrigLed" + zone, "#33ff66", { emissive: new Color3(0.1, 1, 0.3) });   // un voyant par machine
    const drop = rockLump(0.09, 1, 1400 + zone, 0.8);
    drop.material = zone >= 3 ? uraniumMat : oreMat; drop.parent = rig; drop.position.set(0.25, 1.3, 0);
    for (const m of rig.getChildMeshes()) { m.isPickable = true; m.metadata = { act: "zcart", id: zone }; }
    rig.setEnabled(false);
    zcarts.push({ zone, root, lumps, ore: 0, mix: emptyMix(), pos: new Vector3(x, root.position.y, z), shake: 0, rig, wheel, drop, led, rise });
}
for (const Z of ZONES) if (Z.plug) build(Z.id);

/** Wagonnet de la galerie « zone ». */
const get = (zone: number): ZCart | undefined => zcarts.find(c => c.zone === zone);
/** Position du wagonnet (pour que le mineur se place à côté et se tourne vers lui). */
export const zcartPos = (zone: number): Vector3 => get(zone)!.pos;

/** Vide le sac du mineur dans le wagonnet de galerie ; renvoie la quantité versée. */
export function fillZcart(zone: number): number {
    const c = get(zone);
    if (!c) return 0;
    const n = Math.min(Math.floor(state.pack), zcartCap() - Math.floor(c.ore));
    if (n <= 0) return 0;
    addMix(c.mix, takeMix(state.packMix, state.pack, n));
    state.pack -= n; c.ore += n; c.shake = 1;
    return n;
}
/** L'ouvrier de la galerie verse n minerais dans son wagonnet, tant qu'il reste de la place pour le joueur. */
export function workZcart(zone: number, n: number): void {
    const c = get(zone);
    if (!c) return;
    const add = Math.max(0, Math.min(rigStop() - c.ore, n));
    c.ore += add; c.mix[zone >= 3 ? "uran" : "iron"] += add;
}
/** Minerai dans le wagonnet de la galerie « zone ». */
export const zcartOre = (zone: number): number => get(zone)?.ore ?? 0;
/** La benne suspendue prend n minerais dans le wagonnet ; renvoie ce qu'elle emporte (un peu de chaque sorte). */
export function takeFromZcart(zone: number, n: number): Mix {
    const c = get(zone);
    if (!c || n <= 0) return emptyMix();
    n = Math.min(n, c.ore);
    const out = takeMix(c.mix, c.ore, n);
    c.ore -= n; c.shake = Math.max(c.shake, 0.3);
    if (c.ore < 0.01) { c.ore = 0; c.mix = emptyMix(); }
    return out;
}
/** Raison d'un refus, pour le message : sac vide ou wagonnet plein. */
export const zcartFull = (zone: number): boolean => (get(zone)?.ore ?? 0) >= zcartCap() - 0.5;

/** Appelé à chaque image : les extracteurs de galerie remplissent les wagonnets, qui se secouent quand on les remplit. */
export function updateZoneCarts(dt: number): void {
    for (const c of zcarts) {
        c.root.setEnabled(zoneOpen(c.zone));
        if (!zoneOpen(c.zone)) continue;
        // l'extracteur de galerie remplit le wagonnet : 0,4 minerai/s par niveau (uranium au fond, fer ailleurs)
        const lv = rigLevel(c.zone);
        c.rig.setEnabled(lv > 0);
        if (lv > 0) {
            const add = Math.max(0, Math.min(rigStop() - c.ore, 0.4 * lv * dt));
            const working = add > 0 && !state.ending;
            if (working) { c.ore += add; c.mix[c.zone >= 3 ? "uran" : "iron"] += add; }
            // le volant tourne, un caillou tombe de la goulotte ; voyant vert en marche, orange quand il attend la benne
            c.wheel.rotation.z += dt * (working ? 9 : 0);
            c.dropT = ((c.dropT ?? 0) + dt * (working ? 1.6 : 0)) % 1;
            c.drop.setEnabled(working);
            c.drop.position.y = 1.3 - c.dropT * 0.45;
            (c.led.material as StandardMaterial).emissiveColor.set(working ? 0.1 : 1, working ? 1 : 0.6, working ? 0.3 : 0.1);
        }
        // rehausses : 11 cm au premier niveau, 32 cm au dernier ; le tas de minerai monte avec elles
        const up = state.lv.zcap > 0 ? 0.08 + 0.03 * state.lv.zcap : 0;
        c.rise.setEnabled(up > 0);
        if (up > 0) c.rise.scaling.y = up;
        c.lumps.forEach((l, i) => { l.position.y = 0.95 + Math.floor(i / 4) * 0.1 + up * 0.8; });
        // tas de minerai visible selon le remplissage
        c.lumps.forEach((l, i) => l.setEnabled(c.ore > (i / c.lumps.length) * zcartCap()));
        if (c.shake > 0) { c.shake = Math.max(0, c.shake - dt * 4); c.root.rotation.z = Math.sin(c.shake * 30) * 0.04 * c.shake; }
    }
}
bus.on("RESET", () => { for (const c of zcarts) { c.ore = 0; c.mix = emptyMix(); } });
// première galerie ouverte : on explique son wagonnet (une seule fois, une fois la poussière retombée)
bus.on("ZONE_OPENED", () => state.zones.length === 1 && setTimeout(() => bus.emit("NOTICE", { t: "Videz votre sac dans le petit wagonnet : une benne l'emporte au convoi", kind: "tip" }), 6000));
