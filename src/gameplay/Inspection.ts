import { bus } from "../core/EventBus.ts";
import { applyEffects, end, locks, state } from "../core/GameState.ts";
import { placeInspector } from "../scene/StoryProps.ts";
import { setAlarm } from "../scene/StatusProps.ts";
import { EXTR_X } from "../scene/EnvironmentBuilder.ts";
import { RAIL_Z } from "../scene/Layout.ts";
import { zoneOpen } from "../scene/Zones.ts";
import { cartState, doorIsOpen, holdDoor } from "../scene/CartController.ts";
import { DECK_Y, DRAISINE_OUT, DRAISINE_STOP, draisineInside, draisineSpot, placeDraisine } from "../scene/Draisine.ts";
import { inspectorP, placePerson } from "../scene/People.ts";
import { floorHeight } from "../scene/Cave.ts";
import { setAttention } from "../scene/Character.ts";
import * as snd from "../ui/IntroSound.ts";
import { notice } from "../ui/Notice.ts";

/* Inspections du Parti.
   Une sirène et la lampe rouge annoncent l'inspecteur : le joueur a quelques secondes (30 en général) pour
   cacher ce qui le compromet : brûler la lettre du réseau au poêle, refermer les planches de la planque.
   Puis l'inspecteur arrive en draisine, descend, fouille le bureau, puis fait le tour de la mine à pied
   (galerie principale, galeries rouvertes, extracteur) avant de remonter dans sa draisine :
   - lettre du réseau sur vous : confisquée, +20 de suspicion ;
   - planque ouverte avec du minerai ou de la dynamite : confisqués, +20 de suspicion ;
   - planque ouverte avec quelqu'un dedans : arrestation immédiate (fin au Goulag) ;
   - rien à signaler : un peu moins de suspicion.
   La draisine (scene/Draisine.ts) roule sur la voie du convoi : si le convoi n'est pas à quai, l'inspecteur attend
   son retour devant la porte ; pendant la visite, le convoi ne peut pas partir.
   Jusqu'à la fin de la fouille (une dizaine de secondes), le contremaître est au garde-à-vous : droit, sans outil,
   il ne peut ni bouger ni piocher, et la caméra filme l'inspecteur (ui/InspectionView.ts). Ensuite il retravaille
   pendant que l'inspecteur finit sa tournée. Le chrono du Plan attend toute la visite, puisque la voie est occupée
   (Plan.ts regarde inspectionPhase()).
   Les inspections surprises sont plus fréquentes quand la suspicion monte ; cacher un opposant en attire une. */

type Phase = "idle" | "warn" | "visit";
let phase: Phase = "idle";
let t = 0;                  // temps écoulé dans la phase en cours
let warnDur = 30;           // durée de l'alerte avant l'arrivée de l'inspecteur
let next = 420;             // temps avant la prochaine inspection surprise
let checked = false;        // la fouille de cette visite a déjà eu lieu
let sirenT = 0;

/* en draisine : arrivée (RIDE s), descente (STEP s), tour de la mine à pied, remontée (STEP s), départ (RIDE s) */
const RIDE = 4, STEP = 0.8;
const OFF = { x: DRAISINE_STOP, z: -0.15 };      // là où il pose le pied à côté de la draisine
const PACE = 2.1;                                // vitesse de marche de l'inspecteur (m/s)
const DESK = { x: -3.6, z: -1.9 };               // devant le bureau (poêle, affiche, planque)

/** Un morceau de la tournée : marcher de a à b, ou rester en b (pause) en regardant « look ». */
interface Leg { a: { x: number; z: number }; b: { x: number; z: number }; dur: number; walk: boolean; look?: [number, number]; search?: boolean }
let tour: Leg[] = [];
let tourDur = 0;
let holdEnd = 0;            // instant de la visite où la fouille se termine : le joueur reprend la main

/** Prépare la tournée : le bureau (fouille), puis la galerie principale jusqu'à l'extracteur, avec un crochet
    dans chaque galerie déjà rouverte, et retour à la draisine.
    Les couloirs évitent les obstacles : z = -0,2 le long du convoi (entre les wagons et la trémie du quai),
    puis z = -1 dans la galerie (entre les poteaux de boisage et les gisements). */
