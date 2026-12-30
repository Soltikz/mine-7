import { bus } from "../core/EventBus.ts";
import { state } from "../core/GameState.ts";
import { CHALLENGE_TEXTS } from "../data/ExtraTexts.ts";
import { notice } from "../ui/Notice.ts";
import { inspectionPhase } from "./Inspection.ts";

/* Défis du contremaître : de petits objectifs facultatifs, proposés de temps en temps (toutes les 3 à 4 minutes).
   Réussi à temps : une prime en roubles (parfois une caisse de dynamite). Raté : rien de grave, juste pas de prime.
   Un encadré en haut à gauche de l'écran montre l'objectif, l'avancement et le temps restant. */

type Kind = keyof typeof CHALLENGE_TEXTS;
interface Challenge { kind: Kind; goal: number; done: number; left: number; dur: number; text: string; reward: number; dyn: boolean }
let cur: Challenge | null = null;
let nextT = 200;              // premier défi après un peu plus de 3 minutes

// encadré du défi
const box = document.createElement("div");
box.id = "challenge";
box.innerHTML = `<div class="lbl">Défi du contremaître</div><b></b><div class="bar"><i></i></div><span></span>`;
document.body.appendChild(box);
const txt = box.querySelector("b")!, bar = box.querySelector("i")!, info = box.querySelector("span")!;

/** Temps lisible : « 1 min 30 » ou « 45 s ». */
const dur = (s: number): string => (s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? " " + (s % 60) : ""}` : `${s} s`);

/** Choisit et lance un défi adapté au moment (pas de « remplir le sac » si le sac est déjà presque plein…). */
function start(): void {
    const kinds: Kind[] = ["deliver", "hits", "convoys"];
    if (state.pack < state.packCap / 2) kinds.push("fill");
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    let goal = 1, s = 60;
    if (kind === "deliver") { goal = Math.max(10, Math.round(state.cartCapacity * 1.5 / 5) * 5); s = 150; }
    if (kind === "hits") { goal = 25; s = 50; }
    if (kind === "fill") { goal = state.packCap; s = 60; }
    if (kind === "convoys") { goal = 2; s = 150; }
    const text = CHALLENGE_TEXTS[kind].replace("{n}", String(goal)).replace("{s}", dur(s));
    // prime : plus grosse au fil des Plans ; une fois sur quatre, une caisse de dynamite en plus
    cur = { kind, goal, done: kind === "fill" ? state.pack : 0, left: s, dur: s, text, reward: 20 + 10 * state.plan.n, dyn: Math.random() < 0.25 };
    notice("Défi du contremaître", `${text}. Prime : ${cur.reward} ₽${cur.dyn ? " et une caisse de dynamite" : ""}.`, "info", 5);
    box.classList.add("on");
    show();
}

function show(): void {
    if (!cur) return;
    txt.textContent = cur.text;
    bar.style.width = `${Math.min(100, (cur.done / cur.goal) * 100)}%`;
    info.textContent = `${Math.floor(cur.done)} / ${cur.goal} · ${Math.ceil(cur.left)} s`;
}

function finish(ok: boolean): void {
    if (!cur) return;
    if (ok) {
        state.roubles += cur.reward;
        if (cur.dyn) { state.dynamite++; bus.emit("DYNAMITE_SENT", 1); }
        notice("Défi réussi !", `Prime : +${cur.reward} ₽${cur.dyn ? " et une caisse de dynamite" : ""}.`, "info", 4);
    } else notice("Défi manqué", "Pas de prime cette fois. Le contremaître en proposera un autre.", "info", 3.5);
    cur = null;
    box.classList.remove("on");
    nextT = 180 + Math.random() * 60;
}

/** Appelé à chaque image pendant la partie (pas pendant les pauses, le registre ou les lettres). */
export function updateChallenges(dt: number): void {
    if (state.ending || state.tutoStep < 99 || inspectionPhase() === "visit") return;   // (en pause pendant l'inspection)
    if (!cur) {
        nextT -= dt;
        if (nextT <= 0) start();
        return;
    }
    if (cur.kind === "fill") cur.done = state.pack;
    cur.left -= dt;
    show();
    if (cur.done >= cur.goal) finish(true);
    else if (cur.left <= 0) finish(false);
}

// avancement des défis, d'après ce qui se passe dans la mine
bus.on("DELIVERED", (p) => {
    if (!cur) return;
    if (cur.kind === "deliver") cur.done += (p as { ore: number }).ore;
    if (cur.kind === "convoys") cur.done += 1;
});
bus.on("MINED", () => { if (cur?.kind === "hits") cur.done += 1; });
bus.on("RESET", () => { cur = null; nextT = 200; box.classList.remove("on"); });
