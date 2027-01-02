import { bus } from "../core/EventBus.ts";

/* Annonces (carte en bas à droite de l'écran), pour ce que le joueur ne doit pas rater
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
// pour ne pas inonder l'écran : un même message ne revient pas avant 20 s (ex. sac plein),
// et on n'attend jamais plus de 2 messages (les plus anciens en trop sont oubliés, sauf le courrier)
const shownAt = new Map<string, number>();
const SAME_GAP = 20000, MAX_QUEUE = 2;

/** Affiche un grand message. kind : "info" (or), "warn" (rouge), "mail" (papier), "tip" (petit rappel dans le coin). dur : secondes à l'écran.
    Pour ne pas gêner le joueur, un simple « info » devient un petit message dans le coin (toast),
    sauf si big = true (premier Plan, nouvelle galerie, achat présenté, où poser la dynamite…). */
export function notice(t: string, s = "", kind = "info", dur = 3.6, big = false): void {
    const now = performance.now();
    // « tip » : simple rappel (sac plein, sac vide, convoi absent…) → petit message dans le coin, au plus une fois toutes les 20 s.
    // Avant, ces rappels s'affichaient en grand au milieu de l'écran et revenaient sans cesse.
    if (kind === "tip") {
        if (now - (shownAt.get(t) ?? -1e9) < SAME_GAP) return;
        shownAt.set(t, now);
        bus.emit("TOAST", t);
        return;
    }
    if (kind === "info" && !big) { bus.emit("TOAST", s && s.length < 90 ? `${t} : ${s}` : t); return; }
    if (now - (shownAt.get(t) ?? -1e9) < SAME_GAP) return;
    if (queue.some(q => q.t === t)) return;
    shownAt.set(t, now);
    queue.push({ t, s, kind, dur });
    while (queue.length > MAX_QUEUE) {
        const i = queue.findIndex(q => q.kind !== "mail");
        queue.splice(i >= 0 ? i : 0, 1);
    }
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

bus.on("NOTICE", p => { const n = p as { t: string; s?: string; kind?: string; big?: boolean }; notice(n.t, n.s, n.kind, 3.6, n.big); });
// nouvelle partie : on vide la file d'attente
bus.on("RESET", () => { queue.length = 0; });
