import { Vector3 } from "@babylonjs/core";
import { bus } from "../core/EventBus.ts";
import { resetGame, state, type EndingId } from "../core/GameState.ts";
import { camera } from "../scene/MineScene.ts";
import { RAIL_Z, trackZ, X_DOOR } from "../scene/EnvironmentBuilder.ts";
import { cartState, cartX, cineDepart, cineDock, holdDoor, seatPose, updateCart } from "../scene/CartController.ts";
import { cineGear, cinePose, cineSit, cineStand } from "../scene/Character.ts";
import { frame as photoFrame, medal, setAlarm, setPhotoOverride, updateStatusProps } from "../scene/StatusProps.ts";
import { macha, micha, nadia, placeFigure, placeGuard, placeInspector, posterPoint, seriozha, setFlag, setTarp, updateStoryProps, type Figure } from "../scene/StoryProps.ts";
import { setAlert, setPower, updateLights } from "../scene/LightingFX.ts";
import { updateModels } from "../scene/Models.ts";
import { closeModal } from "./LetterModal.ts";
import { closeBook } from "./UpgradeModal.ts";
import * as snd from "./IntroSound.ts";
import { CAMP_LINE, ESCAPE, GOULAG, HERO, REASONS, RESTART, SKIP, TITLES, TRIAL as TRIAL_TXT } from "./EndingTexts.ts";
import { CAMP, columnAt, setMood, showSet, TRIAL, updateCamp, updateTrial } from "../scene/EndingSets.ts";
import { CER, HERO_SPOT, showCeremony, updateCeremony } from "../scene/CeremonySet.ts";
import { BOR, HILL, placeLantern, showBorder, updateBorder } from "../scene/BorderSet.ts";
import { DOOR, ROOM, showRoom, TABLE } from "../scene/RoomSet.ts";
import { speak, stopVoice } from "./Voice.ts";
import type { Who } from "../data/VoiceLines.ts";
import { DECK_Y, DRAISINE_OUT, DRAISINE_STOP, placeDraisine, TRAILER_GAP } from "../scene/Draisine.ts";
import { guardP, inspectorP, placePerson, posePerson } from "../scene/People.ts";
import { floorHeight } from "../scene/Cave.ts";

/* Cinématiques de fin (une minute environ chacune), sur le même principe que l'intro (Intro.ts) :
   la caméra suit une suite de plans, pendant que des calques HTML affichent les textes (EndingTexts.ts),
   que les voix les lisent (Voice.ts) et que IntroSound.ts joue les sons. Chaque fin commence dans la vraie mine,
   puis continue dans des décors construits loin de la mine et allumés seulement pour elle.
   Les trois fins, et leurs variantes :
   1. le Parti vous adore (hero / hero_bitter) : Spoutnik à la radio, le convoi pavoisé, l'affiche 8 sur 8 ;
      puis la remise de la médaille à Moscou (scene/CeremonySet.ts : la salle debout, les flashs, la famille au
      premier rang… ou trois chaises vides) ; puis le soir dans l'appartement (scene/RoomSet.ts) ;
   2. l'opposition (escape / escape_alone) : de nuit, Sérioja sort de la planque (suivi de la famille, ou le mineur emporte
      seulement la photo) ; l'alarme sonne, le convoi file vers la porte et l'inspecteur arrive trop tard ;
      puis la frontière de nuit sous le projecteur du mirador (scene/BorderSet.ts) ; puis l'aube de l'autre côté
      avec la famille, ou, seul, une chambre à Vienne sous la pluie avec les lettres revenues ;
   3. le Goulag (5 variantes) : la draisine des agents, l'arrestation, la photo qui tombe et se brise,
      puis le procès (accusation selon la variante, verdict, coup de marteau) et l'arrivée au camp dans la neige
      (décors de scene/EndingSets.ts).
   À la fin : le titre, un résumé de la partie et « Recommencer ». Échap ou « Passer » mènent directement au titre. */

type Cam = { pos: Vector3; tgt: Vector3 };
/** Un plan : de « start » à « start + dur » secondes ; pose(k, u) donne la caméra (k : avancement adouci 0→1, u : secondes depuis le début du plan).
    fadeIn : le plan sort du noir en fondu ; hold : l'écran reste noir (plan « invisible » derrière un texte tapé). */
interface Shot { start: number; dur: number; pose: (k: number, u: number) => Cam; fadeIn?: boolean; hold?: boolean }
interface Cue { at: number; run: () => void; done?: boolean }

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const lerp = (a: Vector3, b: Vector3, k: number) => Vector3.Lerp(a, b, k);
/** Interpolation douce (accélère puis ralentit). */
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

let phase: "off" | "play" | "title" = "off";
let id: EndingId = "hero";
let time = 0, end = 30;
let shots: Shot[] = [], cues: Cue[] = [];
let prevShot = -1;
let power = 1;                 // lumière de la mine (la fin « opposition » l'éteint peu à peu)
let cartRun = false;           // le convoi roule (départ de la fin « opposition »)
let miner: ((u: number) => void) | null = null;          // pose du mineur à chaque image
let actors: ((t: number) => void) | null = null;         // agents du Comité (fin « Goulag »)
let fall = -1;                 // chute du cadre photo (secondes depuis son début, -1 = pas de chute)

/* ---------- calques HTML ---------- */
const root = document.createElement("div");
root.id = "endcine";
root.hidden = true;
root.innerHTML = `
  <div class="e-bar top"></div><div class="e-bar bottom"></div>
  <div class="e-black"></div>
  <div class="e-type"></div>
  <div class="e-letter paper"><h2></h2><div class="from"></div><p></p><div class="e-stamp"></div></div>
  <div class="e-caption"></div>
  <div class="e-title"><h1></h1><p class="reason"></p><p class="stats"></p><button class="e-restart"></button></div>
  <button class="e-skip"></button>`;
document.body.appendChild(root);
const $ = <E extends HTMLElement>(s: string) => root.querySelector(s) as E;
const black = $(".e-black"), typeEl = $(".e-type"), letter = $(".e-letter"), caption = $(".e-caption"), title = $(".e-title");
const stampEl = $(".e-stamp");
const skipBtn = $<HTMLButtonElement>(".e-skip"), restartBtn = $<HTMLButtonElement>(".e-restart");
skipBtn.textContent = SKIP;
restartBtn.textContent = RESTART;

