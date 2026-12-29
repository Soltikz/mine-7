import { bus } from "../core/EventBus.ts";
import { PLAN_COUNT, type PlanReport } from "../gameplay/Plan.ts";
import { REPORT_WORDS } from "../data/ExtraTexts.ts";
import { closeModal, openDocument } from "./LetterModal.ts";
import { stamp } from "./IntroSound.ts";

/* Rapport de fin de Plan : un document du Parti, tamponné « RÉALISÉ » ou « NON RÉALISÉ »,
   avec le quota, le minerai livré, le temps, la prime, l'avis du Parti et le Plan suivant.
   Le jeu est en pause tant qu'il est ouvert (comme une lettre). */

/** Temps lisible : « 3 min 05 ». */
const mmss = (s: number): string => `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, "0")}`;

/** Petite ligne « libellé ……… valeur » du tableau du rapport. */
function line(label: string, value: string, cls = ""): HTMLElement {
    const r = document.createElement("div");
    r.className = "r-line " + cls;
    const a = document.createElement("span"), b = document.createElement("b");
    a.textContent = label; b.textContent = value;
    r.append(a, b);
    return r;
}

bus.on("PLAN_REPORT", (p) => {
    const r = p as PlanReport;
    // l'avis du Parti selon le résultat : en avance, dans les temps, de justesse, ou raté
    const words = !r.ok ? REPORT_WORDS.failed : r.bonus > 0 ? REPORT_WORDS.great : r.left < 30 ? REPORT_WORDS.late : REPORT_WORDS.ok;
    openDocument((el) => {
        const h = document.createElement("h2");
        h.textContent = `Rapport du Plan n°${r.n + 1} / ${PLAN_COUNT}`;
        const sub = document.createElement("div");
        sub.className = "from";
        sub.textContent = "Kombinat n°7 · Comité du Plan, Sverdlovsk";
        el.append(h, sub,
            line("Quota fixé", `${r.goal} minerais`),
            line("Minerai livré", `${r.done} minerais`, r.ok ? "good" : "bad"),
            line(r.ok ? "Temps utilisé" : "Temps écoulé", mmss(r.used)));
        if (r.ok) {
            el.append(line("Prime du Plan", `+${r.prime} ₽`, "good"));
            if (r.bonus > 0) el.append(line("Prime d'avance", `+${r.bonus} ₽`, "good"));
        } else el.append(line("Retards au dossier", `${r.failed} / 3 (à 3 : arrestation)`, "bad"));
        const w = document.createElement("p");
        w.className = "r-words";
        w.textContent = words;
        el.appendChild(w);
        if (r.next) el.appendChild(line("Plan suivant", `${r.next.goal} minerais en ${mmss(r.next.dur)}`));
        // tampon rouge, qui « tombe » sur la feuille
        const st = document.createElement("div");
        st.className = "r-stamp " + (r.ok ? "ok" : "ko");
        st.textContent = r.ok ? "Réalisé" : "Non réalisé";
        el.appendChild(st);
        setTimeout(() => { st.classList.add("on"); stamp(); }, 500);
        const btn = document.createElement("button");
        btn.className = "r-go";
        btn.textContent = "Retour au travail";
        btn.onclick = closeModal;
        el.appendChild(btn);
    }, "report");
});
