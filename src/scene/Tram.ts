import { Mesh, TransformNode, Vector3 } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, cyl, darkIronMat, ironMat, oreMat, redMat, EXTR_X, miningBurst } from "./EnvironmentBuilder.ts";
import { rockLump } from "./Cave.ts";
import { state } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";
import { cartState, cartX } from "./CartController.ts";

/* Le wagonnet de l'extracteur : une benne suspendue à un rail fixé sous les poutres du plafond.
   Elle fait seule l'aller-retour entre l'extracteur (au fond) et le quai, et vide son minerai dans le convoi
   quand celui-ci est à quai. Elle a sa propre voie, en hauteur : elle ne gêne jamais le convoi du joueur,
   qui garde la main sur le levier (avant, le « convoi automatique » prenait le convoi du joueur).
   On l'achète au registre (achat « relay », chapitre III). */

const RAIL_Y = 3.33;          // sous les poutres du plafond (bas des poutres à 3,4 m)
const Z = 0.7;                // entre les jambes de force des cadres (z ≤ 0,3) et les lanternes (z ≈ 1,2)
const X_FILL = EXTR_X + 1.6;  // au-dessus de la trémie de l'extracteur
const X_DUMP = -5.6;          // au-dessus du premier wagon à quai
const HANG = 0.75;            // longueur des tiges entre le chariot et la benne

const root = new TransformNode("tram", scene);
// rail : une poutre en I le long de la galerie
const len = X_DUMP + 0.6 - (X_FILL - 0.6);
box("tramRail", len, 0.08, 0.14, darkIronMat, (X_DUMP + X_FILL) / 2, RAIL_Y, Z, root);
box("tramRailWeb", len, 0.12, 0.04, darkIronMat, (X_DUMP + X_FILL) / 2, RAIL_Y + 0.08, Z, root);
// élévateur : un tuyau qui monte de la trémie jusqu'au rail (le minerai y est remonté par une chaîne à godets)
box("tramLift", 0.28, RAIL_Y - 2.3, 0.28, ironMat, X_FILL - 0.45, (RAIL_Y + 2.3) / 2, Z - 0.05, root);
box("tramLiftHead", 0.5, 0.3, 0.5, redMat, X_FILL - 0.45, RAIL_Y - 0.3, Z - 0.05, root);
// butoirs rouges aux deux bouts du rail
for (const x of [X_FILL - 0.6, X_DUMP + 0.6]) box("tramStop", 0.12, 0.25, 0.25, redMat, x, RAIL_Y - 0.05, Z, root);

// le chariot qui roule sur le rail, et la benne pendue dessous
const car = new TransformNode("tramCar", scene);
car.parent = root;
box("tramTrolley", 0.5, 0.12, 0.22, ironMat, 0, RAIL_Y - 0.1, Z, car);
const wheels: Mesh[] = [];
for (const dx of [-0.17, 0.17]) {
    const w = cyl("tramWheel", 0.14, 0.05, darkIronMat, dx, RAIL_Y + 0.02, Z + 0.1, car, 10);
    w.rotation.x = Math.PI / 2;
    wheels.push(w);
}
for (const dx of [-0.2, 0.2]) box("tramHanger", 0.04, HANG, 0.04, darkIronMat, dx, RAIL_Y - 0.1 - HANG / 2, Z, car);
// la benne bascule autour de l'axe de ses tiges, pour se vider sur le côté du convoi
const bucket = new TransformNode("tramBucket", scene);
bucket.parent = car;
bucket.position.set(0, RAIL_Y - 0.1 - HANG, Z);
box("tramFloor", 0.62, 0.05, 0.5, ironMat, 0, -0.42, 0, bucket);
for (const s of [-1, 1]) {
    box("tramSideZ", 0.66, 0.42, 0.04, ironMat, 0, -0.2, s * 0.26, bucket).rotation.x = -s * 0.15;
    box("tramSideX", 0.04, 0.42, 0.5, ironMat, s * 0.32, -0.2, 0, bucket);
}
box("tramBand", 0.7, 0.07, 0.58, redMat, 0, -0.02, 0, bucket);
// blocs de minerai dans la benne (montrés selon la charge)
const lumps: Mesh[] = [];
for (let i = 0; i < 6; i++) {
    const l = rockLump(0.12, 2, 1200 + i, 0.75);
    l.material = oreMat; l.parent = bucket;
    l.position.set(-0.18 + (i % 3) * 0.18, -0.3 + Math.floor(i / 3) * 0.1, (i % 2 ? 1 : -1) * 0.08);
    l.setEnabled(false);
    lumps.push(l);
}
root.setEnabled(false);