/** Affiche (ou cache) un calque avec un fondu CSS. */
const show = (el: HTMLElement, on: boolean) => el.classList.toggle("on", on);
/** Écran noir : fondu vers le noir (on = true) ou retour de l'image (on = false) en « sec » secondes. */
function toBlack(on: boolean, sec = 1): void {
    black.style.transition = `opacity ${sec}s`;
    black.style.opacity = on ? "1" : "0";
}
/** Coupure entre deux plans : noir instantané puis retour de l'image en fondu. */
function dip(): void {
    black.style.transition = "none"; black.style.opacity = "1";
    void black.offsetWidth;
    toBlack(false, 0.7);
}
/** Légende en bas de l'écran (texte vide = on la cache). */
function say(text: string, who?: Who): void {
    if (text) caption.textContent = text;
    show(caption, !!text);
    // lecture à voix haute : Sérioja, un agent du Comité (ordres criés), ou le narrateur
    const judge = text === TRIAL_TXT.verdict || Object.values(TRIAL_TXT.charge).includes(text);
    if (text && who) { speak(who, text); return; }
    if (text) speak(text === ESCAPE.seriozha ? "seriozha" : text === ESCAPE.alarm || text === GOULAG.order ? "agent" : judge ? "party" : "narr", text);
}
/** Texte tapé à la machine (une lettre toutes les 45 ms, avec le bruit de frappe). */
function typeLine(text: string): void {
    typeEl.classList.remove("out");
    const line = document.createElement("div");
    typeEl.appendChild(line);
    speak("narr", text);
    let i = 0;
    const tid = setInterval(() => {
        if (phase !== "play") { clearInterval(tid); return; }
        line.textContent = text.slice(0, ++i);
        if (text[i - 1] !== " ") snd.typeClick();
        if (i >= text.length) clearInterval(tid);
    }, 45);
}
/** Efface les lignes tapées (en fondu). */
function clearType(): void {
    typeEl.classList.add("out");
    setTimeout(() => { if (typeEl.classList.contains("out")) typeEl.innerHTML = ""; }, 1000);
}
/* ---------- repères dans la mine ---------- */
/** Bureau : le cadre photo (la fin « Goulag » le filme quand il tombe). */
const photoAt = () => photoFrame.getAbsolutePosition().add(v(0, 0.2, 0));
/** La planque (voir StoryProps.ts) : Sérioja et la famille en sortent dans la fin « l'opposition ». */
const HIDE = { x: -5.4, z: -2.45 };
/** Où se tient le mineur dans la fin « Goulag » (devant le bureau, face à la porte). */
const M = { x: 0.1, z: -1.5 };
/* Arrestation en draisine (fin « Goulag ») :
   0,6 → 4,6 s  la draisine entre par la grille ; l'inspecteur pompe le balancier, l'agent est sur la remorque ;
   4,6 → 5,3 s  ils descendent côté couloir ;  5,3 → 7 s  ils viennent se planter devant le mineur ;
   9 → 11,2 s   ils l'emmènent jusqu'à la remorque ;  11,2 → 11,8 s  tout le monde monte ;
   12 → 15,2 s  la draisine repart par la grille (le noir tombe à 14,6 s). */
const D_IN0 = 0.6, D_IN1 = 4.6, OFF1 = 5.3, AT = 7.0;
const ESC0 = 9.0, BOARD = 11.2, ON = 11.8, D_OUT0 = 12.0, D_OUT1 = 15.2;
/** Où ils se tiennent face au mineur. */
const INSP_TO = v(1.65, 0, -1.6), GUARD_TO = v(1.4, 0, -0.55);
/** Abscisse de la draisine à l'instant t (départ et arrivée en douceur). */
function draiX(t: number): number {
    const ease = (k: number) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
    if (t < D_OUT0) return DRAISINE_OUT + (DRAISINE_STOP - DRAISINE_OUT) * ease((t - D_IN0) / (D_IN1 - D_IN0));
    return DRAISINE_STOP + (DRAISINE_OUT - DRAISINE_STOP) * ease((t - D_OUT0) / (D_OUT1 - D_OUT0));
}
/** Places à bord (dx : abscisse de la draisine) : l'inspecteur au balancier, le prisonnier et l'agent sur la remorque. */
const seat = { insp: -0.45, pris: TRAILER_GAP - 0.35, guard: TRAILER_GAP + 0.4 };
const onBoard = (dx: number, off: number) => v(dx + off, DECK_Y, trackZ(dx + off));
/** Là où chacun pose le pied, à côté de sa place (côté couloir, loin du levier). */
const beside = (off: number) => v(DRAISINE_STOP + off, 0, 0.35);
/** Position de a vers b, de t0 à t1 (avant t0 : a, après t1 : b). */
function move(a: Vector3, b: Vector3, t: number, t0: number, t1: number): Vector3 {
    return lerp(a, b, Math.min(1, Math.max(0, (t - t0) / (t1 - t0))));
}
/** Hauteur pendant qu'on monte (ou descend) : du sol au plateau. */
const floorY = (p: Vector3) => p.y > 0 ? p.y : floorHeight(p.x, p.z);
/** Le prisonnier à l'instant t : devant le bureau, puis marche vers la remorque, monte, et s'en va avec elle. */
function prisonerAt(t: number): Vector3 {
    if (t < BOARD) return move(v(M.x, 0, M.z), beside(seat.pris), t, ESC0, BOARD);
    if (t < ON) return move(beside(seat.pris), onBoard(DRAISINE_STOP, seat.pris), t, BOARD, ON);
    return onBoard(draiX(t), seat.pris);
}
/** Un agent (inspecteur ou garde) : à bord à l'arrivée, descend, se plante devant le mineur, l'escorte, remonte. */
function agentAt(t: number, off: number, to: Vector3, escortTo: Vector3): Vector3 {
    if (t < D_IN1) return onBoard(draiX(t), off);
    if (t < OFF1) return move(onBoard(DRAISINE_STOP, off), beside(off), t, D_IN1, OFF1);
    if (t < ESC0) return move(beside(off), to, t, OFF1, AT);
    if (t < BOARD) return move(to, escortTo, t, ESC0, BOARD);
    if (t < ON) return move(escortTo, onBoard(DRAISINE_STOP, off), t, BOARD, ON);
    return onBoard(draiX(t), off);
}

