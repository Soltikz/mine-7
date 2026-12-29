import { bus } from "../core/EventBus.ts";

/* Grands messages au centre de l'écran, pour ce que le joueur ne doit pas rater
   (lettre reçue, dynamite livrée, sac plein, inspection…). Les petits messages de droite (toasts)
   restent pour le reste. Un seul grand message à la fois : les suivants attendent leur tour.
   Chaque message a un titre en gros et, en dessous, une phrase d'explication. */

const el = document.createElement("div");
el.id = "notice";
el.hidden = true;
el.innerHTML = `<b></b><span></span>`;
document.body.appendChild(el);
const title = el.querySelector("b") as HTMLElement, sub = el.querySelector("span") as HTMLElement;

interface Item { t: string; s: string; kind: string; dur: number }
const queue: Item[] = [];
let busy = false;
let lastT = "", lastAt = 0;           // pour ne pas répéter le même message en boucle (ex. sac plein)

/** Affiche un grand message. kind : "info" (or), "warn" (rouge), "mail" (papier). dur : secondes à l'écran. */
export function notice(t: string, s = "", kind = "info", dur = 3.6): void {
    const now = performance.now();
    if (t === lastT && now - lastAt < 4000) return;
    lastT = t; lastAt = now;
    queue.push({ t, s, kind, dur });
    if (!busy) showNext();
}

function showNext(): void {
    const it = queue.shift();
    if (!it) { busy = false; return; }
    busy = true;
    title.textContent = it.t;
    sub.textContent = it.s;
    sub.hidden = !it.s;
    el.className = it.kind;
    el.hidden = false;
    void el.offsetWidth;              // relance l'animation d'entrée
    el.classList.add("in");
    setTimeout(() => {
        el.classList.remove("in");
        setTimeout(() => { el.hidden = true; showNext(); }, 400);
    }, it.dur * 1000);
}

bus.on("NOTICE", p => { const n = p as { t: string; s?: string; kind?: string }; notice(n.t, n.s, n.kind); });
// nouvelle partie : on vide la file d'attente
bus.on("RESET", () => { queue.length = 0; });
