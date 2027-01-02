import { Ray, Vector3 } from "@babylonjs/core";
import { bus } from "../core/EventBus.ts";
import { state, toast } from "../core/GameState.ts";
import { camera, scene } from "../scene/MineScene.ts";
import { charPos } from "../scene/Character.ts";
import { cartX } from "../scene/CartController.ts";
import { EXTR_X, RAIL_Z } from "../scene/EnvironmentBuilder.ts";
import { UPGRADES, type UpgradeId } from "../gameplay/Upgrades.ts";
import { inspectionHold } from "../gameplay/Inspection.ts";
import { bookOpen, closeBook, openBook } from "./UpgradeModal.ts";
import { freeRadius } from "../scene/FollowCamera.ts";
import { tramView } from "../scene/Tram.ts";
import { zcartPos } from "../scene/ZoneCarts.ts";
import { bucketView } from "../scene/OreLines.ts";
import { lastWorkerPos } from "../scene/Brigade.ts";
import { notice } from "./Notice.ts";

/* Présentation d'un achat : juste après une réquisition au registre, la caméra va montrer pendant
   quelques secondes ce qui vient d'être acheté (l'extracteur au fond de la galerie, le convoi, le mineur…),
   avec un grand message qui explique à quoi ça sert. Ensuite, si l'achat venait du registre, le registre se rouvre
   tout seul à la même page : on peut enchaîner les achats sans perdre de temps.
   Pendant la présentation, la partie est en pause (main.ts n'appelle que updateShowcase et le décor). */

type Where = "trip" | "worker" | "miner" | "cart" | "extractor" | "tram" | 1 | 2 | 3 | 4;   // (un nombre : le wagonnet de cette galerie)
/** Pour chaque achat : ce que la caméra montre, et l'explication. */
const SHOW: Record<UpgradeId, { where: Where; title: string; text: string }> = {
    pick: { where: "miner", title: "Pioche en acier trempé", text: "Chaque coup de pioche rapporte un minerai de plus." },
    auto: { where: "miner", title: "Marteau-piqueur", text: "Restez appuyé sur le clic ou sur Espace : le mineur pioche en continu, sans recliquer." },
    sack: { where: "miner", title: "Sac à dos renforcé", text: "Votre sac contient plus de minerai avant d'être plein." },
    drill: { where: "extractor", title: "Extracteur automatique", text: "Installé tout au fond de la galerie : il extrait le minerai tout seul. Venez vider sa trémie (clic), ou achetez le wagonnet qui apporte son minerai au convoi." },
    bin: { where: "cart", title: "Un wagon de plus", text: "Le convoi emporte plus de minerai à chaque voyage." },
    planks: { where: "cart", title: "Rehausses en planches", text: "Chaque wagon contient 4 minerais de plus." },
    loco: { where: "cart", title: "Locotracteur électrique", text: "Le convoi roule plus vite : les livraisons reviennent plus tôt." },
    signal: { where: "cart", title: "Aiguilleur", text: "Dès que les wagons sont pleins, le convoi part tout seul : plus besoin de revenir tirer le levier." },
    xz1: { where: 1, title: "Extracteur de galerie", text: "Il extrait du fer et remplit seul le wagonnet de la galerie sud-est, qui l'apporte au convoi à quai." },
    xz2: { where: 2, title: "Extracteur de galerie", text: "Il extrait du fer et remplit seul le wagonnet de la galerie sud-ouest, qui l'apporte au convoi à quai." },
    xz3: { where: 3, title: "Extracteur d'uranium", text: "Au fond ouest, il extrait de l'uranium (6 ₽ pièce) et remplit seul le wagonnet, qui l'apporte au convoi." },
    xz4: { where: 4, title: "Extracteur d'uranium", text: "Dans l'abîme du fond, il extrait de l'uranium (6 ₽ pièce) et remplit seul le wagonnet, qui l'apporte au convoi." },
    relay: { where: "tram", title: "Wagonnet de l'extracteur", text: "Sur son rail au plafond, la benne apporte seule le minerai de l'extracteur et le vide dans votre convoi à quai. Le levier reste à vous." },
    sort: { where: "cart", title: "Triage du minerai", text: "Le minerai trié est payé plus cher à chaque livraison." },
    boots: { where: "miner", title: "Bottes cloutées", text: "Le mineur marche plus vite." },
    rich: { where: "miner", title: "Prospection géologique", text: "Les gisements donnent plus de minerai et repoussent plus vite." },
    drill2: { where: "extractor", title: "Foreuse pneumatique", text: "L'extracteur du fond produit beaucoup plus de minerai." },
    lines: { where: 1, title: "Treuils renforcés", text: "Les bennes suspendues des galeries roulent plus vite et emportent plus de minerai à chaque voyage jusqu'au convoi." },
    zcap: { where: 1, title: "Wagonnets agrandis", text: "Des planches rehaussent les wagonnets des galeries : vous pouvez y vider un plus gros sac d'un seul coup." },
    brigade: { where: "worker", title: "Brigade de choc", text: "Un ouvrier de choc descend en draisine. Il s'installe dans une galerie, y pioche sans arrêt et remplit son wagonnet, que la benne emporte au convoi." },
};

