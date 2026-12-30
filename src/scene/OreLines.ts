import { Mesh, MeshBuilder, TransformNode, Vector3 } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, cyl, darkIronMat, ironMat, oreMat, redMat, mat, miningBurst, X_LOAD } from "./EnvironmentBuilder.ts";
import { ceilingHeight, floorHeight, rockLump } from "./Cave.ts";
import { RAIL_Z } from "./Layout.ts";
import { zoneOpen } from "./Zones.ts";
import { takeFromZcart, zcartOre } from "./ZoneCarts.ts";
import { cartState } from "./CartController.ts";
import { addMix, emptyMix, state, takeMix, type Mix } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";

/* Lignes de bennes suspendues : le minerai des wagonnets de galerie rejoint le convoi pour de vrai (plus de « magie »).
   - Chaque galerie rouverte a son rail, fixé sous le plafond (tiges jusqu'à la roche). Il part au-dessus du wagonnet
     de la galerie, passe par l'ouverture faite à la dynamite et longe la galerie principale jusqu'au quai.
   - Une benne roule sur ce rail : elle se remplit au-dessus du wagonnet, part vers le quai, bascule et se vide dans
     la trémie du quai, puis revient.
   - La trémie du quai (un grand entonnoir sur pieds, à côté du convoi) stocke le minerai ; sa goulotte le verse dans
     le premier wagon quand le convoi est à quai et qu'il reste de la place.
   Les quatre rails ne se croisent jamais : chacun a son couloir (z = -2, -2,6 ou -3,2 dans la galerie principale)
   et sa descente vers la trémie (x = -6,3 à -7,8). */

const RY = 3.3;               // hauteur du rail (au-dessus de la tête du mineur et des machines de galerie)
const HANG = 0.22;            // tiges entre le chariot et la benne
const SPEED = 3.2;            // vitesse de la benne (m/s)
const HOP = { x: -7.05, z: -1.2, w: 2.1, d: 1.0, top: 2.45 };   // trémie du quai
const HOP_CAP = 60;           // contenance de la trémie
const POUR = 4;               // minerais versés par seconde dans le convoi

/** Tracés des rails, vus de dessus (x, z), du wagonnet de la galerie jusqu'au-dessus de la trémie. */
const ROUTES: Record<number, [number, number][]> = {
    1: [[-5.8, -7.8], [-6.3, -7.0], [-6.3, -1.2]],
    2: [[-22.8, -7.8], [-22.8, -3.2], [-6.8, -3.2], [-6.8, -1.2]],
    4: [[-36.2, -7.8], [-26.5, -7.8], [-26.5, -2.6], [-7.3, -2.6], [-7.3, -1.2]],
    3: [[-36.2, 4.7], [-36.2, 2.5], [-31.5, 2.5], [-31.5, -2.0], [-7.8, -2.0], [-7.8, -1.2]],
};

const lineMat = mat("oreLineRail", "#3b3936", { spec: 0.3 });
const uraniumMat = mat("oreLineUranium", "#7dff6a", {});

interface Line {
    zone: number; root: TransformNode;
    pts: Vector3[]; cum: number[]; len: number;   // tracé, longueur cumulée à chaque point, longueur totale
    car: TransformNode; bucket: TransformNode; lumps: Mesh[]; wheels: Mesh[];
    s: number;                                   // position de la benne le long du rail (0 = galerie, len = trémie)
    st: "FILL" | "GO" | "DUMP" | "BACK"; wait: number; tilt: number;
    load: number; mix: Mix;
}
const lines: Line[] = [];

/** Contenance d'une benne : plus grande quand l'extracteur de la galerie est amélioré (il produit plus). */
const bucketCap = (zone: number): number => 12 + 3 * (state.lv[`xz${zone}` as "xz1"] ?? 0);