function buildTour(): void {
    const P = (x: number, z: number) => ({ x, z });
    const pts: { p: { x: number; z: number }; pause?: number; look?: [number, number]; search?: boolean }[] = [
        { p: P(-2.8, -0.9) },
        { p: DESK, pause: 3, look: [-3.6, -3.4], search: true },
        { p: P(-4.0, -0.6) }, { p: P(-5.3, -0.2) }, { p: P(-8.9, -0.2) }, { p: P(-10, -1.0) },
    ];
    if (zoneOpen(1)) pts.push({ p: P(-10, -5.8), pause: 2, look: [-8, -10] }, { p: P(-10, -1.0) });
    pts.push({ p: P(-24.6, -1.0) });
    if (zoneOpen(2)) pts.push({ p: P(-24.6, -5.8), pause: 2, look: [-25, -10] }, { p: P(-24.6, -1.0) });
    pts.push({ p: P(-25.8, -1.0), pause: 2.5, look: [EXTR_X, RAIL_Z] });
    // retour par le même chemin, sans les crochets ni le bureau
    pts.push({ p: P(-10, -1.0) }, { p: P(-8.9, -0.2) }, { p: P(-5.3, -0.2) }, { p: P(-2.8, -0.6) }, { p: P(OFF.x, OFF.z) });
    tour = []; tourDur = 0;
    let cur = P(OFF.x, OFF.z);
    for (const q of pts) {
        const d = Math.hypot(q.p.x - cur.x, q.p.z - cur.z);
        if (d > 0.01) tour.push({ a: cur, b: q.p, dur: d / PACE, walk: true });
        if (q.pause) tour.push({ a: q.p, b: q.p, dur: q.pause, walk: false, look: q.look, search: q.search });
        cur = q.p;
    }
    for (const l of tour) { tourDur += l.dur; if (l.search) holdEnd = RIDE + STEP + tourDur; }
}

export const inspectionPhase = (): Phase => phase;
/** Le mineur est au garde-à-vous : de l'arrivée de l'inspecteur jusqu'à la fin de la fouille. */
export const inspectionHold = (): boolean => phase === "visit" && t < holdEnd;
/** Secondes de garde-à-vous restantes. */
export const holdLeft = (): number => holdEnd - t;
/** Où est l'inspecteur (pour la caméra) ; riding : il est encore sur sa draisine. */
export const inspectorAt = (): { x: number; y: number; z: number; riding: boolean } => {
    const p = inspectorP.root.position;
    return { x: p.x, y: p.y, z: p.z, riding: t < RIDE + STEP };
};

/** Prochaine inspection surprise : plus la suspicion est haute, plus elle arrive tôt. */
function schedule(): void { next = Math.max(150, 330 - 2.2 * state.stateSuspicion) + Math.random() * 90; }

/** Déclenche l'alerte : l'inspecteur arrive dans « warn » secondes. */
function startWarning(warn = 30): void {
    if (phase !== "idle" || state.ending) return;
    phase = "warn"; t = 0; warnDur = warn; sirenT = 0;
    setAlarm(true);
    bus.emit("INSPECTION_WARN");
    // grand message qui dit quoi faire : cacher ce qui est interdit avant l'arrivée de l'inspecteur
    const todo: string[] = [];
    if (state.secretNote) todo.push("brûlez la lettre secrète au poêle");
    if (state.hideoutOpen) todo.push("refermez la planque (le tunnel secret, près de la sortie)");
    notice(`Inspection dans ${warn} secondes !`, todo.length
        ? "Vite : " + todo.join(" et ") + "."
        : "Un inspecteur du Parti va fouiller la mine. Vous n'avez rien à cacher : continuez à travailler.", "warn", 6);
}

/** Une inspection plus tard : « delay » secondes avant l'alerte (cacher un opposant, lettre d'annonce…). */
export function forceInspection(delay: number, warn = 30): void {
    if (phase !== "idle") return;
    next = Math.min(next, delay);
    pendingWarn = warn;
}
let pendingWarn = 30;
bus.on("INSPECTION_SOON", () => forceInspection(60));
bus.on("RESET", () => { phase = "idle"; locks.convoy = false; next = 420; placeInspector(false); setAlarm(false); holdDoor(false); placeDraisine(false); setAttention(null); });
/** Fin de visite : tout le monde repart, le contremaître peut se remettre au travail. */
function endVisit(): void { phase = "idle"; locks.convoy = false; placeInspector(false); placeDraisine(false); holdDoor(false); setAttention(null); schedule(); }

/** La fouille, quand l'inspecteur arrive au bureau. */
function search(): void {
    const found: string[] = [];
    if (state.hideoutOpen && state.hidFugitive) {
        notice("L'inspecteur ouvre la planque…", "Il a trouvé l'homme que vous cachiez.", "warn");
        end("goulag_caught");
        return;
    }
    if (state.secretNote) { state.secretNote = false; found.push("une lettre de l'opposition"); }
    if (state.hideoutOpen && (state.hidOre > 0 || state.hidDynamite > 0)) {
        state.hidOre = 0; state.hidDynamite = 0;
        found.push("une cache de matériel volé");
    }
    if (found.length) {
        applyEffects({ suspicion: 20 * found.length });
        notice("L'inspecteur a trouvé quelque chose", `${found.join(" et ")} : confisqué et noté dans votre dossier (+suspicion).`, "warn", 5);
    } else {
        applyEffects({ suspicion: -4 });
        notice("Rien à signaler", "Le Parti vous fait un peu plus confiance.", "info");
    }
}

