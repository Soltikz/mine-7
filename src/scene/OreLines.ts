import { Mesh, TransformNode, Vector3 } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, cyl, darkIronMat, ironMat, oreMat, redMat, mat, miningBurst, X_LOAD } from "./EnvironmentBuilder.ts";
import { ceilingHeight, rockLump } from "./Cave.ts";
import { RAIL_Z } from "./Layout.ts";
import { zoneOpen } from "./Zones.ts";
import { takeFromZcart, zcartOre } from "./ZoneCarts.ts";
import { cartState } from "./CartController.ts";
import { addMix, emptyMix, state, takeMix, type Mix } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";

/* Lignes de bennes suspendues : le minerai des wagonnets de galerie rejoint le convoi pour de vrai (plus de « magie »).
   - Chaque galerie rouverte a son rail, fixé sous le plafond (tiges jusqu'à la roche). Il part au-dessus du wagonnet
     de la galerie, passe par l'ouverture faite à la dynamite et longe la galerie principale jusqu'au quai.
   - Une benne roule sur ce rail : elle se remplit au-dessus du wagonnet, part vers le quai, s'arrête juste au-dessus
     du premier wagon du convoi, bascule et s'y vide directement, puis revient.
     (Avant, elle vidait dans une trémie sur pieds, avec une goulotte inclinée jusqu'au wagon : ce « toboggan »
     semblait flotter en l'air ; on l'a supprimé.)
   - Chaque rail a son couloir dans la galerie principale (z = -2, -2,6 ou -3,2) puis descend jusqu'à z = -1,2.
     Là, les quatre rails se rejoignent sur un tronçon commun (aiguillage) qui contourne le bout du rail de
     l'extracteur par l'est et revient au-dessus du convoi. Une seule benne à la fois a le droit d'y entrer :
     les autres attendent à l'aiguillage (voir « spur » plus bas). */

const RY = 3.3;               // hauteur du rail (au-dessus de la tête du mineur et des machines de galerie)
const HANG = 0.22;            // tiges entre le chariot et la benne
const SPEED = 3.2;            // vitesse de la benne (m/s), sans amélioration
/** Vitesse réelle : +20 % par niveau de l'achat « treuils renforcés » (registre, chapitre III). */
const speed = (): number => SPEED * (1 + 0.2 * state.lv.lines);
const POUR = 6;               // minerais versés par seconde dans le convoi

/* Tronçon commun jusqu'au convoi : le long de z = -1,2 vers l'est, on remonte à x = -3,6 (à l'est du bout du rail
   de l'extracteur, qui s'arrête à x = -5), puis on revient le long de la voie jusqu'au premier wagon (X_LOAD).
   Ce dernier bout passe 45 cm à côté de l'axe de la voie : au milieu pend la lanterne du quai (x = -4,5), que la benne
   traversait. La benne penche vers la voie pour verser dans le wagon. */
const SPUR_Z = RAIL_Z + 0.45;
const SPUR: [number, number][] = [[-3.6, -1.2], [-3.6, SPUR_Z], [X_LOAD + 0.35, SPUR_Z]];
/** Tracés des rails, vus de dessus (x, z), du wagonnet de la galerie jusqu'au-dessus du premier wagon du convoi. */
export const ROUTES: Record<number, [number, number][]> = {
    1: [[-5.8, -7.8], [-6.3, -7.0], [-6.3, -1.2], ...SPUR],
    2: [[-22.8, -7.8], [-22.8, -3.2], [-6.8, -3.2], [-6.8, -1.2], ...SPUR],
    4: [[-36.2, -7.8], [-26.5, -7.8], [-26.5, -2.6], [-7.3, -2.6], [-7.3, -1.2], ...SPUR],
    3: [[-36.2, 4.7], [-36.2, 2.5], [-31.5, 2.5], [-31.5, -2.0], [-7.8, -2.0], [-7.8, -1.2], ...SPUR],
};
/** Distance le long du rail où commence le tronçon commun (l'aiguillage) : 4 points avant la fin du tracé. */
const junctionAt = (L: { cum: number[] }): number => L.cum[L.cum.length - 4];
/** Benne qui occupe le tronçon commun (une seule à la fois), ou null s'il est libre. */
let spur: number | null = null;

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

/** Contenance d'une benne : plus grande quand l'extracteur de la galerie est amélioré (il produit plus),
    et +6 par niveau de l'achat « treuils renforcés ». */
const bucketCap = (zone: number): number => 12 + 3 * (state.lv[`xz${zone}` as "xz1"] ?? 0) + 6 * state.lv.lines;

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

