import { state } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";
import { charPos } from "../scene/Character.ts";
import { bookOpen } from "./UpgradeModal.ts";
import { INTRO_TEXTS as T } from "./IntroTexts.ts";
import * as snd from "./IntroSound.ts";
import { speak } from "./Voice.ts";

/* Tutoriel : à la fin de la cinématique, le Parti donne ses instructions une par une (carte en haut à droite).
   Chaque étape se valide toute seule quand le joueur a fait le geste demandé (marcher, piocher, vider le sac,
   tirer le levier, attendre la livraison, ouvrir le registre). L'étape est enregistrée dans la sauvegarde
   (state.tutoStep) : si on quitte en plein milieu, le tutoriel reprend au même endroit. */

const STEPS = T.tuto.steps.length;
export const TUTO_DONE = 99;          // valeur de state.tutoStep une fois le tutoriel fini (ou passé)

const card = document.createElement("div");
card.id = "tuto";
card.hidden = true;
card.innerHTML = `<div class="t-head"><span></span><b></b></div><p></p><button></button>`;
document.body.appendChild(card);
const head = card.querySelector(".t-head span") as HTMLElement, count = card.querySelector(".t-head b") as HTMLElement;
const text = card.querySelector("p") as HTMLElement, skipBtn = card.querySelector("button") as HTMLButtonElement;
head.textContent = T.tuto.header;
skipBtn.textContent = T.tuto.skip;

let active = false;
let startX = 0, startZ = 0;           // position du mineur au début de l'étape « marcher »
let dispatched = false, delivered = false;
let doneTimer = 0;                    // temps d'affichage du message de fin
let readT = 0;                        // temps passé sur une étape « à lire »

/** Affiche l'étape en cours (avec un petit bruit de papier et une animation d'entrée). */
function render(): void {
    const i = state.tutoStep;
    count.textContent = `${i + 1} / ${STEPS}`;
    text.textContent = T.tuto.steps[i];
    speak("party", T.tuto.steps[i]);                 // l'instruction est aussi lue par la voix du Parti
    card.classList.remove("in");
    void card.offsetWidth;            // relance l'animation CSS
    card.classList.add("in");
    snd.paper();
    if (i === 0) { const p = charPos(); startX = p.x; startZ = p.z; }
    dispatched = delivered = false;
    readT = 0;
}
/** Passe à l'étape suivante, ou au message de fin après la dernière. */
function next(): void {
    state.tutoStep++;
    if (state.tutoStep >= STEPS) finishTuto(true);
    else render();
}
/** Fin du tutoriel. withMessage : on affiche quelques secondes le message de félicitation. */
function finishTuto(withMessage: boolean): void {
    state.tutoStep = TUTO_DONE;
    if (!withMessage) { active = false; card.hidden = true; return; }
    count.textContent = "";
    text.textContent = T.tuto.done;
    speak("party", T.tuto.done);
    skipBtn.hidden = true;
    card.classList.add("final");
    snd.stamp();
    doneTimer = 5;
}

/** Lance (ou reprend) le tutoriel, s'il n'est pas déjà fini. Appelé à la fin de la cinématique. */
export function startTutorial(): void {
    if (state.tutoStep >= TUTO_DONE) return;
    active = true;
    card.hidden = false;
    skipBtn.hidden = false;
    card.classList.remove("final");
    render();
}

/** Appelé à chaque image pendant le jeu : vérifie si l'étape en cours est réussie. */
export function updateTutorial(dt: number): void {
    if (!active) return;
    if (doneTimer > 0) {
        if (bookOpen()) return;       // le message de fin attend que le registre soit refermé pour être lu
        doneTimer -= dt;
        if (doneTimer <= 0) { card.classList.add("out"); setTimeout(() => { active = false; card.hidden = true; card.classList.remove("out"); }, 600); }
        return;
    }
    const i = state.tutoStep;
    // si le joueur a perdu ce qu'il fallait pour l'étape (sac vidé ailleurs, partie rechargée...), on revient en arrière
    if (i === 2 && state.pack < 1 && state.currentOre < 1) { state.tutoStep = 1; render(); return; }
    if (i === 3 && state.currentOre < 1 && !state.cartBusy) { state.tutoStep = state.pack > 0 ? 2 : 1; render(); return; }
    let ok = false;
    if (i === 0) { const p = charPos(); ok = Math.hypot(p.x - startX, p.z - startZ) > 2.5; }
    else if (i === 1) ok = state.pack >= 1;
    else if (i === 2) ok = state.currentOre >= 1 && !state.cartBusy;
    else if (i === 3) ok = dispatched || state.cartBusy;
    else if (i === 4) ok = delivered || !state.cartBusy;
    else if (i === 5) ok = bookOpen();
    else if (i === 6) { readT += dt; ok = readT > 9 && !bookOpen(); }      // étape à lire : elle passe toute seule
    if (ok) next();
}

bus.on("TRIGGER_DISPATCH", () => { dispatched = true; });
bus.on("DELIVERED", () => { delivered = true; });
skipBtn.addEventListener("click", () => finishTuto(false));
// nouvelle partie : le tutoriel sera relancé à la fin de la cinématique
bus.on("RESET", () => { active = false; card.hidden = true; doneTimer = 0; });