/** Appelé à chaque image pendant la partie. */
export function updateInspection(dt: number): void {
    if (state.ending) { if (phase !== "idle") { phase = "idle"; locks.convoy = false; placeInspector(false); setAlarm(false); holdDoor(false); placeDraisine(false); setAttention(null); } return; }
    t += dt;
    if (phase === "idle") {
        if (state.playTime < 240) return;            // pas d'inspection pendant les premières minutes
        next -= dt;
        if (next <= 0) { startWarning(pendingWarn); pendingWarn = 30; }
        return;
    }
    if (phase === "warn") {
        sirenT -= dt;
        if (sirenT <= 0) { sirenT = 3.6; snd.siren(3.4); }
        // l'inspecteur arrive : on lève la porte, et il n'entre qu'une fois la porte ouverte (il ne la traverse pas)
        // la draisine a besoin de la voie : on attend que le convoi soit revenu à quai (et que personne ne conduise)
        if (t >= warnDur && cartState() === "IDLE_LOADING" && !state.cartBusy && !state.riding) {
            holdDoor(true);
            if (doorIsOpen()) {
                phase = "visit"; t = 0; checked = false; setAlarm(false); snd.clunk();
                buildTour();
                bus.emit("INSPECTION_VISIT");        // (la radio du bureau écoute : station interdite ?)
                locks.convoy = true;                 // la draisine est sur la voie : le convoi ne part pas
                // (pas de message : le bandeau « Inspection en cours » reste affiché tant qu'on ne peut pas bouger)
            }
        }
        return;
    }
    railVisit();
}

/** Visite en draisine : elle entre, l'inspecteur descend, va au bureau, fouille, revient, remonte, et elle repart. */
function railVisit(): void {
    const T1 = RIDE, T2 = T1 + STEP, T3 = T2 + tourDur, T4 = T3 + STEP, T5 = T4 + RIDE;
    const ease = (k: number) => k * k * (3 - 2 * k);                   // départ et arrivée en douceur
    let dx: number;                                                    // abscisse de la draisine
    if (t < T1) dx = DRAISINE_OUT + (DRAISINE_STOP - DRAISINE_OUT) * ease(t / RIDE);
    else if (t < T4) dx = DRAISINE_STOP;
    else if (t < T5) dx = DRAISINE_STOP + (DRAISINE_OUT - DRAISINE_STOP) * ease((t - T4) / RIDE);
    else { endVisit(); return; }
    placeDraisine(true, dx);
    // la porte reste levée tant que la draisine passe dessous
    holdDoor(!draisineInside(dx) || t > T4);
    const deck = draisineSpot(dx);
    let x: number, z: number, y: number, ry: number, walking = false;
    if (t < T1 || t >= T4) {
        // debout sur la draisine, tourné vers l'avant
        x = deck.x; z = deck.z; y = DECK_Y; ry = t < T1 ? -Math.PI / 2 : Math.PI / 2;
    } else if (t < T2 || t >= T3) {
        // il descend (ou remonte) : petit pas de côté entre le plateau et le sol
        const k = t < T2 ? (t - T1) / STEP : 1 - (t - T3) / STEP;
        x = deck.x; z = deck.z + (OFF.z - deck.z) * k; y = DECK_Y * (1 - k) + floorHeight(x, z) * k; ry = Math.PI; walking = true;
    } else {
        // la tournée à pied : on cherche le morceau en cours
        let u = t - T2, i = 0;
        while (i < tour.length - 1 && u > tour[i].dur) { u -= tour[i].dur; i++; }
        const L = tour[i], k = Math.min(1, u / L.dur);
        x = L.a.x + (L.b.x - L.a.x) * k; z = L.a.z + (L.b.z - L.a.z) * k; y = floorHeight(x, z);
        if (L.walk) { ry = Math.atan2(L.b.x - L.a.x, L.b.z - L.a.z); walking = true; }
        else {
            // à l'arrêt : il regarde autour de lui (le bureau, une galerie, l'extracteur)
            const lk = L.look ?? [x, z - 1];
            ry = Math.atan2(lk[0] - x, lk[1] - z) + (L.search ? 1.0 * Math.sin(t * 2.2) : 0.35 * Math.sin(t * 1.3));   // (pendant la fouille, il regarde partout)
            if (L.search && !checked) { checked = true; search(); if (state.ending) return; }
        }
    }
    placePerson(inspectorP, true, x, y, z, ry, walking);
    setAttention(inspectionHold() ? [x, z] : null);
}