/** Construit le rail et la benne d'une galerie. */
function buildLine(zone: number): void {
    const root = new TransformNode("oreLine" + zone, scene);
    const pts = ROUTES[zone].map(([x, z]) => new Vector3(x, RY, z));
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Vector3.Distance(pts[i - 1], pts[i]));
    // le rail : une poutre en I par tronçon, et un coude (petit bloc) à chaque angle
    for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], l = Vector3.Distance(a, b);
        const seg = box("oreLineRail", 0.14, 0.08, l + 0.14, lineMat, (a.x + b.x) / 2, RY, (a.z + b.z) / 2, root);
        seg.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
        const web = box("oreLineWeb", 0.04, 0.12, l + 0.1, lineMat, (a.x + b.x) / 2, RY + 0.09, (a.z + b.z) / 2, root);
        web.rotation.y = seg.rotation.y;
        // tiges de suspension jusqu'au plafond, tous les 2,5 m environ
        const n = Math.max(1, Math.round(l / 2.5));
        for (let k = 0; k <= n; k++) {
            const x = a.x + (b.x - a.x) * (k / n), z = a.z + (b.z - a.z) * (k / n);
            const top = Math.min(ceilingHeight(x, z), RY + 3.5);
            if (top > RY + 0.2) cyl("oreLineHanger", 0.035, top - RY, darkIronMat, x, (RY + top) / 2, z, root, 5);
        }
    }
    // butoirs rouges aux deux bouts
    for (const p of [pts[0], pts[pts.length - 1]]) box("oreLineStop", 0.24, 0.22, 0.24, redMat, p.x, RY - 0.02, p.z, root);
    for (let i = 1; i < pts.length - 1; i++) box("oreLineBend", 0.2, 0.12, 0.2, lineMat, pts[i].x, RY + 0.02, pts[i].z, root);

    // le chariot (2 roues sur le rail) et la benne pendue dessous
    const car = new TransformNode("oreLineCar" + zone, scene);
    car.parent = root;
    box("oreLineTrolley", 0.22, 0.1, 0.46, ironMat, 0, -0.1, 0, car);
    const wheels: Mesh[] = [];
    for (const dz of [-0.15, 0.15]) {
        const w = cyl("oreLineWheel", 0.13, 0.05, darkIronMat, 0.09, 0.02, dz, car, 10);
        w.rotation.z = Math.PI / 2;
        wheels.push(w);
    }
    for (const dz of [-0.16, 0.16]) box("oreLineHang", 0.04, HANG, 0.04, darkIronMat, 0, -0.12 - HANG / 2, dz, car);
    const bucket = new TransformNode("oreLineBucket" + zone, scene);
    bucket.parent = car;
    bucket.position.y = -0.12 - HANG;
    box("oreLineFloor", 0.5, 0.05, 0.6, ironMat, 0, -0.4, 0, bucket);
    for (const sd of [-1, 1]) {
        box("oreLineSideX", 0.04, 0.4, 0.6, ironMat, sd * 0.25, -0.2, 0, bucket);
        box("oreLineSideZ", 0.5, 0.4, 0.04, ironMat, 0, -0.2, sd * 0.3, bucket);
    }
    box("oreLineBand", 0.56, 0.07, 0.66, redMat, 0, -0.02, 0, bucket);
    const lumps: Mesh[] = [];
    for (let i = 0; i < 6; i++) {
        const l = rockLump(0.11, 2, 1500 + zone * 10 + i, 0.75);
        l.material = zone >= 3 ? uraniumMat : oreMat; l.parent = bucket;
        l.position.set((i % 2 ? 1 : -1) * 0.1, -0.3 + Math.floor(i / 3) * 0.1, -0.18 + (i % 3) * 0.18);
        l.setEnabled(false);
        lumps.push(l);
    }
    for (const m of root.getChildMeshes()) m.isPickable = false;
    root.setEnabled(false);
    lines.push({ zone, root, pts, cum, len: cum[cum.length - 1], car, bucket, lumps, wheels, s: 0, st: "FILL", wait: 0, tilt: 0, load: 0, mix: emptyMix() });
}
for (const z of [1, 2, 3, 4]) buildLine(z);