const DUR = 3.2;                       // durée de la présentation (secondes)
const DUR_WORKER = 6;                  // plus longue pour un ouvrier : la draisine entre, il saute à terre et s'avance
let dur = DUR;
let shown: Where = "miner";            // ce qu'on est en train de montrer
let backToBook = false;                // rouvrir le registre à la fin
let t = -1;                            // temps écoulé (-1 : pas de présentation)
let target = Vector3.Zero();           // ce que la caméra regarde
let saved: { a: number; b: number; r: number; tgt: Vector3 } | null = null;
let center = 0;
let curR = -1;                         // distance actuelle de la caméra (lissée, pour éviter les à-coups)                        // angle du milieu de l'arc parcouru par la caméra
const BETA = 1.2;                      // hauteur de vue (angle depuis la verticale)
const ARC = 0.9, R_MAX = 5.2;          // largeur de l'arc (radians) et distance maximale à l'objet

/** Place libre dans une direction : ni mur de la galerie (freeRadius), ni poutre, étai ou autre objet du décor
    entre l'objet et la caméra (on lance un rayon et on s'arrête 0,3 m avant le premier objet touché). */
function room(tgt: Vector3, a: number): number {
    const r = freeRadius(tgt.x, tgt.y, tgt.z, a, BETA, R_MAX);
    const dir = new Vector3(Math.cos(a) * Math.sin(BETA), Math.cos(BETA), Math.sin(a) * Math.sin(BETA));
    // on part à 0,8 m de l'objet pour ne pas toucher l'objet filmé lui-même
    const start = tgt.add(dir.scale(0.8));
    const hit = scene.pickWithRay(new Ray(start, dir, r), m => m.isEnabled() && m.isVisible && m.name !== "floor" && !m.skeleton
        // (le wagonnet et son extracteur sont justement ce qu'on filme ; la draisine ne fait que passer)
        && m.metadata?.act !== "zcart" && !m.name.startsWith("drai"));
    return hit?.hit ? Math.min(r, 0.8 + hit.distance - 0.3) : r;
}

/** Choisit d'où filmer : on essaie 32 directions autour de l'objet et on garde celle où l'arc entier
    a le plus de place libre (pas de mur entre la caméra et l'objet). À égalité, on préfère rester
    proche de l'angle de la caméra du jeu, pour que le mouvement soit naturel. */
function bestCenter(tgt: Vector3, prefer: number): number {
    let best = prefer, bestScore = -1;
    for (let i = 0; i < 32; i++) {
        const a = prefer + (i / 32) * Math.PI * 2;
        // place libre sur l'arc : le pire des trois points (début, milieu, fin)
        const space = Math.min(...[-ARC / 2, -ARC / 4, 0, ARC / 4, ARC / 2].map(d => room(tgt, a + d)));
        const turn = Math.abs(Math.atan2(Math.sin(a - prefer), Math.cos(a - prefer)));
        const score = space - turn * 0.15;
        if (score > bestScore) { bestScore = score; best = a; }
    }
    return best;
}

export const showcaseActive = (): boolean => t >= 0;
/** On filme l'arrivée d'un ouvrier (main.ts fait alors avancer la draisine et la porte). */
export const showcaseArrival = (): boolean => t >= 0 && shown === "worker";

/** Point regardé pour chaque cas (le mineur, le convoi à quai, l'extracteur au fond). */
function where(w: Where): Vector3 {
    if (typeof w === "number") { const p = zcartPos(w); return new Vector3(p.x, p.y + 1.35, p.z); }   // (à mi-hauteur de la machine)
    if (w === "trip") return bucketView(tripZone).pos.add(new Vector3(0, -0.6, 0));
    if (w === "worker") { const p = lastWorkerPos(); return new Vector3(Math.min(1.6, p.x), 1.3, p.z); }   // (pas au-delà de la porte)
    if (w === "extractor") return new Vector3(EXTR_X, 1.3, RAIL_Z);
    if (w === "tram") return tramView();
    if (w === "cart") return new Vector3(cartX() - 1.5, 0.9, RAIL_Z);
    const p = charPos();
    return new Vector3(p.x, p.y + 1.1, p.z);
}

/* Premier voyage d'une benne suspendue : la caméra la suit, du wagonnet de la galerie jusqu'au convoi, une seule fois
   dans la partie. On voit ainsi où part le minerai versé dans ce petit wagonnet, qui avait l'air abandonné. */
