import { bus } from "../core/EventBus.ts";
import { applyEffects, end, state } from "../core/GameState.ts";
import { placeInspector } from "../scene/StoryProps.ts";
import { setAlarm } from "../scene/StatusProps.ts";
import { X_DOOR } from "../scene/EnvironmentBuilder.ts";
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
   Puis l'inspecteur descend, fait sa ronde jusqu'au bureau et regarde partout :
   - lettre du réseau sur vous : confisquée, +20 de suspicion ;
   - planque ouverte avec du minerai ou de la dynamite : confisqués, +20 de suspicion ;
   - planque ouverte avec quelqu'un dedans : arrestation immédiate (fin au Goulag) ;
   - rien à signaler : un peu moins de suspicion.
   L'inspecteur descend en draisine (scene/Draisine.ts) quand le convoi est à quai ; sinon il entre à pied.
   Pendant sa visite, le contremaître se met au garde-à vous : il ne peut plus bouger ni piocher,
   et le chrono du Plan est suspendu (Plan.ts regarde inspectionPhase()).
   Les inspections surprises sont plus fréquentes quand la suspicion monte ; cacher un opposant en attire une. */

type Phase = "idle" | "warn" | "visit";
let phase: Phase = "idle";
let t = 0;                  // temps écoulé dans la phase en cours
let warnDur = 30;           // durée de l'alerte avant l'arrivée de l'inspecteur
let next = 420;             // temps avant la prochaine inspection surprise
let checked = false;        // la fouille de cette visite a déjà eu lieu
let sirenT = 0;

/* trajet de l'inspecteur : de la porte de la mine jusqu'au coin du bureau (poêle, affiche, planque), puis retour */
/* il sort de la porte de la mine (derrière la porte levée), contourne le levier par le quai, puis va au bureau */
const FROM = { x: X_DOOR + 1.4, z: 0.85 };
const MID = { x: 0.6, z: 0.75 };
const TO = { x: -3.6, z: -1.9 };
const WALK = 8, LOOK = 3;
/* en draisine : arrivée (RIDE s), descente (STEP s), marche jusqu'au bureau (WALK2 s), fouille, puis l'inverse */
const RIDE = 4, STEP = 0.8, WALK2 = 5;
const OFF = { x: DRAISINE_STOP, z: -0.15 };      // là où il pose le pied à côté de la draisine
let byRail = false;                              // cette visite se fait en draisine

export const inspectionPhase = (): Phase => phase;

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
    if (state.hideoutOpen) todo.push("refermez la planque (les planches près du bureau)");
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
bus.on("RESET", () => { phase = "idle"; next = 420; placeInspector(false); setAlarm(false); holdDoor(false); placeDraisine(false); setAttention(null); });
/** Fin de visite : tout le monde repart, le contremaître peut se remettre au travail. */
function endVisit(): void { phase = "idle"; placeInspector(false); placeDraisine(false); holdDoor(false); setAttention(null); schedule(); }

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
        notice("Rien à signaler", "L'inspecteur repart. Le Parti vous fait un peu plus confiance.", "info");
    }
}