/* ---------- la trémie du quai ---------- */
const hopper = new TransformNode("quayHopper", scene);
hopper.position.set(HOP.x, 0, HOP.z);
const hopMeshes: Mesh[] = [];
{
    const fl = floorHeight(HOP.x, HOP.z);
    // quatre pieds en fer, une caisse évasée en haut, un fond en entonnoir
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        hopMeshes.push(box("hopLeg", 0.12, HOP.top - fl, 0.12, darkIronMat, sx * (HOP.w / 2 - 0.08), fl + (HOP.top - fl) / 2 - 0.2, sz * (HOP.d / 2 - 0.08), hopper));
    }
    hopMeshes.push(box("hopBox", HOP.w, 0.45, HOP.d, ironMat, 0, HOP.top - 0.22, 0, hopper));
    hopMeshes.push(box("hopRim", HOP.w + 0.08, 0.07, HOP.d + 0.08, redMat, 0, HOP.top + 0.02, 0, hopper));
    const funnel = MeshBuilder.CreateCylinder("hopFunnel", { diameterTop: 1.0, diameterBottom: 0.3, height: 0.45, tessellation: 4 }, scene);
    funnel.material = ironMat; funnel.parent = hopper; funnel.rotation.y = Math.PI / 4; funnel.position.set(0.55, HOP.top - 0.67, 0.2);
    hopMeshes.push(funnel);
}
// goulotte inclinée : du bas de l'entonnoir jusqu'au-dessus du premier wagon
const CH_A = new Vector3(HOP.x + 0.55, 1.75, HOP.z + 0.25), CH_B = new Vector3(X_LOAD - 0.25, 1.35, RAIL_Z - 0.45);
{
    const l = Vector3.Distance(CH_A, CH_B), mid = Vector3.Center(CH_A, CH_B), dir = CH_B.subtract(CH_A);
    const chute = new TransformNode("hopChute", scene);
    chute.position.copyFrom(mid);
    chute.rotation.y = Math.atan2(dir.x, dir.z);
    chute.rotation.x = -Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
    box("hopChuteFloor", 0.34, 0.04, l, ironMat, 0, -0.08, 0, chute);
    for (const sd of [-1, 1]) box("hopChuteSide", 0.04, 0.16, l, ironMat, sd * 0.17, 0, 0, chute);
    chute.getChildMeshes().forEach(m => hopMeshes.push(m as Mesh));
}
// tas de minerai dans la trémie (grandit avec le stock) et cailloux qui glissent dans la goulotte
const heap = rockLump(0.5, 2, 1590, 0.8);
heap.material = oreMat; heap.parent = hopper; heap.position.set(0, HOP.top - 0.05, 0);
const slide: Mesh[] = [];
for (let i = 0; i < 3; i++) { const l = rockLump(0.1, 1, 1595 + i, 0.8); l.material = oreMat; l.setEnabled(false); slide.push(l); }
for (const m of [...hopMeshes, heap, ...slide]) m.isPickable = false;
hopper.setEnabled(false);
let hopOre = 0, hopMix = emptyMix(), pourT = 0;

/** Rectangle occupé au sol par la trémie (le mineur ne passe pas à travers ses pieds). */
export const HOPPER_RECT = { x0: HOP.x - HOP.w / 2 - 0.15, x1: HOP.x + HOP.w / 2 + 0.15, z0: HOP.z - HOP.d / 2 - 0.15, z1: HOP.z + HOP.d / 2 + 0.15 };

/** Position de la benne à la distance « s » le long du rail, et direction du tronçon. */
function at(L: Line, s: number): { p: Vector3; ry: number } {
    let i = 1;
    while (i < L.pts.length - 1 && L.cum[i] < s) i++;
    const a = L.pts[i - 1], b = L.pts[i];
    const k = Math.max(0, Math.min(1, (s - L.cum[i - 1]) / Math.max(0.001, L.cum[i] - L.cum[i - 1])));
    return { p: Vector3.Lerp(a, b, k), ry: Math.atan2(b.x - a.x, b.z - a.z) };
}

