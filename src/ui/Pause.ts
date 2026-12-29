import { INTRO_TEXTS as T } from "./IntroTexts.ts";
import { bus } from "../core/EventBus.ts";

/* Menu de pause (touche Échap ou P pendant la partie).
   Le jeu s'arrête complètement (main.ts ne fait plus avancer la simulation) tant que le menu est ouvert.
   Il rappelle les commandes et explique les mots du jeu (lexique), pour qu'on ne soit jamais perdu. */

const el = document.createElement("div");
el.id = "pause";
el.hidden = true;
el.innerHTML = `
  <div class="p-col">
    <h1>Pause</h1>
    <button class="m-btn main p-resume">Reprendre</button>
    <div class="p-tabs"><button data-tab="lex" class="on">Lexique</button><button data-tab="keys">Commandes</button></div>
    <div class="p-panel p-lex"></div>
    <div class="p-panel p-keys" hidden></div>
  </div>`;
document.body.appendChild(el);
const lex = el.querySelector(".p-lex") as HTMLElement, keys = el.querySelector(".p-keys") as HTMLElement;
// lexique : un mot du jeu, puis ce qu'il veut dire
lex.innerHTML = T.lexicon.map(([w, d]) => `<div><b>${w}</b><span>${d}</span></div>`).join("");
keys.innerHTML = T.controlList.map(([k, what]) => `<div><kbd>${k}</kbd><span>${what}</span></div>`).join("");
// onglets « Lexique » / « Commandes »
el.querySelectorAll<HTMLButtonElement>(".p-tabs button").forEach(b => b.addEventListener("click", () => {
    el.querySelectorAll(".p-tabs button").forEach(x => x.classList.toggle("on", x === b));
    lex.hidden = b.dataset.tab !== "lex";
    keys.hidden = b.dataset.tab !== "keys";
}));

let on = false;
/** Le jeu est en pause. */
export const paused = (): boolean => on;
/** Met le jeu en pause ou le relance. */
export function setPause(v: boolean): void {
    on = v;
    el.hidden = !v;
}
el.querySelector(".p-resume")!.addEventListener("click", () => setPause(false));
bus.on("RESET", () => setPause(false));