/* ---------- les trois fins ---------- */
function buildHero(bitter: boolean): void {
    medal.setEnabled(true);
    setPhotoOverride(bitter);              // variante amère : la photo est fissurée
    setFlag(true);
    const head = cartX();
    /* après la mine (0 à 22 s) : la cérémonie à Moscou (CER0), puis le soir à la maison (ROOM0) */
    const CER0 = 22.6, ROOM0 = CER0 + 25.8;
    end = ROOM0 + 20;
    const lastLines = bitter ? HERO.lastBitter : HERO.last;
    // le mineur : fier à côté du premier wagon ; puis sur l'estrade, face à la salle ; puis il rentre chez lui
    miner = () => {
        if (time < CER0 - 0.3) { cineStand(head - 0.3, RAIL_Z - 1.7, head - 0.3, RAIL_Z); return; }
        cineGear(false);                                   // hors de la mine : ni pioche ni sac (à chaque image, par sécurité)
        if (time < ROOM0 - 0.3) { cinePose(HERO_SPOT.x, HERO_SPOT.y, HERO_SPOT.z, Math.PI); return; }
        if (bitter) { cinePose(ROOM.x, 0, ROOM.z - 0.95, 0); return; }               // seul, debout devant la table
        const u = time - ROOM0, p = move(DOOR, ROOM.add(v(-1.8, 0, -0.9)), u, 0.4, 1.8);
        cinePose(p.x, 0, p.z, Math.PI / 2, u > 0.4 && u < 1.8);                         // il passe la porte
    };
    actors = (t) => {
        // la cérémonie : le dignitaire, la salle, les flashs (u : secondes depuis le début de la scène)
        if (t >= CER0 - 0.3 && t < ROOM0 - 0.3) { updateCeremony(t - CER0, 11.0, 14.2, 14.2, [14.4, 15.3, 16.2, 18.5, 20.5, 23.2]); return; }
        if (t < ROOM0 - 0.3 || bitter) { for (const p of [nadia, macha, micha]) placePerson(p, false); return; }
        // à la maison : Nadia l'attend près de la table, Macha applaudit, Micha court se jeter dans ses bras
        const u = t - ROOM0, mp = ROOM.add(v(-1.8, 0, -0.9));
        posePerson(nadia, ROOM.x + 0.2, 0, ROOM.z - 0.6, -Math.PI / 2, u > 1.6 ? "Wave" : "Idle", 0.7);
        posePerson(macha, ROOM.x + 1.1, 0, ROOM.z + 0.9, -Math.PI / 2 - 0.4, u > 1.4 ? "Wave" : "Idle", 1.1);
        const mi = move(ROOM.add(v(0.7, 0, -1.5)), mp.add(v(0.55, 0, -0.1)), u, 1.3, 2.6);
        posePerson(micha, mi.x, 0, mi.z, -Math.PI / 2, u > 1.3 && u < 2.6 ? "Run" : "Wave", 1.2);
    };
    const roomShots: Shot[] = bitter ? [
        // l'appartement froid : on s'approche lentement du héros, seul devant son assiette
        { start: ROOM0, dur: 6, fadeIn: true, pose: (k) => ({ pos: ROOM.add(lerp(v(2.3, 2.1, -2.1), v(1.6, 1.8, -1.6), k)), tgt: ROOM.add(v(-0.1, 1.0, 0.0)) }) },
    ] : [
        // l'appartement : le héros rentre, la famille l'attend
        { start: ROOM0, dur: 6, fadeIn: true, pose: (k) => ({ pos: ROOM.add(lerp(v(2.4, 2.2, -2.1), v(2.0, 2.0, -1.8), k)), tgt: ROOM.add(v(-1.0, 1.0, -0.3)) }) },
    ];
    shots = [
        { start: 0, dur: 11, pose: () => ({ pos: v(head - 6, 2.0, RAIL_Z - 2.4), tgt: v(head - 1.5, 1.3, RAIL_Z) }) },
        // travelling le long du convoi pavoisé, jusqu'au drapeau
        { start: 11, dur: 6, fadeIn: true, pose: (k) => ({ pos: lerp(v(head - 7.5, 2.0, RAIL_Z - 2.6), v(head - 2.2, 2.6, RAIL_Z - 3.0), k), tgt: lerp(v(head - 3.5, 1.2, RAIL_Z), v(head, 2.0, RAIL_Z), k) }) },
        // l'affiche du Plan : 8 sur 8
        { start: 17, dur: CER0 - 17, pose: (k) => { const p = posterPoint(); return { tgt: p, pos: p.add(lerp(v(0.7, -0.4, 2.7), v(0.15, -0.15, 1.8), k)) }; } },
        // LA CÉRÉMONIE : la salle vue du fond, la tribune, la remise de la médaille, le premier rang, la médaille
        { start: CER0, dur: 5, fadeIn: true, pose: (k) => ({ pos: CER.add(lerp(v(0.3, 3.4, -7.3), v(0.2, 2.9, -6.0), k)), tgt: CER.add(v(0, 2.4, 5)) }) },
        { start: CER0 + 5, dur: 6.5, pose: (k) => ({ pos: CER.add(lerp(v(2.5, 2.0, 2.3), v(2.7, 2.0, 2.8), k)), tgt: CER.add(v(3.4, 2.25, 5.25)) }) },
        { start: CER0 + 11.5, dur: 5, pose: (k) => ({ pos: CER.add(lerp(v(-2.0, 2.0, 1.2), v(-1.5, 1.95, 1.7), k)), tgt: HERO_SPOT.add(v(0.3, 1.25, 0)) }) },
        bitter
            ? { start: CER0 + 16.5, dur: 5.5, pose: (k) => ({ pos: CER.add(lerp(v(-2.3, 2.0, 1.5), v(-2.5, 1.65, 0.95), k)), tgt: CER.add(v(-2.5, 0.7, -1.35)) }) }
            : { start: CER0 + 16.5, dur: 5.5, pose: (k) => ({ pos: CER.add(lerp(v(-1.2, 2.3, 2.4), v(-1.6, 2.1, 2.0), k)), tgt: CER.add(v(-2.5, 1.1, -1.2)) }) },
        { start: CER0 + 22, dur: 3.6, pose: (k) => ({ pos: HERO_SPOT.add(lerp(v(0.35, 1.55, -1.3), v(0.2, 1.45, -0.95), k)), tgt: HERO_SPOT.add(v(-0.04, 1.32, 0)) }) },
        ...roomShots,
        // la médaille sur la table
        { start: ROOM0 + 6, dur: 4.6, pose: (k) => ({ pos: TABLE.add(lerp(v(0.8, 0.75, -1.0), v(0.5, 0.5, -0.7), k)), tgt: TABLE.add(v(0.1, 0, 0.02)) }) },
        { start: ROOM0 + 10.6, dur: end - ROOM0 - 10.6, hold: true, pose: () => ({ pos: TABLE.add(v(0.5, 0.5, -0.7)), tgt: TABLE.add(v(0.1, 0, 0.02)) }) },
    ];
    cues = [
        { at: 0.2, run: () => snd.radio(10.5) },
        { at: 0.8, run: () => typeLine(HERO.radio[0]) },
        { at: 2.2, run: () => typeLine(HERO.radio[1]) },
        { at: 5.8, run: () => snd.sputnik(8) },
        { at: 10.3, run: () => clearType() },
        { at: 11.8, run: () => say(HERO.convoy) },
        { at: 16.6, run: () => say("") },
        { at: 17.6, run: () => say(HERO.poster) },
        { at: 21.6, run: () => { say(""); toBlack(true, 0.6); } },
        // la cérémonie
        { at: CER0 - 0.4, run: () => { setFlag(false); cineGear(false); showCeremony(true, bitter); } },     // (sans pioche ni sac, en costume de fête)
        { at: CER0 + 0.5, run: () => say(HERO.hall) },
        { at: CER0 + 5.3, run: () => say(HERO.speech, "party") },
        { at: CER0 + 14.2, run: () => { say(""); snd.applause(9); snd.chord(5, snd.MAJOR); } },
        ...[14.4, 15.3, 16.2, 18.5, 20.5, 23.2].map(u => ({ at: CER0 + u, run: () => snd.flash() })),
        { at: CER0 + 16.8, run: () => say(bitter ? HERO.frontBitter : HERO.front) },
        { at: CER0 + 22, run: () => say("") },
        { at: CER0 + 25, run: () => toBlack(true, 0.6) },
        // le soir, à la maison
        { at: ROOM0 - 0.2, run: () => { showCeremony(false); showRoom(bitter ? "bitter" : "home"); } },
        { at: ROOM0 + 0.8, run: () => say(bitter ? HERO.homeBitter : HERO.home) },
        { at: ROOM0 + 6, run: () => { say(""); snd.chord(6, bitter ? snd.MINOR : snd.MAJOR); } },
        { at: ROOM0 + 10.4, run: () => toBlack(true, 0.8) },
        { at: ROOM0 + 11.2, run: () => { hideSets(); typeLine(lastLines[0]); } },
        { at: ROOM0 + 14.6, run: () => typeLine(lastLines[1]) },
    ];
}