let tripZone = 1;
const TRIP_MAX = 12;                   // au plus 12 s, même si la benne doit attendre
/** On suit une benne (main.ts fait alors avancer les bennes). */
export const showcaseTrip = (): boolean => t >= 0 && shown === "trip";
bus.on("BUCKET_GO", (z) => {
    // pas au milieu d'autre chose : ce sera pour le prochain voyage
    if (state.ending || t >= 0 || state.riding || inspectionHold() || state.warned.includes("firstBucket")) return;
    state.warned.push("firstBucket");
    tripZone = z as number; shown = "trip"; dur = TRIP_MAX; backToBook = false;
    saved = { a: camera.alpha, b: camera.beta, r: camera.radius, tgt: camera.target.clone() };
    target = where("trip");
    center = trail(bucketView(tripZone).ry);
    t = 0; curR = -1;
    notice("Votre minerai part au convoi", "La benne vide le wagonnet de la galerie et verse tout dans le convoi à quai. Pas besoin de le porter vous-même.", "info", 6, true);
});
/** Angle de caméra pour se placer derrière un objet qui avance dans la direction ry. */
const trail = (ry: number): number => Math.atan2(-Math.cos(ry), -Math.sin(ry)) + 0.5;   // (un peu sur le côté : le rail cacherait la benne)

bus.on("UPGRADED", (id) => {
    if (state.ending) return;
    const s = SHOW[id as UpgradeId];
    if (!s) return;
    // seulement au premier achat : ensuite, le niveau monte simplement, sans quitter le registre
    if (state.lv[id as UpgradeId] > 1) { toast(`« ${UPGRADES.find(u => u.id === id)?.name ?? "Amélioration"} » améliorée (niveau ${state.lv[id as UpgradeId]}).`); return; }
    backToBook = bookOpen();
    closeBook();
    // on garde la place de la caméra du jeu, pour l'y remettre à la fin
    saved = { a: camera.alpha, b: camera.beta, r: camera.radius, tgt: camera.target.clone() };
    shown = s.where; dur = shown === "worker" ? DUR_WORKER : DUR;
    target = where(s.where);
    center = bestCenter(target, camera.alpha);
    t = 0; curR = -1;
    notice(s.title, s.text, "info", dur - 0.4, true);
});

/** Appelé à chaque image pendant la présentation : la caméra tourne lentement autour de l'objet. */
export function updateShowcase(dt: number): void {
    if (t < 0) return;
    t += dt;
    if (shown === "trip") { followBucket(dt); if (t >= dur) finish(); return; }
    const k = Math.min(1, t / dur);
    // l'ouvrier bouge : la caméra le suit en douceur
    if (shown === "worker") target = Vector3.Lerp(target, where("worker"), Math.min(1, dt * 3));
    const ang = center - ARC / 2 + k * ARC;            // petit arc de cercle autour de l'objet
    // distance : on se rapproche doucement, mais jamais au-delà du premier mur dans cette direction
    const r = Math.min(R_MAX - k * 0.8, room(target, ang));
    camera.target.copyFrom(target);
    // on rapproche tout de suite si un mur gêne, mais on ne recule que doucement
    curR = curR < 0 || r < curR ? r : curR + (r - curR) * Math.min(1, dt * 3);
    camera.alpha = ang; camera.beta = BETA; camera.radius = curR;
    if (t >= dur) finish();
}
/** Suit la benne par derrière ; une seconde après qu'elle a tout versé, on rend la main. */
function followBucket(dt: number): void {
    const b = bucketView(tripZone);
    target = Vector3.Lerp(target, where("trip"), Math.min(1, dt * 6));
    let d = trail(b.ry) - center;                      // on tourne par le plus court chemin dans les virages
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    center += d * Math.min(1, dt * 2.5);
    const r = Math.min(4.2, freeRadius(target.x, target.y, target.z, center, 1.48, 4.2));
    curR = curR < 0 ? r : curR + (r - curR) * Math.min(1, dt * 5);
    camera.target.copyFrom(target);
    camera.alpha = center; camera.beta = 1.48; camera.radius = curR;      // (presque à l'horizontale, sous le rail)
    if (b.done && dur > t + 1) dur = t + 1;
}
/** Fin de la présentation : la caméra du jeu reprend sa place, et le registre se rouvre si on en venait. */
function finish(): void {
    t = -1;
    if (saved) {
        camera.target.copyFrom(saved.tgt);
        camera.alpha = saved.a; camera.beta = saved.b; camera.radius = saved.r;
        saved = null;
    }
    if (backToBook && !state.ending) { backToBook = false; openBook(); }
}
bus.on("RESET", () => { t = -1; saved = null; });
