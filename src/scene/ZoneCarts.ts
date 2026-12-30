import { Mesh, TransformNode, Vector3 } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, cyl, darkIronMat, ironMat, oreMat, mat } from "./EnvironmentBuilder.ts";
import { floorHeight, rockLump } from "./Cave.ts";
import { ZONES, zoneOpen } from "./Zones.ts";
import { state } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";
import { cartState } from "./CartController.ts";

/* Wagonnets de galerie : dans chaque galerie rouverte à la dynamite, un petit wagonnet attend près de l'entrée.
   On y vide son sac sur place (clic ou E) au lieu de traverser toute la mine jusqu'au convoi.
   Le wagonnet rejoint le quai par une voie de service (qu'on ne voit pas) et verse son minerai dans le convoi
   dès que celui-ci est à quai et qu'il reste de la place. */

export const ZCART_CAP = 25;                // contenance d'un wagonnet de galerie
const RATE = 4;                             // minerais versés dans le convoi par seconde
const uraniumMat = mat("zcartUranium", "#7dff6a", {});

interface ZCart { zone: number; root: TransformNode; lumps: Mesh[]; ore: number; pos: Vector3; shake: number }
export const zcarts: ZCart[] = [];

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
    const lumps: Mesh[] = [];
    for (let i = 0; i < 8; i++) {
        const l = rockLump(0.18, 2, 1300 + zone * 10 + i, 0.75);
        l.material = zone >= 3 ? uraniumMat : oreMat;
        l.parent = root;
        l.position.set(-0.4 + (i % 4) * 0.27, 0.95 + Math.floor(i / 4) * 0.1, i < 4 ? -0.15 : 0.15);
        l.isPickable = false;
        lumps.push(l);
    }
    // tout le wagonnet est cliquable, sauf le minerai qu'il contient
    for (const m of root.getChildMeshes()) if (!lumps.includes(m as Mesh)) m.metadata = { act: "zcart", id: zone };
    zcarts.push({ zone, root, lumps, ore: 0, pos: new Vector3(x, root.position.y, z), shake: 0 });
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
    const n = Math.min(Math.floor(state.pack), ZCART_CAP - Math.floor(c.ore));
    if (n <= 0) return 0;
    state.pack -= n; c.ore += n; c.shake = 1;
    return n;
}
/** Raison d'un refus, pour le message : sac vide ou wagonnet plein. */
export const zcartFull = (zone: number): boolean => (get(zone)?.ore ?? 0) >= ZCART_CAP - 0.5;

/** Appelé à chaque image : les wagonnets versent leur minerai dans le convoi à quai, et se secouent quand on les remplit. */
export function updateZoneCarts(dt: number): void {
    const docked = cartState() === "IDLE_LOADING" && !state.cartBusy;
    for (const c of zcarts) {
        c.root.setEnabled(zoneOpen(c.zone));
        if (!zoneOpen(c.zone)) continue;
        // transfert vers le convoi, s'il est à quai et pas plein
        if (docked && c.ore > 0 && state.currentOre < state.cartCapacity) {
            const n = Math.min(c.ore, RATE * dt, state.cartCapacity - state.currentOre);
            c.ore -= n; state.currentOre += n;
        }
        // tas de minerai visible selon le remplissage
        c.lumps.forEach((l, i) => l.setEnabled(c.ore > (i / c.lumps.length) * ZCART_CAP));
        if (c.shake > 0) { c.shake = Math.max(0, c.shake - dt * 4); c.root.rotation.z = Math.sin(c.shake * 30) * 0.04 * c.shake; }
    }
}
bus.on("RESET", () => { for (const c of zcarts) c.ore = 0; });
// galerie tout juste ouverte : on signale son wagonnet (une fois la poussière retombée)
bus.on("ZONE_OPENED", () => setTimeout(() => bus.emit("NOTICE", { t: "Wagonnet de galerie",
    s: "Un wagonnet attend à l'entrée de la nouvelle galerie : videz-y votre sac (clic ou E), il apporte seul le minerai au convoi.", kind: "info" }), 6000));