function buildEscape(alone: boolean): void {
    // seul, un plan de plus (le mineur prend la photo sur le bureau) : tout le reste est décalé de « d » secondes
    const d = alone ? 1 : 0;
    const C = 10 + d, D = C + 4.5, B = D + 6;                // début des plans « alarme », « départ », puis le noir
    /* après la fuite : la frontière de nuit (BOR0), puis l'aube de l'autre côté (ou, seul, une chambre à Vienne) (AFT0) */
    const BOR0 = B + 1.6, AFT0 = BOR0 + 18.2;
    end = AFT0 + 18;
    power = 0.35;                                            // c'est la nuit : la mine est presque éteinte
    state.hideoutOpen = false; state.hidFugitive = false;
    const head = cartX(), wz = trackZ(head);                 // premier wagon de minerai (celui de la bâche)
    const out = v(HIDE.x, 0, HIDE.z + 0.5);                  // sortie de la planque
    const atWagon = (dx: number) => v(head + dx, 0, wz - 0.8);
    // un personnage qui marche de « a » à « b » entre les instants t0 et t1 (secondes), caché avant et (si gone) après
    const walk = (f: Figure, a: Vector3, b: Vector3, t0: number, t1: number, gone: boolean, look?: Vector3) => (t: number) => {
        if (t < t0 || (gone && t >= t1)) { placeFigure(f, false); return; }
        const k = Math.min(1, (t - t0) / (t1 - t0)), p = lerp(a, b, k);
        const l = k < 1 || !look ? b.subtract(a) : look.subtract(p);
        placeFigure(f, true, p.x, p.z, Math.atan2(l.x, l.z), k < 1 ? t : 0);
    };
    const minerAt = v(head + 2.3, 0, wz - 1.7);              // le mineur attend sur le quai, près du wagon passager
    const seri = [walk(seriozha, out, v(head + 0.1, 0, wz - 2.1), 1.4, 4.0, false, minerAt)];
    const fam: ((t: number) => void)[] = [];
    if (!alone) {
        // Nadia, puis Macha, puis Micha sortent de la planque et montent dans le wagon ; Sérioja tire la bâche
        fam.push(walk(nadia, out, atWagon(-0.3), 5.5, 7.6, true), walk(macha, out, atWagon(0.2), 6.2, 8.2, true), walk(micha, out, atWagon(0.5), 6.9, 8.8, true));
        seri[0] = (t) => t < 8.6 ? walk(seriozha, out, v(head + 0.1, 0, wz - 2.1), 1.4, 4.0, false, minerAt)(t)
            : walk(seriozha, v(head + 0.1, 0, wz - 2.1), atWagon(0.9), 8.6, 9.6, true)(t);
    } else {
        // seul : Sérioja va se cacher dans le wagon pendant que le mineur prend la photo
        seri[0] = (t) => t < 6.5 ? walk(seriozha, out, v(head + 0.1, 0, wz - 2.1), 1.4, 4.0, false, minerAt)(t) : placeFigure(seriozha, false);
    }
    // l'inspecteur accourt du fond de la galerie et longe le quai jusqu'à la porte… trop tard
    const RUN0 = -19, RUN1 = 0.4;
    const runner = (t: number) => {
        if (t < C) { placeInspector(false); return; }
        const k = Math.min(1, (t - C) / (B - 0.3 - C));
        const x = RUN0 + (RUN1 - RUN0) * k, z = trackZ(x) - 1.45;
        placeInspector(true, x, z, k < 1 ? Math.PI / 2 : Math.PI / 2 + 0.15, k < 1 ? t * 1.6 : 0, true);   // il court
    };
    /* À la frontière, la colonne marche vers le passage (z = 0) puis au-delà ; elle s'immobilise de F0 à F1 secondes
       pendant que le projecteur passe. Rang 0 : Sérioja (et sa lanterne), 1 : le mineur, puis Nadia, Macha, Micha. */
    const F0 = 6.0, F1 = 8.6, SPEED = 1.2;
    const colZ = (i: number, u: number) => -12 + SPEED * (Math.min(u, F0) + Math.max(0, u - F1)) - i * 1.3;
    const colAt = (i: number, u: number) => BOR.add(v(Math.sin(i * 2.1) * 0.25, 0, colZ(i, u)));
    const moving = (u: number) => u < F0 || u > F1;
    const walkers: Figure[] = alone ? [seriozha] : [seriozha, nadia, macha, micha];
    const rankOf = (i: number) => (i === 0 ? 0 : i + 1);       // le mineur est au rang 1, juste derrière Sérioja
    actors = (t) => {
        if (t >= AFT0 - 0.3) {
            // l'aube : la famille au sommet de la colline, face au soleil (seul : personne d'autre que le mineur)
            placeInspector(false); placeLantern(false); placeFigure(seriozha, false);
            if (alone) { for (const f of [nadia, macha, micha]) placePerson(f, false); return; }
            placePerson(nadia, true, HILL.x + 0.6, HILL.y, HILL.z + 0.1, -0.35, false);
            placePerson(macha, true, HILL.x + 1.3, HILL.y, HILL.z + 0.3, -0.35, false);
            placePerson(micha, true, HILL.x - 0.35, HILL.y, HILL.z + 0.55, -0.35, false);
            return;
        }
        if (t >= BOR0 - 0.3) {
            // la frontière : la colonne avance dans la neige ; Sérioja tient la lanterne (il la cache quand le projecteur passe)
            placeInspector(false); setTarp(false);
            const u = t - BOR0;
            walkers.forEach((f, i) => { const p = colAt(rankOf(i), u); placePerson(f, true, p.x, 0, p.z, 0, moving(u)); });
            const s = colAt(0, u);
            placeLantern(!(u > F0 - 0.4 && u < F1), s.x + 0.32, 0.85, s.z + 0.15);
            updateBorder(u, (F0 + F1) / 2);
            return;
        }
        for (const a of [...seri, ...fam]) a(t); runner(t); setTarp(!alone && t >= 9.4);
    };
    // le mineur : sur le quai (ou, seul, au bureau), puis assis dans le wagon passager dès l'alarme
    const photo = photoFrame.getAbsolutePosition();
    miner = () => {
        if (time >= BOR0 - 0.3) cineGear(false);          // hors de la mine : ni pioche ni sac
        if (time >= AFT0 - 0.3) {
            // l'aube sur la colline (avec la famille), ou debout à la fenêtre de la chambre de Vienne (seul)
            if (alone) cinePose(ROOM.x + 0.1, 0, ROOM.z + 1.85, 0);
            else cinePose(HILL.x, HILL.y, HILL.z, -0.35);
            return;
        }
        if (time >= BOR0 - 0.3) { const u = time - BOR0, p = colAt(1, u); cinePose(p.x, 0, p.z, 0, moving(u)); return; }
        if (time >= C) { cineSit(true); return; }
        if (alone && time >= 6.5) {
            const k = Math.min(1, (time - 6.7) / 2.2), from = v(photo.x + 1.4, 0, -1.0), to = v(photo.x + 0.45, 0, -2.05);
            const p = lerp(from, to, Math.max(0, k));
            cineStand(p.x, p.z, k < 1 ? to.x : photo.x, k < 1 ? to.z : photo.z, k > 0 && k < 1);
            return;
        }
        cineStand(minerAt.x, minerAt.z, HIDE.x, HIDE.z);
    };
    const seat = () => { const s = seatPose(); return v(Math.min(s.x, X_DOOR + 1.5), 1.2, s.z); };
    shots = [
        // la nuit : la planque s'ouvre, Sérioja en sort ; le convoi attend au premier plan
        { start: 0, dur: alone ? 6.5 : 10, fadeIn: true, pose: (k) => ({ pos: lerp(v(head - 0.6, 3.0, wz + 1.9), v(head - 0.2, 2.7, wz + 1.5), k), tgt: v(head + 0.4, 0.9, HIDE.z + 0.5) }) },
    ];
    if (alone) shots.push(
        // le bureau : le mineur s'approche et emporte la photo de famille
        { start: 6.5, dur: C - 6.5, pose: (k) => ({ pos: lerp(v(photo.x - 0.2, 2.1, -0.1), v(photo.x - 0.05, 1.9, -0.5), k), tgt: v(photo.x + 0.2, 1.1, -2.6) }) });
    const after: Shot[] = alone ? [
        // Vienne : de dos, à la fenêtre où tombe la pluie ; puis la table, la photo et les lettres revenues
        { start: AFT0, dur: 5, fadeIn: true, pose: (k) => ({ pos: ROOM.add(lerp(v(-1.9, 1.9, -1.9), v(-1.4, 1.8, -1.3), k)), tgt: ROOM.add(v(0.1, 1.45, 2.4)) }) },
        { start: AFT0 + 5, dur: 7.6, pose: (k) => ({ pos: TABLE.add(lerp(v(-0.6, 0.8, -1.0), v(-0.42, 0.62, -0.78), k)), tgt: TABLE.add(v(0.15, 0.02, -0.08)) }) },
    ] : [
        // l'aube : de dos, la famille face au soleil levant ; puis de côté, plus près
        { start: AFT0, dur: 7, fadeIn: true, pose: (k) => ({ pos: HILL.add(lerp(v(1.6, 1.9, -6.5), v(1.0, 1.7, -4.6), k)), tgt: HILL.add(v(-1.5, 1.6, 10)) }) },
        { start: AFT0 + 7, dur: 5.6, pose: (k) => ({ pos: HILL.add(lerp(v(3.4, 1.7, 2.6), v(2.8, 1.6, 2.2), k)), tgt: HILL.add(v(0.3, 1.25, 0.2)) }) },
    ];
    shots.push(
        // l'alarme : au fond de la galerie, l'inspecteur accourt
        { start: C, dur: D - C, pose: (k) => ({ pos: lerp(v(head + 1.4, 2.3, wz - 2.3), v(head + 1.0, 2.1, wz - 2.1), k), tgt: v(-12, 1.3, trackZ(-12) - 0.6) }) },
        // la fuite : caméra fixe au-dessus de la voie, derrière le convoi ; le convoi file vers la porte, l'inspecteur arrive trop tard
        { start: D, dur: BOR0 - D, pose: () => ({ pos: v(head - 2.6, 2.7, wz + 0.15), tgt: lerp(seat(), v(X_DOOR, 1.1, RAIL_Z), 0.6) }) },
        // LA FRONTIÈRE : vue large depuis l'URSS ; près de la colonne immobile quand le projecteur passe ;
        // de l'autre côté, face au passage ; puis ils s'éloignent dans le brouillard
        { start: BOR0, dur: 6, fadeIn: true, pose: (k) => ({ pos: BOR.add(lerp(v(-9, 3.6, -15), v(-7, 3.1, -12.5), k)), tgt: BOR.add(v(0, 1, -4)) }) },
        { start: BOR0 + 6, dur: 4, pose: (k) => ({ pos: BOR.add(lerp(v(3.0, 1.3, -9.5), v(2.6, 1.2, -8.8), k)), tgt: BOR.add(v(0, 1.0, -6.5)) }) },
        { start: BOR0 + 10, dur: 5, pose: (k) => ({ pos: BOR.add(lerp(v(2.2, 1.6, 7.5), v(1.6, 1.5, 6.5), k)), tgt: BOR.add(v(0, 1.1, -1)) }) },
        { start: BOR0 + 15, dur: 3.2, pose: (k) => ({ pos: BOR.add(lerp(v(-2.5, 3.8, -8), v(-2.2, 4.1, -8.6), k)), tgt: BOR.add(v(0, 0.6, 8)) }) },
        ...after,
        { start: AFT0 + 12.6, dur: end - AFT0 - 12.6, hold: true, pose: () => after[1].pose(1, 0) },
    );
    const lines = alone ? ESCAPE.alone : ESCAPE.family;
    cues = [
        { at: 0, run: () => snd.windStart(0.2) },
        { at: 0.6, run: () => { state.hideoutOpen = true; snd.creak(); } },
        { at: 3.0, run: () => say(ESCAPE.seriozha) },
        { at: 8.0, run: () => say("") },
        ...(alone ? [{ at: 9.2, run: () => { photoFrame.setEnabled(false); snd.paper(); } }] : [{ at: 9.4, run: () => snd.paper() }]),
        { at: C, run: () => { setAlarm(true); snd.siren(7); } },
        { at: C + 0.8, run: () => say(ESCAPE.alarm) },
        { at: D - 0.5, run: () => { cineDepart(); cartRun = true; snd.clunk(); } },
        { at: D + 0.4, run: () => snd.rumble(5) },
        { at: D - 0.3, run: () => say("") },
        { at: B, run: () => { toBlack(true, 0.8); setAlarm(false); } },
        { at: B + 0.8, run: () => { cartRun = false; placeInspector(false); power = 1; } },
        // la frontière
        { at: BOR0 - 0.3, run: () => { cineGear(false); showBorder("night"); snd.windStop(0.5); snd.windStart(0.32); } },
        { at: BOR0 + 0.6, run: () => say(ESCAPE.border) },
        { at: BOR0 + 3.2, run: () => say(ESCAPE.guide, "seriozha") },
        { at: BOR0 + 7.6, run: () => say("") },
        { at: BOR0 + 17.4, run: () => toBlack(true, 0.7) },
        // après
        { at: AFT0 - 0.3, run: () => { showBorder(null); snd.windStop(0.4); if (alone) { showRoom("vienna"); snd.rain(0.22); } else showBorder("dawn"); } },
        { at: AFT0 + 0.6, run: () => say(lines[0]) },
        { at: AFT0 + 3.4, run: () => say(lines[1]) },
        { at: AFT0 + 7.6, run: () => { say(lines[2]); snd.chord(6, alone ? snd.MINOR : snd.MAJOR); } },
        { at: AFT0 + 11.6, run: () => say("") },
        { at: AFT0 + 12.4, run: () => { toBlack(true, 0.8); snd.windStop(2); } },
        { at: AFT0 + 13.4, run: () => { hideSets(); typeLine(alone ? ESCAPE.lastAlone : ESCAPE.last); } },
    ];
}