/** Appelé à chaque image : les bennes font leurs allers-retours, la trémie verse dans le convoi à quai. */
export function updateOreLines(dt: number): void {
    let any = false;
    for (const L of lines) {
        const open = zoneOpen(L.zone);
        L.root.setEnabled(open);
        if (!open) continue;
        any = true;
        const before = L.s;
        switch (L.st) {
            case "FILL": {
                // la benne attend au-dessus du wagonnet et se remplit ; elle part pleine, ou après 3 s s'il y a de quoi
                L.wait += dt;
                const n = Math.min(bucketCap(L.zone) - L.load, zcartOre(L.zone), dt * 5);
                if (n > 0) { addMix(L.mix, takeFromZcart(L.zone, n)); L.load += n; }
                if (L.load >= bucketCap(L.zone) - 0.01 || (L.wait > 3 && L.load >= 1)) { L.st = "GO"; L.wait = 0; }
                break;
            }
            case "GO":
                L.s = Math.min(L.len, L.s + SPEED * dt);
                if (L.s >= L.len) { L.st = "DUMP"; L.wait = 0; }
                break;
            case "DUMP": {
                // au-dessus de la trémie : la benne bascule et se vide (si la trémie a de la place, sinon elle attend)
                const room = HOP_CAP - hopOre;
                L.tilt += ((room > 0.5 ? 1 : 0) - L.tilt) * Math.min(1, dt * 4);
                if (L.tilt > 0.8) {
                    const n = Math.min(L.load, room, dt * 10);
                    addMix(hopMix, takeMix(L.mix, L.load, n));
                    L.load -= n; hopOre += n;
                }
                if (L.load < 0.05) { L.load = 0; L.mix = emptyMix(); L.st = "BACK"; }
                break;
            }
            case "BACK":
                L.tilt += (0 - L.tilt) * Math.min(1, dt * 4);
                L.s = Math.max(0, L.s - SPEED * dt);
                if (L.s <= 0) { L.st = "FILL"; L.wait = 0; }
                break;
        }
        const { p, ry } = at(L, L.s);
        L.car.position.set(p.x, RY, p.z);
        L.car.rotation.y = ry;
        for (const w of L.wheels) w.rotation.x += (L.s - before) / 0.065;
        // balancement en roulant, bascule sur le côté pour se vider
        const moving = L.st === "GO" || L.st === "BACK";
        L.bucket.rotation.x = moving ? Math.sin(L.s * 2.5) * 0.05 : 0;
        L.bucket.rotation.z = L.tilt * 1.15;
        const shown = Math.ceil((L.load / bucketCap(L.zone)) * L.lumps.length);
        L.lumps.forEach((l, i) => l.setEnabled(i < shown));
    }
    hopper.setEnabled(any);
    if (!any) return;

    // la trémie verse dans le premier wagon quand le convoi est à quai, pas parti, et pas plein
    const pour = hopOre >= 0.05 && cartState() === "IDLE_LOADING" && !state.cartBusy && state.currentOre < state.cartCapacity - 0.01;
    if (pour) {
        const n = Math.min(hopOre, POUR * dt, state.cartCapacity - state.currentOre);
        addMix(state.convoyMix, takeMix(hopMix, hopOre, n));
        hopOre -= n; state.currentOre += n;
        pourT += dt;
        if (pourT > 0.6) { pourT = 0; miningBurst(new Vector3(CH_B.x, 1.1, CH_B.z + 0.3)); }
        // on ne livre que des minerais entiers : la trémie vide, on arrondit le convoi
        if (hopOre < 0.05) { hopOre = 0; hopMix = emptyMix(); state.currentOre = Math.min(state.cartCapacity, Math.round(state.currentOre)); }
    }
    // cailloux qui glissent dans la goulotte pendant le versement
    slide.forEach((l, i) => {
        l.setEnabled(pour);
        if (pour) l.position.copyFrom(Vector3.Lerp(CH_A, CH_B, ((performance.now() / 600 + i / 3) % 1)));
    });
    const k = Math.min(1, hopOre / HOP_CAP);
    heap.setEnabled(hopOre > 0.5);
    heap.scaling.set(0.6 + k * 2.6, 0.3 + k * 0.6, 0.4 + k * 1.3);
}

bus.on("RESET", () => {
    for (const L of lines) { L.s = 0; L.st = "FILL"; L.wait = 0; L.tilt = 0; L.load = 0; L.mix = emptyMix(); }
    hopOre = 0; hopMix = emptyMix();
});
