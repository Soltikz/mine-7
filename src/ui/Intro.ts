import { Vector3 } from "@babylonjs/core";
import { camera, canvas } from "../scene/MineScene.ts";
import { charPos, cineMine, cineSit } from "../scene/Character.ts";
import { bookMesh, miningBurst } from "../scene/EnvironmentBuilder.ts";
import { cartX } from "../scene/CartController.ts";
import { nodes } from "../scene/Nodes.ts";
import { X_DOOR } from "../scene/EnvironmentBuilder.ts";
import { RAIL_Z } from "../scene/Layout.ts";
import { clampedRadius } from "../scene/FollowCamera.ts";
import { cineCharge, cineCollapse, cineReset, previewPlugs, ZONES, zoneOpen } from "../scene/Zones.ts";
import { end, resetGame, state, type EndingId } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";
import { INTRO_TEXTS as T } from "./IntroTexts.ts";
import * as snd from "./IntroSound.ts";
import { closeMenu, openMenu } from "./Menu.ts";
import { startTutorial } from "./Tutorial.ts";
import { speak, speaking, stopVoice } from "./Voice.ts";

/* Menu principal et cinématique d'introduction (environ 52 s, jouée à chaque nouvelle partie).
   Elle est filmée dans la vraie mine : la caméra du jeu suit une suite de plans (travellings d'un point à un autre),
   pendant que des calques HTML affichent les textes (IntroTexts.ts) et que IntroSound.ts joue les sons.
   Déroulement : menu (la caméra glisse lentement dans la galerie) → cinématique → la caméra rejoint en douceur
   sa place derrière le mineur → le tutoriel du Parti commence (Tutorial.ts).
   Pendant le menu et la cinématique, le jeu est en pause et les commandes sont bloquées. « Passer » ou Échap abrège. */

type Cam = { pos: Vector3; tgt: Vector3 };
interface Shot { start: number; dur: number; from: () => Cam; to: () => Cam }
/** wait : ce repère (qui efface un texte) attend que la voix ait fini de le lire et que le joueur ait eu le temps de le lire. */
interface Cue { at: number; run: () => void; done?: boolean; wait?: boolean }
/* Temps de lecture : un texte reste au moins « 1,5 s + 55 ms par lettre » à l'écran, et jusqu'à la fin de sa voix.
   Pendant cette attente, la cinématique se fige (le temps de la cinématique n'avance plus). */
let readUntil = 0;
function readTime(text: string): void { readUntil = performance.now() + (1500 + text.length * 55); }
const holding = (): boolean => speaking() || performance.now() < readUntil;

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const END = 48.5;            // fin du dernier plan (en secondes) : ensuite la caméra rejoint le mineur
const OUTRO = 4.0;         // durée du retour de la caméra derrière le mineur (fin normale)
let phase: "off" | "menu" | "play" | "outro" = "off";
let outT = 0, outDur = OUTRO;      // avancement et durée du retour vers le mineur
let outFrom: Cam | null = null;    // position de la caméra au début de ce retour
let menuT = 0;                     // horloge du lent travelling du menu
let time = 0;
let shake = 0;
let saved: { lb: number | null; ub: number | null; lr: number | null; ur: number | null } | null = null;

/* ---------- calques HTML ---------- */
const root = document.createElement("div");
root.id = "intro";
root.hidden = true;
root.innerHTML = `
  <div class="i-black"></div>
  <div class="i-type"></div>
  <div class="i-letter paper"><h2></h2><div class="from"></div><p></p><div class="i-stamp"></div></div>
  <div class="i-caption"></div>
  <button class="i-skip"></button>`;
document.body.appendChild(root);
const $ = <E extends HTMLElement>(s: string) => root.querySelector(s) as E;
const black = $(".i-black"), typeEl = $(".i-type"), letter = $(".i-letter"), caption = $(".i-caption");
const skipBtn = $<HTMLButtonElement>(".i-skip");
skipBtn.textContent = T.skip;