/** Éteint tous les décors de fin (tribunal, camp, salle de la cérémonie, frontière, chambre) et leurs figurants. */
function hideSets(): void {
    showSet(null); showCeremony(false); showBorder(null); showRoom(null); placeLantern(false);
    for (const f of [nadia, macha, micha, seriozha]) placePerson(f, false);
    setMood(null);
}

/* Fin « Goulag » : temps de début du procès (TS) et de l'arrivée au camp (CS). */
const TS = 21.4, CS = TS + 15.2, CLOSE = 10.5;
function buildGoulag(): void {
    end = CS + 26;
    const why = GOULAG.why[id] ?? GOULAG.why.goulag;
    // le mineur attend devant le bureau, puis il est emmené vers la porte, encadré par les deux agents ;
    // après le noir, il n'est plus là (on le pose loin, hors champ)
    miner = () => {
        if (time < ESC0) cineStand(M.x, M.z, 1.5, -1.2);
        else if (time < D_OUT1 + 0.2) {
            // il marche jusqu'à la remorque, tête basse, sans résister, monte, et part debout face à la grille
            const p = prisonerAt(time), q = prisonerAt(time + 0.1);
            const walking = time < ON;
            const ry = walking ? Math.atan2(q.x - p.x, q.z - p.z) : Math.PI / 2;
            cinePose(p.x, floorY(p), p.z, ry, walking && q.subtract(p).length() > 0.001);
        } else if (time < TS) cineStand(-14, 3.6, -10, 3.6);
        // au tribunal : debout dans le box, face aux juges
        else if (time < CS) cinePose(TRIAL.x, 0, TRIAL.z - 1.6, 0);
        // au camp : en tête de la colonne de détenus
        else { const u = time - CS, a = columnAt(0, u), b = columnAt(0, u + 0.1); cinePose(a.x, 0, a.z, 0, b.z > a.z + 0.001); }
    };
    // les deux agents entrent par la porte et viennent se planter devant le mineur
    actors = (t) => {
        // au tribunal : l'agent garde le box, l'inspecteur requiert depuis sa table ; les juges sont derrière la leur
        if (t >= TS && t < CS) {
            placeGuard(true, TRIAL.x - 1.3, TRIAL.z - 1.9, 0, 0);
            placeInspector(true, TRIAL.x + 3.2, TRIAL.z + 0.0, -Math.PI / 2, 0);
            updateTrial();
            return;
        }
        if (t >= CS) { placeInspector(false); placeGuard(false); updateCamp(t - CS, CLOSE); return; }
        if (t >= D_OUT1 + 0.2) { placeInspector(false); placeGuard(false); placeDraisine(false); return; }
        // la draisine et sa remorque
        placeDraisine(true, draiX(t), true);
        // les deux agents : ils regardent où ils vont ; à bord, vers l'avant ; arrêtés, vers le mineur
        const pr = prisonerAt(t);
        for (const [p, off, to, esc] of [[inspectorP, seat.insp, INSP_TO, beside(seat.insp)], [guardP, seat.guard, GUARD_TO, beside(seat.guard).add(v(0.2, 0, -0.5))]] as const) {
            const a = agentAt(t, off, to, esc), b = agentAt(t + 0.1, off, to, esc);
            const moving = b.subtract(a).length() > 0.001, aboard = a.y > 0 && (t < D_IN1 || t >= ON);
            const ry = aboard ? (t < D_IN1 ? -Math.PI / 2 : Math.PI / 2)
                : moving ? Math.atan2(b.x - a.x, b.z - a.z) : Math.atan2(pr.x - a.x, pr.z - a.z);
            placePerson(p, true, a.x, floorY(a), a.z, ry, moving && !aboard);
        }
    };
    shots = [
        // plan large : la lampe rouge clignote, les deux hommes entrent
        // (on regarde d'abord la draisine qui entre, puis le mineur quand ils descendent)
        { start: 0, dur: 7, fadeIn: true, pose: (k) => ({ pos: lerp(v(-2.8, 2.6, 2.0), v(-2.0, 2.3, 1.3), k), tgt: lerp(v(2.6, 1.1, 0.9), v(1.2, 1.3, -1.0), Math.min(1, Math.max(0, (k * 7 - 4.4) / 2.2))) }) },
        // face à face, par-dessus l'épaule du mineur
        { start: 7, dur: 2, pose: (k) => ({ pos: lerp(v(M.x - 1.5, 2.05, M.z - 0.55), v(M.x - 1.15, 1.95, M.z - 0.45), k), tgt: v(1.75, 1.8, -1.2) }) },
        // l'arrestation : on suit le prisonnier, sans pioche ni sac, emmené jusqu'à la remorque entre les deux agents
        { start: 9, dur: 3, pose: (_k, u) => { const p = prisonerAt(9 + u); return { pos: v(-1.4, 2.2, 3.0), tgt: v(p.x, 1.2, p.z) }; } },
        // puis la draisine repart par la grille, le prisonnier debout sur la remorque
        { start: 12, dur: 3.4, pose: (k, u) => { const p = prisonerAt(12 + u); return { pos: lerp(v(-0.4, 1.9, 3.3), v(0.4, 1.9, 3.2), k), tgt: v(p.x, 1.3, p.z) }; } },
        // le bureau : le cadre tombe et se brise
        { start: 15.4, dur: 5.6, fadeIn: true, pose: (k) => { const t = photoAt(); return { tgt: t.add(v(0, -0.1, 0.1)), pos: t.add(lerp(v(-0.5, 0.75, 1.1), v(-0.35, 0.6, 0.85), k)) }; } },
        // LE PROCÈS : la salle vue de derrière le box, puis le président qui lit, puis l'accusé vu de l'estrade
        { start: TS, dur: 3.2, fadeIn: true, pose: (k) => ({ pos: TRIAL.add(lerp(v(0.6, 2.7, -4.2), v(0.4, 2.3, -3.3), k)), tgt: TRIAL.add(v(0, 1.6, 2.6)) }) },
        { start: TS + 3.2, dur: 5.0, pose: (k) => ({ pos: TRIAL.add(lerp(v(0.7, 1.95, 0.6), v(0.5, 1.95, 0.9), k)), tgt: TRIAL.add(v(0, 2.0, 3.0)) }) },
        { start: TS + 8.2, dur: CS - TS - 8.2, pose: (k) => ({ pos: TRIAL.add(lerp(v(0.9, 2.5, 3.7), v(0.7, 2.4, 3.4), k)), tgt: TRIAL.add(v(0, 1.3, -1.6)) }) },
        // LE CAMP : plan large du portail dans la neige, puis derrière la colonne, puis du mirador quand le portail se ferme
        { start: CS, dur: 5, fadeIn: true, pose: (k) => ({ pos: CAMP.add(lerp(v(-7, 2.8, -15), v(-5.5, 2.5, -12.5), k)), tgt: CAMP.add(v(0, 1.8, -3)) }) },
        // à côté de la colonne, vers le portail (la caméra s'arrête avant le portail : sinon elle bute dans le poteau)
        { start: CS + 5, dur: 4.5, pose: (k, u) => { const p = columnAt(0, Math.min(4, 5 + u)); return { pos: p.add(v(-3.2, 2.0 - 0.3 * k, -2.5)), tgt: CAMP.add(v(0, 3.4, 0)) }; } },
        { start: CS + 9.5, dur: 4.5, pose: (k) => ({ pos: CAMP.add(lerp(v(3.9, 8.0, 3.6), v(3.6, 8.3, 4.0), k)), tgt: CAMP.add(v(0, 0.6, 1.8)) }) },   // à côté du mirador, en plongée
        { start: CS + 14, dur: end - CS - 14, hold: true, pose: () => ({ pos: CAMP.add(v(3.6, 8.3, 4.0)), tgt: CAMP.add(v(0, 0.6, 1.8)) }) },
    ];
    cues = [
        { at: 0, run: () => { setAlarm(true); setAlert(true); holdDoor(true); } },     // la grille se lève : ils arrivent
        { at: 0.3, run: () => snd.siren(5.5) },
        { at: 1.0, run: () => say(GOULAG.alarm) },
        { at: 6.2, run: () => say("") },
        { at: 8.0, run: () => say(GOULAG.order) },
        { at: 9.0, run: () => cineGear(false) },
        { at: 10.6, run: () => say("") },                           // (le sous-titre « suivez-nous » ne reste pas pendant le départ)                   // on lui a pris sa pioche et son sac
        { at: 14.6, run: () => { say(""); toBlack(true, 0.6); setAlert(false); } },
        { at: D_OUT1 + 0.1, run: () => holdDoor(false) },
        { at: 15.2, run: () => snd.doorSlam() },
        { at: 16.6, run: () => { fall = 0; snd.creak(); } },
        { at: 20.8, run: () => toBlack(true, 0.5) },
        // le procès
        { at: TS - 0.2, run: () => { showSet("trial"); setAlarm(false); } },
        { at: TS + 0.8, run: () => say(TRIAL_TXT.charge[id] ?? TRIAL_TXT.charge.goulag) },
        // (chaque réplique attend la fin de la précédente : avant, le verdict coupait l'accusation)
        { at: TS + 8.2, run: () => say(TRIAL_TXT.verdict) },
        { at: TS + 13.8, run: () => { say(""); snd.stamp(); } },             // le coup de marteau
        { at: CS - 0.6, run: () => toBlack(true, 0.5) },
        // le camp
        { at: CS - 0.1, run: () => { showSet("camp"); snd.windStart(0.3); } },
        { at: CS + 5.4, run: () => say(CAMP_LINE) },
        { at: CS + CLOSE + 0.2, run: () => { say(""); snd.creak(); } },
        { at: CS + CLOSE + 2.2, run: () => snd.doorSlam() },
        { at: CS + 13.8, run: () => { toBlack(true, 0.8); snd.windStop(2); } },
        { at: CS + 14.7, run: () => { showSet(null); typeLine(why[0]); } },
        { at: CS + 17.7, run: () => typeLine(why[1]) },
        { at: CS + 21.4, run: () => { typeLine(GOULAG.last); snd.chord(4.5); } },
    ];
}