/** Position de la benne à la distance « s » le long du rail, et direction du tronçon. */
function at(L: Line, s: number): { p: Vector3; ry: number } {
    let i = 1;
    while (i < L.pts.length - 1 && L.cum[i] < s) i++;
    const a = L.pts[i - 1], b = L.pts[i];
    const k = Math.max(0, Math.min(1, (s - L.cum[i - 1]) / Math.max(0.001, L.cum[i] - L.cum[i - 1])));
    return { p: Vector3.Lerp(a, b, k), ry: Math.atan2(b.x - a.x, b.z - a.z) };
}

/** Benne de la galerie « zone », pour la caméra (ui/Showcase.ts) : sa place, son sens de marche, et si elle a fini de verser. */
export function bucketView(zone: number): { pos: Vector3; ry: number; done: boolean } {
    const L = lines.find(l => l.zone === zone)!;
    const { p, ry } = at(L, L.s);
    return { pos: p, ry, done: L.st === "BACK" || L.st === "FILL" };
}
/** Le convoi est à quai, à l'arrêt, et il lui reste de la place : les bennes peuvent y verser. */
const convoyReady = (): boolean => cartState() === "IDLE_LOADING" && !state.cartBusy && state.currentOre < state.cartCapacity - 0.01;

/** Appelé à chaque image : les bennes font leurs allers-retours et se vident directement dans le convoi à quai. */
export function updateOreLines(dt: number): void {
    for (const L of lines) {
        const open = zoneOpen(L.zone);
        L.root.setEnabled(open);
        if (!open) continue;
        const before = L.s;
        switch (L.st) {
            case "FILL": {
                // la benne attend au-dessus du wagonnet et se remplit ; elle part pleine, ou après 3 s s'il y a de quoi
                // (les 3 s comptent à partir du premier minerai : avant, une benne qui attendait à vide partait avec un seul)
                L.wait = L.load > 0 ? L.wait + dt : 0;
                const n = Math.min(bucketCap(L.zone) - L.load, zcartOre(L.zone), dt * 5);
                if (n > 0) { addMix(L.mix, takeFromZcart(L.zone, n)); L.load += n; }
                if (L.load >= bucketCap(L.zone) - 0.01 || (L.wait > 3 && L.load >= 1)) { L.st = "GO"; L.wait = 0; if (convoyReady()) bus.emit("BUCKET_GO", L.zone); }
                break;
            }
            case "GO": {
                // à l'aiguillage, on n'entre sur le tronçon commun que s'il est libre (sinon on attend là)
                const j = junctionAt(L);
                let next = Math.min(L.len, L.s + speed() * dt);
                if (L.s <= j && next > j) {
                    if (spur === null || spur === L.zone) spur = L.zone;
                    else next = j;
                }
                L.s = next;
                if (L.s >= L.len) { L.st = "DUMP"; L.wait = 0; }
                break;
            }
            case "DUMP": {
                // au-dessus du premier wagon : la benne bascule et se vide dans le convoi, s'il est là et a de la place ;
                // sinon elle attend, pleine (le joueur voit qu'il doit faire partir puis revenir son convoi)
                const ready = convoyReady();
                L.tilt += ((ready ? 1 : 0) - L.tilt) * Math.min(1, dt * 4);
                if (ready && L.tilt > 0.8) {
                    const n = Math.min(L.load, POUR * dt, state.cartCapacity - state.currentOre);
                    addMix(state.convoyMix, takeMix(L.mix, L.load, n));
                    L.load -= n; state.currentOre += n;
                    L.wait += dt;
                    if (L.wait > 0.3) { L.wait = 0; miningBurst(new Vector3(X_LOAD, 1.2, RAIL_Z)); }   // poussière dans le wagon
                }
                if (L.load < 0.05) {
                    // on ne livre que des minerais entiers : la benne vide, on arrondit le convoi
                    state.currentOre = Math.min(state.cartCapacity, Math.round(state.currentOre));
                    L.load = 0; L.mix = emptyMix(); L.st = "BACK";
                }
                break;
            }
            case "BACK":
                L.tilt += (0 - L.tilt) * Math.min(1, dt * 4);
                L.s = Math.max(0, L.s - speed() * dt);
                if (L.s < junctionAt(L) && spur === L.zone) spur = null;   // tronçon commun libéré pour les autres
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
}

bus.on("RESET", () => {
    for (const L of lines) { L.s = 0; L.st = "FILL"; L.wait = 0; L.tilt = 0; L.load = 0; L.mix = emptyMix(); }
    spur = null;
});