/** Affiche (ou cache) un calque avec un fondu CSS. */
const show = (el: HTMLElement, on: boolean) => el.classList.toggle("on", on);
/** Remplit puis affiche une lettre (ordre du Parti ou lettre de la famille). */
function openLetter(l: { title: string; from: string; text: string; stamp?: string }): void {
    letter.querySelector("h2")!.textContent = l.title;
    (letter.querySelector(".from") as HTMLElement).textContent = "De : " + l.from;
    letter.querySelector("p")!.textContent = l.text;
    const st = $(".i-stamp");
    st.textContent = l.stamp ?? "";
    st.classList.remove("on");
    letter.classList.toggle("family", !l.stamp);
    // lecture à voix haute : l'ordre du Parti (voix officielle) ou la lettre de Nadia
    speak(l.stamp ? "party" : "nadia", l.text);
    readTime(l.text);
    show(letter, true);
    snd.paper();
}
/** Légende en bas de l'écran. */
function say(text: string): void {
    caption.textContent = text;
    show(caption, true);
    speak("narr", text);
    readTime(text);
}
/** Texte tapé à la machine : une lettre toutes les 70 ms, avec le bruit de frappe. */
function typeLine(text: string): void {
    const line = document.createElement("div");
    typeEl.appendChild(line);
    speak("narr", text);
    let i = 0;
    const id = setInterval(() => {
        if (phase !== "play") { clearInterval(id); return; }
        line.textContent = text.slice(0, ++i);
        if (text[i - 1] !== " ") snd.typeClick();
        if (i >= text.length) clearInterval(id);
    }, 70);
}
/** Éclair orange de l'explosion : on réutilise le calque « flash » du jeu (sans secouer la caméra du jeu). */
function flash(): void {
    const f = document.getElementById("flash");
    if (!f) return;
    f.classList.remove("on");
    void f.offsetWidth;
    f.classList.add("on");
}
/** Coupure entre deux plans : noir instantané puis retour de l'image en fondu. */
function dip(): void {
    black.style.transition = "none";
    black.style.opacity = "1";
    void black.offsetWidth;
    black.style.transition = "opacity .7s";
    black.style.opacity = "0";
}

/* ---------- les plans ---------- */
/** Gisement filmé au plan 3 : le gisement visible le plus proche de l'entrée de la galerie. */
function featuredNode(): Vector3 {
    const open = nodes.filter(n => n.root.isEnabled());
    open.sort((a, b) => Math.hypot(a.pos.x + 10, a.pos.z - 3) - Math.hypot(b.pos.x + 10, b.pos.z - 3));
    return (open[0]?.pos ?? v(-10, 0, 3)).clone();
}
/** Position normale de la caméra derrière le mineur (celle du jeu), pour finir la cinématique en douceur. */
function followCam(): Cam {
    const p = charPos();
    const tgt = v(p.x, p.y + 1.55, p.z);
    const a = -Math.PI / 2, b = 1.2, r = clampedRadius(tgt.x, tgt.y, tgt.z, a, b);
    return { tgt, pos: tgt.add(v(Math.cos(a) * Math.sin(b) * r, Math.cos(b) * r, Math.sin(a) * Math.sin(b) * r)) };
}
/** Éboulis filmé au plan 6 : le premier encore fermé. Plan large face au tas de roches qui bouche le passage,
    pris depuis la galerie principale ; la caméra glisse un peu de côté pendant le plan. */
