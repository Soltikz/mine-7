import { MeshBuilder, TransformNode } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, ironMat, woodMat } from "./EnvironmentBuilder.ts";
import { floorHeight } from "./Cave.ts";
import { makeWorker, play, type Person } from "./People.ts";
import { nodes, nodeDepleted } from "./Nodes.ts";
import { charPos } from "./Character.ts";
import { cartState, holdDoor } from "./CartController.ts";
import { DECK_Y, DRAISINE_OUT, DRAISINE_STOP, draisineSpot, placeDraisine } from "./Draisine.ts";
import { inspectionPhase } from "../gameplay/Inspection.ts";
import { state } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";

/* La brigade de choc, visible dans la mine : jusqu'à 3 ouvriers (un par niveau acheté, au plus 3 à l'écran).
   Quand on en engage un, il descend en draisine, saute à terre et va piocher les gisements près du contremaître.
   Ce sont eux qui remplissent le sac (state.packRate, calculé dans GameState) : ici, on ne fait que les montrer. */

const MAX_SHOWN = 3;
const SPEED = 1.7;                         // vitesse de marche (m/s)
type Phase = "ride" | "walk" | "mine";
interface Worker { p: Person; phase: Phase; t: number; x: number; z: number; node: number; tool: boolean; via: [number, number][] }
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

/** Gisement à piocher : le plus proche du contremaître (à moins de 10 m), pas épuisé, que personne d'autre ne pioche. */
function pickNode(w: Worker): number {
    const c = charPos();
    let best = -1, bd = 10;
    nodes.forEach((n, i) => {
        if (!n.root.isEnabled() || nodeDepleted(i) || workers.some(o => o !== w && o.node === i)) return;
        const d = Math.hypot(n.pos.x - c.x, n.pos.z - c.z);
        if (d < bd) { bd = d; best = i; }
    });
    return best;
}

/* Pour ne pas traverser le convoi à quai, un ouvrier qui doit changer de côté de la voie (z ≈ 1,2)
   passe par derrière le dernier wagon, à x = -18,5 : on lui donne deux points de passage (de son côté, puis de l'autre). */
const CROSS_X = -18.5, TRACK_Z = 1.2;
function route(w: Worker, tx: number, tz: number): [number, number][] {
    const sideW = w.z > TRACK_Z, sideT = tz > TRACK_Z;
    if (sideW === sideT || w.x < CROSS_X || tx < CROSS_X) return [];
    return [[CROSS_X, sideW ? TRACK_Z + 1.4 : TRACK_Z - 1.6], [CROSS_X, sideT ? TRACK_Z + 1.4 : TRACK_Z - 1.6]];
}

/** Ajoute un ouvrier ; viaDraisine : il arrive en draisine (sinon il est déjà là, près du quai). */
function hire(viaDraisine: boolean): void {
    const i = workers.length;
    const w: Worker = { p: makeWorker(i), phase: viaDraisine ? "ride" : "walk", t: 0, x: DRAISINE_STOP, z: -0.3 - i * 0.6, node: -1, tool: false, via: [] };
    workers.push(w);
    w.p.root.setEnabled(true);
    if (viaDraisine) trip = 0;
}
/** Position du dernier ouvrier engagé (la caméra filme son arrivée, voir ui/Showcase.ts). */
export const lastWorkerPos = (): { x: number; z: number } => workers[workers.length - 1] ?? { x: DRAISINE_STOP, z: -0.3 };
/** Nombre d'ouvriers à montrer, d'après le niveau de la brigade. */
const wanted = (): number => Math.min(MAX_SHOWN, state.lv.brigade);
// partie chargée avec une brigade déjà engagée : les ouvriers sont déjà au travail
for (let i = 0; i < wanted(); i++) hire(false);
bus.on("UPGRADED", (id) => {
    if (id !== "brigade" || workers.length >= wanted()) return;
    // la draisine ne descend que si la voie est libre (convoi à quai, pas d'inspection en cours)
    hire(cartState() === "IDLE_LOADING" && inspectionPhase() === "idle" && !workers.some(w => w.phase === "ride"));
});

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
            w.phase = "walk"; w.node = -1;         // à terre : il part piocher (la draisine repart seule)
        }
        // nouveau gisement si le sien est épuisé, ou si le contremaître est parti travailler loin (à plus de 12 m)
        const far = w.node >= 0 && Math.hypot(nodes[w.node].pos.x - charPos().x, nodes[w.node].pos.z - charPos().z) > 12;
        if (w.node < 0 || far || nodeDepleted(w.node) || !nodes[w.node].root.isEnabled()) {
            w.node = pickNode(w); w.phase = "walk";
            w.via = w.node >= 0 ? route(w, nodes[w.node].pos.x, nodes[w.node].pos.z) : [];
        }
        if (w.node < 0) { play(w.p, "Idle"); continue; }
        const n = nodes[w.node];
        // points de passage d'abord (pour contourner le convoi)
        if (w.via.length) {
            const [vx, vz] = w.via[0], ex = vx - w.x, ez = vz - w.z, e = Math.hypot(ex, ez);
            if (e < 0.15) { w.via.shift(); continue; }
            const step = Math.min(e, SPEED * dt);
            w.x += (ex / e) * step; w.z += (ez / e) * step;
            play(w.p, "Walk", 1.1);
            w.p.root.position.set(w.x, floorHeight(w.x, w.z), w.z);
            w.p.root.rotation.y = Math.atan2(ex, ez);
            continue;
        }
        // il se place à 1,3 m du gisement, du côté d'où il vient
        const dx = n.pos.x - w.x, dz = n.pos.z - w.z, d = Math.hypot(dx, dz);
        if (d > 1.35) {
            const step = Math.min(d - 1.3, SPEED * dt);
            w.x += (dx / d) * step; w.z += (dz / d) * step;
            w.phase = "walk";
            play(w.p, "Walk", 1.1);
        } else {
            w.phase = "mine";
            play(w.p, "Sword_Slash", 0.8);            // coups de pioche en boucle
        }
        w.p.root.position.set(w.x, floorHeight(w.x, w.z), w.z);
        w.p.root.rotation.y = Math.atan2(dx, dz);
    }
}
bus.on("RESET", () => { for (const w of workers) w.p.root.setEnabled(false); workers.length = 0; if (trip >= 0) { trip = -1; holdDoor(false); placeDraisine(false); } });