/* ---------- déroulement ---------- */
/** Vrai pendant une fin (cinématique ou écran final) : main.ts arrête alors le jeu. */
export const endingActive = (): boolean => phase !== "off";

bus.on("ENDING", (e) => {
    id = e as EndingId;
    closeBook(); closeModal();
    phase = "play";
    time = 0; prevShot = -1; power = 1; cartRun = false; fall = -1;
    miner = null; actors = null;
    for (const s of [letter, caption, title]) show(s, false);
    typeEl.innerHTML = ""; stampEl.classList.remove("on"); stampEl.textContent = "";
    root.hidden = false; skipBtn.hidden = false;
    document.body.classList.add("intro");          // cache l'interface de jeu (comme pendant l'intro)
    black.style.transition = "none"; black.style.opacity = "1";
    // caméra libre, sans les limites d'angle et de distance du jeu
    camera.detachControl();
    camera.lowerBetaLimit = 0.01; camera.upperBetaLimit = Math.PI - 0.01;
    camera.lowerRadiusLimit = 0.1; camera.upperRadiusLimit = 200;
    // la mine est remise en ordre pour le tournage : convoi à quai, pas d'inspecteur, pas d'alarme
    cineDock(); updateCart(0);
    placeInspector(false); placeGuard(false); placeDraisine(false); setAlarm(false); setFlag(false);
    if (id === "hero" || id === "hero_bitter") buildHero(id === "hero_bitter");
    else if (id === "escape" || id === "escape_alone") buildEscape(id === "escape_alone");
    else buildGoulag();
    for (const c of cues) c.done = false;
});

