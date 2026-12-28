import { bus } from "../core/EventBus.ts";
import { state, type Effects } from "../core/GameState.ts";
import { currentLetter, resolveLetter } from "../gameplay/NarrativeEngine.ts";
import { paper } from "./IntroSound.ts";

const modal = document.getElementById("modal")!;
let mode: "none" | "letter" | "book" = "none";
export const modalMode = () => mode;

export function closeModal(): void { modal.hidden = true; modal.innerHTML = ""; mode = "none"; }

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
    const opts = modal.querySelector(".opts")!;
    l.options.forEach((o, i) => {
        const b = document.createElement("button");
        b.textContent = o.label;
        const e = fx(o.effects);
        if (e) { const s = document.createElement("span"); s.className = "eff"; s.textContent = e; b.appendChild(s); }
        if (o.effects.roubles && state.roubles + o.effects.roubles < 0) b.disabled = true;
        if (o.can && !o.can()) b.disabled = true;
        b.onclick = () => { resolveLetter(i); closeModal(); };
        opts.appendChild(b);
    });
}
bus.on("RESET", closeModal);
