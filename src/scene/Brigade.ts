import { MeshBuilder, TransformNode } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, ironMat, woodMat } from "./EnvironmentBuilder.ts";
import { floorHeight } from "./Cave.ts";
import { makeWorker, play, type Person } from "./People.ts";
import { nodes, nodeDepleted } from "./Nodes.ts";
import { charPos } from "./Character.ts";
import { pushOut } from "./Colliders.ts";
import { workZcart } from "./ZoneCarts.ts";
import { cartState, holdDoor } from "./CartController.ts";
import { DECK_Y, DRAISINE_OUT, DRAISINE_STOP, draisineSpot, placeDraisine } from "./Draisine.ts";
import { inspectionPhase } from "../gameplay/Inspection.ts";
import { state } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";

/* La brigade de choc : un ouvrier par galerie rouverte (4 au plus ; un nouveau à chaque niveau acheté).
   Quand on en engage un, il descend en draisine, saute à terre, rejoint SA galerie à pied et n'en bouge plus :
   il y pioche les gisements et remplit le wagonnet de la galerie, que la benne suspendue emporte au convoi.
   (Avant, toute la brigade suivait le contremaître et piochait collée à lui.)
   La production totale (state.brigadeRate, calculée dans GameState) est partagée entre les ouvriers. */

const MAX_SHOWN = 4;
const SPEED = 1.7;                         // vitesse de marche (m/s)
type Phase = "ride" | "walk" | "mine";
interface Worker { p: Person; phase: Phase; t: number; x: number; z: number; node: number; tool: boolean; via: [number, number][];
    /** Galerie où il travaille. */
    zone: number;
    /** Temps passé trop près du joueur, temps passé bloqué contre un obstacle, temps restant à passer au travers. */
    near: number; stuck: number; ghost: number }
const workers: Worker[] = [];
let trip = -1;                             // temps écoulé du voyage de la draisine (-1 : pas de voyage)
const ease = (k: number) => k * k * (3 - 2 * k);
/** Abscisse de la draisine au temps « t » du voyage : elle entre (4 s), attend (0,8 s), puis repart (4 s). */
const tripX = (t: number): number => t < 4 ? DRAISINE_OUT + (DRAISINE_STOP - DRAISINE_OUT) * ease(t / 4)
    : t < 4.8 ? DRAISINE_STOP : DRAISINE_STOP + (DRAISINE_OUT - DRAISINE_STOP) * ease(Math.min(1, (t - 4.8) / 4));

/** Pioche du même modèle que celle du contremaître, accrochée au poignet droit de l'ouvrier une fois son modèle chargé. */
function giveTool(w: Worker): void {
    const wrist = w.p.root.getChildTransformNodes(false).find(n => n.name.endsWith("Wrist.R"));
    if (!wrist) return;                    // modèle pas encore chargé : on réessaiera à l'image suivante
    const pick = new TransformNode("workerPick", scene);
    const h = MeshBuilder.CreateCylinder("wPickH", { diameter: 0.045, height: 0.9, tessellation: 8 }, scene);
    h.material = woodMat; h.parent = pick; h.position.y = 0.2; h.isPickable = false;
    box("wPickHead", 0.05, 0.06, 0.5, ironMat, 0, 0.62, 0, pick).isPickable = false;
    // tenue comme une épée (l'animation « Sword_Slash » du modèle sert de coup de pioche)
    pick.parent = wrist;
    const s = 1 / Math.max(0.01, wrist.absoluteScaling.y);     // le squelette est mis à l'échelle : on compense
    pick.scaling.setAll(s);
    pick.position.set(0, 0, 0);
    pick.rotation.set(0, 0, -Math.PI / 2);
    w.tool = true;
}

/** Gisement à piocher : le plus proche de l'ouvrier dans sa galerie, pas épuisé, et pas celui où travaille le contremaître. */
function pickNode(w: Worker): number {
    const c = charPos();
    let best = -1, bd = Infinity;
    nodes.forEach((n, i) => {
        if (n.zone !== w.zone || i === w.node || !n.root.isEnabled() || nodeDepleted(i)) return;
        if (Math.hypot(n.pos.x - c.x, n.pos.z - c.z) < 3) return;
        const d = Math.hypot(n.pos.x - w.x, n.pos.z - w.z);
        if (d < bd) { bd = d; best = i; }
    });
    return best;
}