let plugId = 1;            // éboulis filmé (et effondré pour la démonstration) au plan 6
function plugShot(): { a: Cam; b: Cam } {
    const z = ZONES.find(d => d.plug && !zoneOpen(d.id)) ?? ZONES[1];
    plugId = z.id;
    const pl = z.plug!;
    const dx = pl.stand[0] - pl.x, dz = pl.stand[1] - pl.z, d = Math.hypot(dx, dz) || 1;
    const ux = dx / d, uz = dz / d;                    // direction : de l'éboulis vers la galerie
    // on vise le panneau de dynamitage (1,8 m devant l'éboulis), un peu au-dessus pour voir aussi le tas de roches
    const board = v(pl.x + ux * 1.6, 1.7, pl.z + uz * 1.6);
    const cam = (side: number) => v(pl.x + ux * 6.0 - uz * side, 2.4, pl.z + uz * 6.0 + ux * side);
    return { a: { pos: cam(1.2), tgt: board }, b: { pos: cam(-0.8), tgt: board } };
}
let plugCams = plugShot();
/** Plan 5 : caméra au-dessus du registre (le livre rouge du bureau), à la distance d. */
function bookCam(d: number): Cam {
    const b = bookMesh.getAbsolutePosition();
    return { pos: b.add(v(-0.75 * d, 0.85 * d, 0.95 * d)), tgt: b.add(v(0, 0.05, 0)) };
}
let nodeAt = v(-10, 0, 3);
const SHOTS: Shot[] = [
    // 1. écran noir, 7,5 s : le temps de lire les deux lignes tapées (la caméra attend déjà au début du plan 2)
    { start: 0, dur: 7.5, from: () => ({ pos: v(-27, 3.3, 5.2), tgt: v(-20, 1.4, RAIL_Z) }), to: () => ({ pos: v(-27, 3.3, 5.2), tgt: v(-20, 1.4, RAIL_Z) }) },
    // 2. travelling le long de la galerie, sous les lanternes : l'ordre du Parti
    { start: 7.5, dur: 8, from: () => ({ pos: v(-27, 3.3, 5.2), tgt: v(-20, 1.4, RAIL_Z) }), to: () => ({ pos: v(-15, 3.0, 4.6), tgt: v(-8, 1.4, RAIL_Z) }) },
    // 3. tour d'un gisement : piocher
    { start: 15.5, dur: 7, from: () => ({ pos: nodeAt.add(v(2.6, 1.8, -2.2)), tgt: nodeAt.add(v(0, 0.4, 0)) }), to: () => ({ pos: nodeAt.add(v(-2.4, 1.5, -2.6)), tgt: nodeAt.add(v(0, 0.4, 0)) }) },
    // 4. du wagon jusqu'à la porte : charger et expédier
    { start: 22.5, dur: 7.5, from: () => ({ pos: v(-8.5, 2.0, -1.6), tgt: v(cartX(), 1.0, RAIL_Z) }), to: () => ({ pos: v(0.5, 2.2, -2.2), tgt: v(X_DOOR, 1.4, RAIL_Z) }) },
    // 5. le registre rouge sur le bureau : la caméra s'en approche doucement, en plongée
    { start: 30, dur: 5, from: () => bookCam(1.7), to: () => bookCam(1.15) },
    // 6. l'éboulis marqué d'un panneau : la dynamite du Parti
    { start: 35, dur: 5.5, from: () => plugCams.a, to: () => plugCams.b },
    // 7. le bureau sous l'ampoule : la lettre de la famille
    { start: 40.5, dur: 8, from: () => ({ pos: v(2.2, 2.3, -0.4), tgt: v(0.6, 1.05, -2.7) }), to: () => ({ pos: v(1.2, 1.9, -0.9), tgt: v(0.6, 1.05, -2.7) }) },
];

/** Événements datés : textes, sons, effets. */
const CUES: Cue[] = [
    { at: 0.0, run: () => snd.windStart(0.1) },
    { at: 0.6, run: () => typeLine(T.opening[0]) },
    { at: 2.8, run: () => typeLine(T.opening[1]) },
    { at: 7, run: () => { typeEl.classList.add("out"); } },
    { at: 8.2, run: () => openLetter(T.partyLetter) },
    { at: 11.6, run: () => { $(".i-stamp").classList.add("on"); snd.stamp(); } },
    { at: 15, run: () => show(letter, false), wait: true },
    { at: 16, run: () => say(T.mine) },
    { at: 22, run: () => show(caption, false), wait: true },
    { at: 23, run: () => say(T.convoy) },
    { at: 26.3, run: () => snd.clunk() },
    { at: 26.6, run: () => snd.rumble(3.2) },
    { at: 29.6, run: () => show(caption, false), wait: true },
    { at: 30.4, run: () => say(T.upgrades) },
    { at: 34.6, run: () => show(caption, false), wait: true },
    { at: 35.1, run: () => previewPlugs(true) },
    { at: 35.4, run: () => say(T.dynamite) },
    { at: 36.0, run: () => cineCharge(plugId) },
    { at: 38.4, run: () => { snd.boom(); shake = 1; flash(); cineCollapse(); } },
    { at: 38.7, run: () => snd.rumble(1.8) },
    { at: 40, run: () => show(caption, false), wait: true },
    { at: 40.5, run: () => { previewPlugs(false); cineReset(); } },
    { at: 41, run: () => openLetter(T.familyLetter) },
    { at: 46.6, run: () => show(letter, false), wait: true },
    { at: 47, run: () => say(T.stakes) },
    { at: 47.6, run: () => snd.chord(5) },
];

/* ---------- déroulement ---------- */
export const introActive = (): boolean => phase !== "off";