/** Écran final : titre de la fin, résumé de la partie et « Recommencer ». */
function showTitle(): void {
    phase = "title";
    hideSets();                                     // (on quitte les décors de fin, si on a passé la cinématique)
    skipBtn.hidden = true;
    say(""); show(letter, false); clearType();
    toBlack(true, 1.2);
    title.querySelector("h1")!.textContent = TITLES[id];
    title.querySelector(".reason")!.textContent = REASONS[id];      // la raison de cette fin, en clair
    const min = Math.max(1, Math.round(state.playTime / 60));
    title.querySelector(".stats")!.textContent = `${min} min de jeu · ${state.totalDelivered} unités livrées · ${state.plansOk} Plan(s) rempli(s) sur 8`;
    setTimeout(() => show(title, true), 900);
}
/** « Passer » ou Échap : on coupe les sons et on va directement au titre. */
function skip(): void {
    if (phase !== "play") return;
    snd.fadeAll(0.6);
    stopVoice();
    showTitle();
}
/** « Recommencer » : on range les accessoires des fins et on retourne au menu (Intro.ts écoute RESET). */
restartBtn.addEventListener("click", () => {
    phase = "off";
    root.hidden = true;
    show(title, false);
    medal.setEnabled(false); setFlag(false); placeGuard(false); placeInspector(false); placeDraisine(false);
    setPhotoOverride(null); setAlarm(false); setAlert(false);
    photoFrame.rotation.x = -0.18; photoFrame.setEnabled(true);
    for (const f of [seriozha, nadia, macha, micha]) placeFigure(f, false);
    setTarp(false);
    stopVoice();
    cineSit(false);
    resetGame();
});
skipBtn.addEventListener("click", skip);
// pendant une fin, les touches du jeu sont « avalées » ; Échap passe la cinématique
window.addEventListener("keydown", (e) => {
    if (phase === "off") return;
    e.stopImmediatePropagation();
    if (e.code === "Space" || e.code === "Escape") e.preventDefault();
    if (e.code === "Escape") skip();
});