/* Chemins à pied, du quai jusque dans chaque galerie (les mêmes couloirs que l'inspecteur, Inspection.ts :
   le long du convoi, puis entre les boisages et les gisements). L'abîme du fond (4) se rejoint par la galerie sud-ouest (2) ;
   pour le fond ouest (3), on contourne l'extracteur. Le dernier point est à l'intérieur de la galerie. */
const QUAY: [number, number][] = [[-2.8, -0.6], [-5.3, -0.2], [-8, -0.3]];
const TO_2: [number, number][] = [...QUAY, [-10, -1], [-24.6, -1], [-25, -2.7], [-25, -6.8]];
const PATHS: Record<number, [number, number][]> = {
    1: [...QUAY, [-8, -2.7], [-8, -6.8]],
    2: TO_2,
    3: [...QUAY, [-10, -1], [-24.6, -1], [-31.4, -1.6], [-31.6, 2.5], [-35.2, 2.5]],
    4: [...TO_2, [-29.2, -10], [-35.2, -10]],
};
/** Première galerie ouverte où personne ne travaille encore (0 : aucune). */
const freeZone = (): number => state.zones.find(z => PATHS[z] && !workers.some(w => w.zone === z)) ?? 0;

/** Ajoute un ouvrier dans la prochaine galerie libre. how : "ride" il arrive en draisine ; "walk" il part du quai ;
    "there" il est déjà dans sa galerie (partie chargée). */
function hire(how: "ride" | "walk" | "there"): void {
    const zone = freeZone();
    if (!zone) return;
    const path = PATHS[zone], end = path[path.length - 1];
    const w: Worker = { p: makeWorker(workers.length), phase: how === "ride" ? "ride" : "walk", t: 0, node: -1, tool: false, zone, near: 0, stuck: 0, ghost: 0,
        x: how === "there" ? end[0] : DRAISINE_STOP, z: how === "there" ? end[1] : -0.3, via: how === "there" ? [] : path.map(p => [p[0], p[1]]) };
    workers.push(w);
    w.p.root.setEnabled(true);
    if (how === "ride") trip = 0;
}
/** Position du dernier ouvrier engagé (la caméra filme son arrivée, voir ui/Showcase.ts). */
export const lastWorkerPos = (): { x: number; z: number } => workers[workers.length - 1] ?? { x: DRAISINE_STOP, z: -0.3 };
/** Nombre d'ouvriers : un par niveau acheté, mais pas plus que de galeries ouvertes. */
const wanted = (): number => Math.min(MAX_SHOWN, state.lv.brigade, state.zones.length);
// partie chargée avec une brigade déjà engagée : les ouvriers sont déjà au travail
for (let i = 0; i < wanted(); i++) hire("there");
/** Engage l'ouvrier suivant s'il en manque un (nouvel achat, ou nouvelle galerie pour un ouvrier déjà payé). */
function hireNext(): void {
    if (workers.length >= wanted()) return;
    // la draisine ne descend que si la voie est libre (convoi à quai, pas d'inspection en cours)
    hire(cartState() === "IDLE_LOADING" && !state.riding && inspectionPhase() === "idle" && trip < 0 ? "ride" : "walk");
}
bus.on("UPGRADED", (id) => { if (id === "brigade") hireNext(); });
bus.on("ZONE_OPENED", () => setTimeout(hireNext, 5000));        // (une fois la poussière retombée)

/** Un pas vers (tx, tz) ; il contourne les obstacles, et s'il reste coincé plus d'une seconde, il passe au travers. */
function stepTo(w: Worker, tx: number, tz: number, dt: number): void {
    const dx = tx - w.x, dz = tz - w.z, d = Math.hypot(dx, dz) || 1, step = Math.min(d, SPEED * dt);
    let x = w.x + (dx / d) * step, z = w.z + (dz / d) * step;
    w.ghost = Math.max(0, w.ghost - dt);
    if (w.ghost <= 0) [x, z] = pushOut(x, z);
    w.stuck = Math.hypot(tx - x, tz - z) > d - step * 0.3 ? w.stuck + dt : 0;
    if (w.stuck > 1) { w.stuck = 0; w.ghost = 1.5; }
    w.x = x; w.z = z;
    play(w.p, "Walk", 1.1);
    w.p.root.position.set(x, floorHeight(x, z), z);
    w.p.root.rotation.y = Math.atan2(dx, dz);
}