/** Caméra libre : on enlève les limites d'angle et de distance de la caméra du jeu et on coupe la souris. */
function freeCamera(): void {
    camera.detachControl();
    saved ??= { lb: camera.lowerBetaLimit, ub: camera.upperBetaLimit, lr: camera.lowerRadiusLimit, ur: camera.upperRadiusLimit };
    camera.lowerBetaLimit = 0.01; camera.upperBetaLimit = Math.PI - 0.01;
    camera.lowerRadiusLimit = 0.1; camera.upperRadiusLimit = 200;
}
/** Remet tous les calques de la cinématique à zéro (cachés). */
function clearOverlays(): void {
    for (const el of [letter, caption]) el.classList.remove("on");
    typeEl.innerHTML = ""; typeEl.classList.remove("out");
    skipBtn.hidden = true;
}

/** Ouvre le menu principal (au lancement, et après une fin de partie). */
export function bootMenu(): void {
    phase = "menu";
    menuT = 0;
    root.hidden = false;
    clearOverlays();
    document.body.classList.add("intro");
    // l'image de la mine apparaît doucement derrière le menu
    black.style.transition = "none"; black.style.opacity = "1";
    void black.offsetWidth;
    black.style.transition = "opacity 2s"; black.style.opacity = "0.35";
    freeCamera();
    openMenu(state.introSeen, { onContinue: continueGame, onNew: newGame });
}
/** « Continuer » : la caméra quitte le menu et rejoint le mineur. */
function continueGame(): void {
    snd.startAudio();
    black.style.transition = "opacity 1.5s"; black.style.opacity = "0";
    startOutro(2.6);
}
/** « Nouvelle partie » : on efface la sauvegarde (s'il y en a une) puis on lance la cinématique. */
function newGame(): void {
    snd.startAudio();
    if (state.introSeen) { resetting = true; resetGame(); resetting = false; }
    if (testEnding) { showEnding(testEnding); return; }
    play();
}
/* Outil de test : ouvrir le jeu avec « ?fin=hero » (ou escape, goulag_family…) à la fin de l'adresse.
   « Nouvelle partie » lance alors directement la cinématique de cette fin, pour la régler sans jouer 30 minutes. */
const testEnding = new URLSearchParams(location.search).get("fin") as EndingId | null;
function showEnding(id: EndingId): void {
    phase = "off";
    root.hidden = true;
    clearOverlays();
    // une partie « type » : 30 minutes de jeu ; pour le héros, les huit Plans remplis (l'affiche montre 8 sur 8)
    state.playTime = 1800; state.totalDelivered = 1200; state.introSeen = true;
    if (id.startsWith("hero")) { state.plansOk = 8; state.plan.n = 7; state.plan.goal = 420; state.plan.done = 420; }
    if (id === "goulag_caught") { state.hideoutOpen = true; state.hidFugitive = true; }
    end(id);
}
function play(): void {
    phase = "play";
    time = 0;
    prevShot = -1;
    clearOverlays();
    black.style.transition = "opacity .8s"; black.style.opacity = "1";
    nodeAt = featuredNode();
    plugCams = plugShot();
    for (const c of CUES) c.done = false;
    skipBtn.hidden = false;
}
/** Début du retour de la caméra vers le mineur (fin de cinématique, « Passer » ou « Continuer »). */
function startOutro(dur: number): void {
    phase = "outro";
    outT = 0;
    outDur = dur;
    outFrom = { pos: camera.position.clone(), tgt: camera.target.clone() };
    previewPlugs(false);   // si on a passé la cinématique pendant le plan 6…
    cineReset();           // … l'éboulis est remis en place
    cineSit(false);        // le mineur quitte le wagon (ou le gisement du plan 3) et reprend sa place
    skipBtn.hidden = true;
    show(letter, false);
    typeEl.classList.add("out");
    // l'interface de jeu réapparaît en fondu pendant le mouvement
    document.body.classList.remove("intro");
}
/** « Passer » : on coupe les sons et on rejoint le mineur plus vite. */
function skip(): void {
    if (phase !== "play") return;
    snd.fadeAll(0.6);
    stopVoice();
    show(caption, false);
    black.style.transition = "opacity .6s"; black.style.opacity = "0";
    startOutro(1.8);
}
/** Fin : la caméra est derrière le mineur, on rend la main au joueur et le tutoriel commence. */
function finish(): void {
    phase = "off";
    root.hidden = true;
    clearOverlays();
    const c = followCam();
    camera.target.copyFrom(c.tgt);
    camera.setPosition(c.pos);
    if (saved) {
        camera.lowerBetaLimit = saved.lb; camera.upperBetaLimit = saved.ub;
        camera.lowerRadiusLimit = saved.lr; camera.upperRadiusLimit = saved.ur;
    }
    camera.attachControl(canvas, true);
    state.introSeen = true;
    startTutorial();
}