/** Appelé à chaque image par main.ts tant qu'une fin est en cours (le jeu, lui, est arrêté). */
/** Outil de test (console) : ralentir la cinématique (speed 0.2) pour regarder un moment précis, et lire l'horloge. */
export const endingTest = { speed: 1, time: (): number => time };
export function updateEnding(dt: number, t: number): void {
    // le convoi roule ; une fois passé dans le noir derrière la porte, il ne revient pas (on l'arrête là)
    if (cartRun && cartState() === "OFFSCREEN_UNLOADING") cartRun = false;
    // (fins « Goulag » : le convoi reste à quai, mais la porte doit pouvoir se lever pour emmener le prisonnier)
    updateCart(cartRun || id.startsWith("goulag") ? dt : 0);
    updateModels(dt, t);
    updateStatusProps(t);
    updateStoryProps(dt, t);
    if (id === "hero" || id === "hero_bitter") setFlag(true, t);     // le drapeau ondule
    setPower(power);
    updateLights(t, dt);
    if (phase !== "play") return;
    time += dt * endingTest.speed;
    for (const c of cues) if (!c.done && time >= c.at) { c.done = true; c.run(); }
    // plan en cours ; changement de plan : coupure au noir, ou sortie du noir en fondu
    const i = shots.findIndex(s => time >= s.start && time < s.start + s.dur);
    const shot = shots[i === -1 ? shots.length - 1 : i];
    if (i !== prevShot && i !== -1) {
        if (shot.fadeIn) toBlack(false, 1.4);
        else if (prevShot !== -1 && !shot.hold) dip();
        prevShot = i;
    }
    const u = time - shot.start;
    const cam = shot.pose(ease(Math.min(1, Math.max(0, u / shot.dur))), u);
    camera.target.copyFrom(cam.tgt);
    camera.setPosition(cam.pos);
    miner?.(u);
    actors?.(time);
    // chute du cadre photo : il bascule en avant, face contre le bureau (0,35 s), et la vitre se brise
    if (fall >= 0) {
        const k = Math.min(1, fall / 0.35);
        photoFrame.rotation.x = -0.18 + 1.72 * k * k;
        if (fall < 0.35 && fall + dt >= 0.35) { snd.glassBreak(); setPhotoOverride(true); }
        fall += dt;
    }
    if (time >= end) showTitle();
}