/** Appelé à chaque image pendant la partie. */
export function updateBrigade(dt: number): void {
    // voyage de la draisine (indépendant de l'ouvrier, qui en descend en route)
    if (trip >= 0) {
        trip += dt;
        // la porte reste levée pendant tout le voyage (sinon la draisine passait à travers)
        if (trip >= 8.8) { trip = -1; if (inspectionPhase() === "idle") placeDraisine(false); if (inspectionPhase() !== "visit") holdDoor(false); }
        else if (inspectionPhase() === "idle") { holdDoor(true); placeDraisine(true, tripX(trip)); }
    }
    for (const w of workers) {
        if (!w.tool) giveTool(w);
        w.t += dt;
        if (w.phase === "ride") {
            // debout sur la draisine pendant qu'elle entre (4 s), puis il saute à terre (0,8 s)
            if (w.t < 4) {
                const d = draisineSpot(tripX(w.t));
                w.x = d.x; w.z = d.z;
                w.p.root.position.set(w.x, DECK_Y, w.z); w.p.root.rotation.y = -Math.PI / 2;
                play(w.p, "Idle");
                continue;
            }
            if (w.t < 4.8) {
                // il saute du plateau vers le côté du quai
                const k = (w.t - 4) / 0.8, d = draisineSpot(DRAISINE_STOP);
                w.x = d.x; w.z = d.z + (-0.3 - d.z) * k;
                w.p.root.position.set(w.x, DECK_Y * (1 - k) + floorHeight(w.x, w.z) * k + Math.sin(k * Math.PI) * 0.25, w.z);
                w.p.root.rotation.y = Math.PI;
                continue;
            }
            w.phase = "walk";                      // à terre : il rejoint sa galerie (la draisine repart seule)
        }
        // d'abord le chemin jusqu'à sa galerie
        if (w.via.length) {
            const [vx, vz] = w.via[0];
            if (Math.hypot(vx - w.x, vz - w.z) < 0.35) w.via.shift(); else stepTo(w, vx, vz, dt);
            continue;
        }
        // nouveau gisement si le sien est épuisé, ou si le contremaître s'y est installé (on lui laisse la place)
        const c = charPos();
        if (w.node >= 0) w.near = Math.hypot(nodes[w.node].pos.x - c.x, nodes[w.node].pos.z - c.z) < 2.2 ? w.near + dt : 0;
        if (w.node < 0 || nodeDepleted(w.node) || w.near > 2) {
            const next = pickNode(w);
            if (next >= 0 || w.node < 0 || nodeDepleted(w.node)) { w.node = next; w.phase = "walk"; }
            w.near = 0;
        }
        if (w.node < 0) { play(w.p, "Idle"); continue; }
        const n = nodes[w.node];
        // il se place à 1,3 m du gisement, du côté d'où il vient
        const dx = n.pos.x - w.x, dz = n.pos.z - w.z;
        if (Math.hypot(dx, dz) > 1.4) { w.phase = "walk"; stepTo(w, n.pos.x - dx / Math.hypot(dx, dz) * 1.3, n.pos.z - dz / Math.hypot(dx, dz) * 1.3, dt); continue; }
        w.phase = "mine";
        play(w.p, "Sword_Slash", 0.8);                        // coups de pioche en boucle
        w.p.root.position.set(w.x, floorHeight(w.x, w.z), w.z);
        w.p.root.rotation.y = Math.atan2(dx, dz);
        workZcart(w.zone, (state.brigadeRate / workers.length) * dt);      // sa part de la production va dans son wagonnet
    }
}
bus.on("RESET", () => { for (const w of workers) w.p.root.setEnabled(false); workers.length = 0; if (trip >= 0) { trip = -1; holdDoor(false); placeDraisine(false); } });