/** Interpolation douce (accélère puis ralentit). */
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** Appelé à chaque image tant que le menu ou la cinématique est actif (à la place de la caméra du jeu). */
export function updateIntro(dt: number): void {
    if (phase === "menu") {
        // lent va-et-vient le long de la galerie, sous les lanternes, derrière le menu
        menuT += dt;
        const x = -20 + 6 * Math.sin(menuT * 0.05);
        camera.target.copyFrom(v(x + 7, 1.4, RAIL_Z));
        camera.setPosition(v(x, 3.2, 4.8));
        return;
    }
    if (phase === "outro") {
        outT += dt;
        const k = ease(Math.min(1, outT / outDur));
        const b = followCam();
        camera.target.copyFrom(Vector3.Lerp(outFrom!.tgt, b.tgt, k));
        camera.setPosition(Vector3.Lerp(outFrom!.pos, b.pos, k));
        if (outT > 3.2) show(caption, false);   // la dernière phrase reste le temps d'être lue pendant le mouvement
        if (outT >= outDur) finish();
        return;
    }
    if (phase !== "play") return;
    // la cinématique attend la fin d'une lecture avant d'effacer un texte (voir Cue.wait) ou de finir
    const next = CUES.find(c => !c.done);
    const blocked = holding() && ((next?.wait && time + dt >= next.at) || time + dt >= END);
    if (!blocked) time += dt;
    for (const c of CUES) if (!c.done && time >= c.at) { c.done = true; c.run(); }
    // changement de plan : petite coupure au noir (sauf pour le tout premier plan, qui sort du noir lentement)
    const i = SHOTS.findIndex(s => time >= s.start && time < s.start + s.dur);
    const shot = SHOTS[i === -1 ? SHOTS.length - 1 : i];
    if (i !== prevShot) {
        if (i === 1) { black.style.transition = "opacity 1.4s"; black.style.opacity = "0"; }
        else if (i > 1) dip();
        prevShot = i;
    }
    const k = ease(Math.min(1, Math.max(0, (time - shot.start) / shot.dur)));
    const a = shot.from(), b = shot.to();
    const tgt = Vector3.Lerp(a.tgt, b.tgt, k), pos = Vector3.Lerp(a.pos, b.pos, k);
    // secousse de l'explosion
    if (shake > 0.01) {
        tgt.addInPlace(v((Math.random() - 0.5) * 0.25 * shake, (Math.random() - 0.5) * 0.25 * shake, 0));
        shake *= Math.max(0, 1 - dt * 2.5);
    }
    camera.target.copyFrom(tgt);
    camera.setPosition(pos);
    // le mineur est assis dans le wagon passager ; au plan 3, il pioche le gisement filmé (son et éclats à chaque impact)
    if (i === 2) {
        const hit = cineMine(dt, { x: nodeAt.x - 1.45, z: nodeAt.z, lookX: nodeAt.x, lookZ: nodeAt.z });
        if (hit) { snd.pickHit(); miningBurst(v(nodeAt.x - 0.4, 0.7, nodeAt.z)); }
    } else cineSit(true);
    // fin du dernier plan : la caméra glisse sans coupure du bureau jusque derrière le mineur
    if (time >= END) startOutro(OUTRO);
}
let prevShot = -1;
let resetting = false;      // vrai pendant la remise à zéro lancée depuis le menu

/* ---------- commandes de la cinématique ---------- */
skipBtn.addEventListener("click", skip);
// écouteur posé avant ceux du jeu : il « avale » les touches pendant le menu et la cinématique (Espace ne tire pas le levier)
window.addEventListener("keydown", (e) => {
    if (phase === "off") return;
    e.stopImmediatePropagation();
    if (e.code === "Space" || e.code === "Escape") e.preventDefault();
    if (phase === "play" && e.code === "Escape") skip();
});

// fin de partie → « Recommencer » : retour au menu (sauf si c'est le menu lui-même qui a remis la partie à zéro)
bus.on("RESET", () => { if (!resetting) { closeMenu(); bootMenu(); } });
