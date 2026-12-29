import { bus } from "../core/EventBus.ts";
import { state, type Effects } from "../core/GameState.ts";
import { currentLetter, resolveLetter } from "../gameplay/NarrativeEngine.ts";
import { paper } from "./IntroSound.ts";
import { speak, stopVoice } from "./Voice.ts";
import { letterVoice } from "../data/VoiceLines.ts";

const modal = document.getElementById("modal")!;
let mode: "none" | "letter" | "book" | "doc" = "none";
export const modalMode = () => mode;

export function closeModal(): void { if (mode === "letter") stopVoice(); modal.hidden = true; modal.innerHTML = ""; mode = "none"; }

/** Ouvre une feuille quelconque (rapport de fin de Plan, souvenir…) dans la fenêtre des lettres :
    le jeu est en pause tant qu'elle est ouverte. build remplit la feuille ; cls : classe CSS en plus. */
export function openDocument(build: (paperEl: HTMLElement) => void, cls = ""): void {
    mode = "doc";
    modal.hidden = false;
    modal.innerHTML = "";
    const p = document.createElement("div");
    p.className = "paper " + cls;
    build(p);
    modal.appendChild(p);
}

function fx(e: Effects): string {
    const p: string[] = [];
    if (e.roubles) p.push(`${e.roubles > 0 ? "+" : ""}${e.roubles} ₽`);
    if (e.health) p.push(`santé ${e.health > 0 ? "+" : ""}${e.health}`);
    if (e.morale) p.push(`moral ${e.morale > 0 ? "+" : ""}${e.morale}`);
    if (e.suspicion) p.push(`suspicion ${e.suspicion > 0 ? "+" : ""}${e.suspicion}`);
    return p.join(" · ");
}

export function openLetter(): void {
    const l = currentLetter();
    if (!l) return;
    mode = "letter";
    modal.hidden = false;
    paper();                       // bruit de la lettre qu'on déplie
    // une lettre du réseau d'opposition : papier quadrillé froissé, écrit à la hâte (style « secret »)
    modal.innerHTML = `<div class="paper${l.kind === "secret" ? " secret" : ""}"><h2></h2><div class="from"></div><p></p><div class="opts"></div></div>`;
    modal.querySelector("h2")!.textContent = l.title;
    modal.querySelector(".from")!.textContent = "De : " + l.from;
    modal.querySelector("p")!.textContent = l.text;
    speak(letterVoice(l.from, l.kind), l.text);      // la lettre est lue à voix haute par celui ou celle qui l'a écrite
    const opts = modal.querySelector(".opts")!;
    l.options.forEach((o, i) => {
        const b = document.createElement("button");
        b.textContent = o.label;
        const e = fx(o.effects);
        if (e) { const s = document.createElement("span"); s.className = "eff"; s.textContent = e; b.appendChild(s); }
        // cadeau de la famille : on précise qu'il sera rangé dans le registre
        if (o.keep) { const s = document.createElement("span"); s.className = "eff"; s.textContent = "gardé dans le registre, chapitre Souvenirs"; b.appendChild(s); }
        // choix impossible : on l'indique, avec la raison (pas assez de roubles)
        if (o.effects.roubles && state.roubles + o.effects.roubles < 0) {
            b.disabled = true;
            const w = document.createElement("span"); w.className = "why";
            w.textContent = `Pas assez de roubles (il vous en manque ${Math.ceil(-(state.roubles + o.effects.roubles))})`;
            b.appendChild(w);
        }
        if (o.can && !o.can()) b.disabled = true;
        b.onclick = () => { resolveLetter(i); closeModal(); };
        opts.appendChild(b);
    });
    // on n'est jamais obligé de répondre tout de suite : la lettre reste dans le courrier (touche E)
    const later = document.createElement("button");
    later.className = "later";
    later.textContent = "Répondre plus tard (Échap)";
    later.onclick = closeModal;
    opts.appendChild(later);
}
bus.on("RESET", closeModal);