/** Capacité de la benne et vitesse du chariot, selon le niveau acheté. */
const capacity = (): number => 6 + 4 * state.lv.relay;
const speed = (): number => 1.6 + 0.3 * state.lv.relay;

type T = "FILL" | "GO" | "DUMP" | "BACK";
let st: T = "FILL";
let x = X_FILL;               // position du chariot sur le rail
let load = 0;                 // minerai dans la benne
let wait = 0;                 // temps passé au même arrêt
let tilt = 0;                 // bascule de la benne (0 droite, 1 renversée)

/** La benne peut-elle se vider dans le convoi ? (convoi à quai, pas parti, avec de la place) */
const convoyReady = (): boolean => cartState() === "IDLE_LOADING" && !state.cartBusy && state.currentOre < state.cartCapacity;

export function updateTram(dt: number): void {
    const on = state.lv.relay > 0 && state.lv.drill > 0;
    root.setEnabled(on);
    if (!on || state.ending) return;
    const before = x;
    switch (st) {
        case "FILL": {
            // on remplit la benne avec le minerai de la trémie ; on part plein, ou après 4 s s'il y a de quoi
            wait += dt;
            const take = Math.min(capacity() - load, state.extractorOre, dt * 4);
            if (take > 0) { load += take; state.extractorOre -= take; }
            if (load >= capacity() - 0.01 || (wait > 4 && load >= 1)) { st = "GO"; wait = 0; }
            break;
        }
        case "GO":
            x = Math.min(X_DUMP, x + speed() * dt);
            if (x >= X_DUMP) { st = "DUMP"; wait = 0; }
            break;
        case "DUMP": {
            // au quai : la benne bascule et se vide dans le convoi, s'il est là et qu'il a de la place ;
            // sinon elle attend (le joueur voit qu'il doit envoyer son convoi)
            const ready = convoyReady();
            tilt += ((ready ? 1 : 0) - tilt) * Math.min(1, dt * 4);
            if (ready && tilt > 0.8) {
                const n = Math.min(load, state.cartCapacity - state.currentOre, dt * 6);
                load -= n; state.currentOre += n; state.convoyMix.iron += n;   // l'extracteur principal extrait du fer
                wait += dt;
                if (wait > 0.25) { wait = 0; miningBurst(new Vector3(cartX(), 1.3, 1.2)); }
            }
            if (load < 0.05) {
                // les fractions qui restent tombent dans le convoi aussi (on livre des minerais entiers)
                state.currentOre = Math.min(state.cartCapacity, Math.round(state.currentOre));
                load = 0; st = "BACK"; bus.emit("TRAM_DUMPED");
            }
            break;
        }
        case "BACK":
            tilt += (0 - tilt) * Math.min(1, dt * 4);
            x = Math.max(X_FILL, x - speed() * dt);
            if (x <= X_FILL) { st = "FILL"; wait = 0; }
            break;
    }
    car.position.x = x;
    for (const w of wheels) w.rotation.y += (x - before) / 0.07;
    // la benne se balance un peu quand elle roule, et bascule vers le convoi (côté +z) pour se vider
    const swing = st === "GO" || st === "BACK" ? Math.sin(x * 3) * 0.04 : 0;
    bucket.rotation.x = -tilt * 1.1 + swing;
    const shown = Math.ceil((load / capacity()) * lumps.length);
    lumps.forEach((l, i) => l.setEnabled(i < shown));
}

/** Point regardé par la caméra quand on présente l'achat du wagonnet. */
export const tramView = (): Vector3 => new Vector3((X_FILL + X_DUMP) / 2, 2.4, Z);

bus.on("RESET", () => { st = "FILL"; x = X_FILL; load = 0; wait = 0; tilt = 0; });