/** Appelé à chaque image pendant la partie. */
export function updateInspection(dt: number): void {
    if (state.ending) { if (phase !== "idle") { phase = "idle"; placeInspector(false); setAlarm(false); holdDoor(false); placeDraisine(false); setAttention(null); } return; }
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
        if (t >= warnDur) {
            holdDoor(true);
            if (doorIsOpen()) {
                phase = "visit"; t = 0; checked = false; setAlarm(false); snd.clunk();
                // convoi à quai : la voie est libre devant lui, l'inspecteur arrive en draisine
                byRail = cartState() === "IDLE_LOADING" && !state.riding;
                notice("Garde-à-vous !", "L'inspecteur du Parti arrive. Restez immobile pendant sa visite : le travail (et le chrono du Plan) reprendra après.", "warn", 5);
            }
        }
        return;
    }
    if (byRail) { railVisit(); return; }
    // visite : aller (WALK s), arrêt et fouille (LOOK s), retour (WALK s)
    let k: number, dir: number;
    if (t < WALK) { k = t / WALK; dir = 1; }
    else if (t < WALK + LOOK) { k = 1; dir = 0; if (!checked) { checked = true; search(); if (state.ending) return; } }
    else if (t < 2 * WALK + LOOK) { k = 1 - (t - WALK - LOOK) / WALK; dir = -1; }
    else { endVisit(); return; }
    // la porte reste levée pendant qu'il entre et ressort, et se referme pendant la fouille
    holdDoor(dir !== 0 || t > WALK + LOOK - 1.5);
    // trajet en deux morceaux : porte → quai (MID), puis quai → bureau (TO) ; k = avancement de 0 à 1
    const a = k < 0.45 ? FROM : MID, b = k < 0.45 ? MID : TO;
    const kk = k < 0.45 ? k / 0.45 : (k - 0.45) / 0.55;
    const x = a.x + (b.x - a.x) * kk, z = a.z + (b.z - a.z) * kk;
    // il regarde là où il va ; à l'arrêt il se tourne vers la planque et le poêle
    const ry = dir === 0 ? Math.PI + 0.3 * Math.sin(t * 1.5) : Math.atan2((b.x - a.x) * dir, (b.z - a.z) * dir);
    placeInspector(true, x, z, ry, dir === 0 ? 0 : t);
    setAttention([x, z]);                   // le contremaître se tourne vers l'inspecteur, au garde-à-vous
}

/** Visite en draisine : elle entre, l'inspecteur descend, va au bureau, fouille, revient, remonte, et elle repart. */
function railVisit(): void {
    const T1 = RIDE, T2 = T1 + STEP, T3 = T2 + WALK2, T4 = T3 + LOOK, T5 = T4 + WALK2, T6 = T5 + STEP, T7 = T6 + RIDE;
    const ease = (k: number) => k * k * (3 - 2 * k);                   // départ et arrivée en douceur
    let dx: number;                                                    // abscisse de la draisine
    if (t < T1) dx = DRAISINE_OUT + (DRAISINE_STOP - DRAISINE_OUT) * ease(t / RIDE);
    else if (t < T6) dx = DRAISINE_STOP;
    else if (t < T7) dx = DRAISINE_STOP + (DRAISINE_OUT - DRAISINE_STOP) * ease((t - T6) / RIDE);
    else { endVisit(); return; }
    placeDraisine(true, dx);
    // la porte reste levée tant que la draisine passe dessous
    holdDoor(!draisineInside(dx) || (t > T6));
    const deck = draisineSpot(dx);
    let x: number, z: number, y: number, ry: number, walking = false;
    if (t < T1 || t >= T6) {
        // debout sur la draisine, tourné vers l'avant
        x = deck.x; z = deck.z; y = DECK_Y; ry = t < T1 ? -Math.PI / 2 : Math.PI / 2;
    } else if (t < T2 || t >= T5) {
        // il descend (ou remonte) : petit pas de côté entre le plateau et le sol
        const k = t < T2 ? (t - T1) / STEP : 1 - (t - T5) / STEP;
        x = deck.x; z = deck.z + (OFF.z - deck.z) * k; y = DECK_Y * (1 - k) + floorHeight(x, z) * k; ry = Math.PI; walking = true;
    } else if (t < T3 || t >= T4) {
        // marche entre la draisine et le bureau (aller, puis retour)
        const k = t < T3 ? (t - T2) / WALK2 : 1 - (t - T4) / WALK2;
        x = OFF.x + (TO.x - OFF.x) * k; z = OFF.z + (TO.z - OFF.z) * k; y = floorHeight(x, z);
        ry = Math.atan2((TO.x - OFF.x) * (t < T3 ? 1 : -1), (TO.z - OFF.z) * (t < T3 ? 1 : -1)); walking = true;
    } else {
        // au bureau : il regarde la planque et le poêle, puis fouille
        x = TO.x; z = TO.z; y = floorHeight(x, z); ry = Math.PI + 0.3 * Math.sin(t * 1.5);
        if (!checked) { checked = true; search(); if (state.ending) return; }
    }
    placePerson(inspectorP, true, x, y, z, ry, walking);
    setAttention([x, z]);
}
