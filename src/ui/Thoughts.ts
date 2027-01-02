import { bus } from "../core/EventBus.ts";
import { state } from "../core/GameState.ts";
import { THOUGHTS } from "../data/Thoughts.ts";
import { currentLetter } from "../gameplay/NarrativeEngine.ts";
import { speak, speaking } from "./Voice.ts";

/* Pensées du contremaître : de temps en temps, Volkov se parle à lui-même (voix + sous-titre en italique
   en bas de l'écran). Elles sont déclenchées par ce qui se passe (premier minerai, sac plein, lettre,
   inspection, Plan…) et, quand il ne se passe rien, au hasard toutes les 2 à 3 minutes.
   Jamais deux de suite trop rapprochées, et jamais par-dessus une autre voix (lettre, tutoriel). */

const el = document.createElement("div");
el.id = "thought";
document.body.appendChild(el);

let cool = 0;              // temps avant qu'une nouvelle pensée soit permise
let idleT = 140;           // temps avant une pensée « au calme »
let hideT = 0;             // temps d'affichage restant du sous-titre
let started = false, firstOre = false;

/** Pense une phrase de la catégorie « kind » (voir data/Thoughts.ts). force : même si une autre vient d'être dite. */
export function think(kind: string, force = false): void {
    if (state.ending || (!force && cool > 0) || speaking()) return;
    const list = THOUGHTS[kind];
    if (!list?.length) return;
    const text = list[Math.floor(Math.random() * list.length)];
    el.textContent = text;
    el.classList.add("on");
    hideT = 2 + text.length * 0.06;
    cool = 25;
    idleT = 120 + Math.random() * 60;
    speak("volkov", text);
}

/** Appelé à chaque image pendant la partie. */
export function updateThoughts(dt: number): void {
    cool -= dt;
    if (hideT > 0) { hideT -= dt; if (hideT <= 0) el.classList.remove("on"); }
    if (!started && state.playTime > 4 && state.tutoStep >= 99) { started = true; think("start", true); }
    if (!firstOre && state.pack >= 1) { firstOre = true; think("firstOre"); }
    idleT -= dt;
    if (idleT <= 0) think("idle");
}

// livraison : si du minerai a disparu en route, Volkov comprend qu'on le sabote
bus.on("DELIVERED", (p) => {
    if ((p as { lost: number }).lost > 0) setTimeout(() => think("skim", true), 1200);
    else if (Math.random() < 0.35) think("delivered");
});
bus.on("LETTER_CHANGED", () => {
    const l = currentLetter();
    if (l) setTimeout(() => think(l.kind === "secret" ? "secretLetter" : l.kind === "family" ? "familyLetter" : "start"), 600);
});
bus.on("DYNAMITE_SENT", () => think("dynamite"));
bus.on("ZONE_OPENED", () => setTimeout(() => think("zone", true), 2500));
bus.on("INSPECTION_WARN", () => think("inspection", true));
bus.on("PLAN_RESULT", (ok) => think(ok ? "planOk" : "planFailed", true));
// wagon déraillé : il le dit toujours ; si une autre voix parle déjà, il attend qu'elle ait fini (10 s au plus)
bus.on("WAGON_DERAILED", () => {
    let tries = 20;
    const say = () => { if (state.wagonDerailed <= 0) return; if (speaking() && tries-- > 0) setTimeout(say, 500); else think("derail", true); };
    setTimeout(say, 1100);
});
bus.on("PACK_FULL", () => think("packFull"));
bus.on("RESET", () => { started = false; firstOre = false; cool = 0; el.classList.remove("on"); });
// une fin commence : on efface la pensée en cours (elle restait affichée par-dessus la cinématique)
bus.on("ENDING", () => { el.classList.remove("on"); hideT = 0; });
