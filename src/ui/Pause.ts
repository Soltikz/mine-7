import { INTRO_TEXTS as T } from "./IntroTexts.ts";
import { bus } from "../core/EventBus.ts";
import { saveNow, state } from "../core/GameState.ts";
import { PLAN_COUNT } from "../gameplay/Plan.ts";
import { HIDDEN_ORDER, KEEPSAKES } from "../data/ExtraTexts.ts";
import { setVoiceVolume } from "./Voice.ts";
import { setSoundVolume } from "./IntroSound.ts";

/* Menu de pause (touche Échap ou P pendant la partie).
   Le jeu s'arrête complètement (main.ts ne fait plus avancer la simulation) tant que le menu est ouvert.
   C'est une fiche du Kombinat, sur papier crème comme le registre : un bandeau rouge en haut,
   à gauche les rubriques, à droite leur contenu :
   - Situation : où en est la partie (Plan, roubles, convoi, souvenirs trouvés…) ;
   - Commandes : les touches du jeu ;
   - Lexique : les mots du jeu ;
   - Réglages : le volume des voix et des sons (gardé d'une partie à l'autre) ;
   - tout en bas, « Sauvegarder et quitter » ramène à l'écran titre. */

const el = document.createElement("div");
el.id = "pause";
el.hidden = true;
el.innerHTML = `
  <div class="p-sheet">
    <header class="p-head">
      <span class="p-star">★</span>
      <div><h1>Pause</h1><small>Kombinat n°7 · Oural, 1957</small></div>
      <span class="p-hint">Échap pour reprendre</span>
    </header>
    <div class="p-body">
      <nav class="p-nav">
        <button class="p-resume">▶ Reprendre</button>
        <button data-tab="state" class="on">Situation</button>
        <button data-tab="keys">Commandes</button>
        <button data-tab="lex">Lexique</button>
        <button data-tab="opts">Réglages</button>
        <button class="p-quit">Sauvegarder et quitter</button>
      </nav>
      <section class="p-panel" data-panel="state"></section>
      <section class="p-panel" data-panel="keys" hidden></section>
      <section class="p-panel" data-panel="lex" hidden></section>
      <section class="p-panel" data-panel="opts" hidden></section>
    </div>
  </div>`;
document.body.appendChild(el);
const panel = (name: string) => el.querySelector(`[data-panel="${name}"]`) as HTMLElement;

/** Une ligne « libellé : valeur » (textContent : jamais de HTML interprété). */
function row(label: string, value: string, cls = ""): HTMLElement {
    const d = document.createElement("div");
    d.className = "p-row " + cls;
    const a = document.createElement("span"), b = document.createElement("b");
    a.textContent = label; b.textContent = value;
    d.append(a, b);
    return d;
}
const mmss = (s: number): string => `${Math.floor(s / 60)} min ${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Remplit la rubrique « Situation » avec l'état actuel de la partie (refait à chaque ouverture du menu). */
function fillState(): void {
    const p = panel("state");
    p.innerHTML = "";
    const h = document.createElement("h2"); h.textContent = "Situation de la mine";
    p.appendChild(h);
    const pl = state.plan;
    p.append(
        row("Plan du Parti", pl.dur ? `n°${pl.n + 1} sur ${PLAN_COUNT} · ${pl.done} / ${pl.goal} livrés` : "pas encore commencé"),
        row("Temps restant du Plan", pl.dur ? mmss(Math.max(0, pl.left)) : "—", pl.dur && pl.left < 60 ? "bad" : ""),
        row("Plans ratés", `${state.plansFailed} / 3`, state.plansFailed >= 2 ? "bad" : ""),
        row("Roubles", `${Math.floor(state.roubles)} ₽`),
        row("Convoi", `${Math.floor(state.currentOre)} / ${state.cartCapacity} minerais`),
        row("Sac à dos", `${Math.floor(state.pack)} / ${state.packCap}`),
        row("Dynamite en stock", String(state.dynamite)),
        row("Galeries ouvertes", `${1 + state.zones.length} / 5`),
        row("Souvenirs trouvés", `${state.keepsakes.filter(k => HIDDEN_ORDER.includes(k)).length} / ${HIDDEN_ORDER.length} · cadeaux reçus : ${state.keepsakes.filter(k => !KEEPSAKES[k]?.memory).length}`),
        row("Temps de jeu", mmss(state.playTime)),
    );
}
// commandes et lexique : un mot (ou une touche), puis ce qu'il veut dire
panel("keys").innerHTML = `<h2>Commandes</h2>` + T.controlList.map(([k, what]) => `<div class="p-row"><kbd>${k}</kbd><span>${what}</span></div>`).join("");
panel("lex").innerHTML = `<h2>Lexique</h2>` + T.lexicon.map(([w, d]) => `<div class="p-row"><b>${w}</b><span>${d}</span></div>`).join("");

/* ---------- réglages : volume des voix et des sons, gardés dans le navigateur ---------- */
const SETTINGS_KEY = "mine7.settings";
const settings = (() => { try { return { voice: 1, sound: 1, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") }; } catch { return { voice: 1, sound: 1 }; } })();
setVoiceVolume(settings.voice); setSoundVolume(settings.sound);
{
    const p = panel("opts");
    p.innerHTML = `<h2>Réglages</h2>`;
    for (const [key, label] of [["voice", "Volume des voix"], ["sound", "Volume des sons"]] as const) {
        const line = document.createElement("label");
        line.className = "p-slider";
        const name = document.createElement("span"); name.textContent = label;
        const input = document.createElement("input");
        input.type = "range"; input.min = "0"; input.max = "100"; input.value = String(Math.round(settings[key] * 100));
        const val = document.createElement("b"); val.textContent = input.value + " %";
        input.addEventListener("input", () => {
            settings[key] = Number(input.value) / 100;
            val.textContent = input.value + " %";
            if (key === "voice") setVoiceVolume(settings.voice); else setSoundVolume(settings.sound);
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        });
        line.append(name, input, val);
        p.appendChild(line);
    }
}

// rubriques : un clic affiche la rubrique choisie
el.querySelectorAll<HTMLButtonElement>(".p-nav button[data-tab]").forEach(b => b.addEventListener("click", () => {
    el.querySelectorAll(".p-nav button[data-tab]").forEach(x => x.classList.toggle("on", x === b));
    el.querySelectorAll<HTMLElement>(".p-panel").forEach(s => s.hidden = s.dataset.panel !== b.dataset.tab);
}));

let on = false;
/** Le jeu est en pause. */
export const paused = (): boolean => on;
/** Met le jeu en pause ou le relance. */
export function setPause(v: boolean): void {
    on = v;
    el.hidden = !v;
    if (v) fillState();
}
el.querySelector(".p-resume")!.addEventListener("click", () => setPause(false));
// quitter : on sauvegarde la partie puis on recharge la page, ce qui ramène à l'écran titre
// (le bouton « Continuer » y reprend la partie là où on l'a laissée)
el.querySelector(".p-quit")!.addEventListener("click", () => { saveNow(); location.reload(); });
bus.on("RESET", () => setPause(false));
