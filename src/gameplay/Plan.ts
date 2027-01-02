import { bus } from "../core/EventBus.ts";
import { applyEffects, end, state, toast } from "../core/GameState.ts";
import { notice } from "../ui/Notice.ts";
import { inspectionPhase } from "./Inspection.ts";

/* Les Plans du Parti : le rythme du jeu (il n'y a plus de jours).
   Le Parti fixe un quota de minerai à livrer avant une date limite. Le premier quota est estimé d'après
   l'équipement ; les suivants d'après ce que le joueur a vraiment livré au Plan précédent (+10 %), avec 25 % de temps en plus : on y arrive si on travaille bien,
   mais on peut échouer si on traîne ou si on passe trop de temps sur les missions de l'opposition.
   - Plan rempli : prime, moins de suspicion, et le Plan suivant (plus gros).
   - Plan raté : avertissement et forte suspicion. Trois Plans ratés : arrestation pour sabotage.
   - Les 8 Plans remplis : le Parti vous décore (fin 1). Environ 35 minutes de jeu. */

export const PLAN_COUNT = 8;
const DUR = 270;          // durée d'un Plan (secondes) ; le premier a plus de temps pour le tutoriel
const FIRST_DUR = 360;
const MARGIN = 1.25;      // temps accordé = temps nécessaire estimé × 1,25

/** Minerai livré par seconde qu'on peut raisonnablement attendre avec l'équipement actuel. */
function expectedRate(): number {
    // à la pioche : un coup toutes les 1,15 s environ, et à peu près la moitié du temps passée à marcher
    const manual = (state.clickPower / 1.15) * 0.5;
    // machines : extracteur et brigade de choc
    const machines = state.autoMineRate + state.brigadeRate;
    // le convoi limite tout : un aller-retour dure environ 14 s (moins avec le locotracteur), plus le chargement
    const convoy = state.cartCapacity / (14 / state.cartSpeed + 6);
    return Math.min(manual + machines, convoy);
}

/** Lance le Plan numéro n. quiet : sans le grand message (le rapport de fin de Plan annonce déjà le suivant). */
function startPlan(n: number, quiet = false): void {
    const dur = n === 0 ? FIRST_DUR : DUR;
    const prev = state.plan;
    // débit à viser : pour le premier Plan, une estimation d'après l'équipement ; ensuite, le débit réellement
    // atteint pendant le Plan précédent (minerai livré ÷ temps passé), augmenté de 10 % : le Parti en demande
    // toujours un peu plus, mais le quota reste à la portée du joueur, qu'il soit rapide ou lent
    let rate = expectedRate();
    if (n > 0) {
        const used = Math.max(30, prev.dur - Math.max(0, prev.left));
        rate = Math.max(rate * 0.8, (prev.done / used) * 1.1);
    }
    let goal = (rate * dur) / MARGIN;
    // un Plan n'est jamais plus petit que le précédent… sauf juste après un échec (10 % de moins au plus)
    if (n > 0) goal = Math.max(goal, prev.done >= prev.goal ? prev.goal : prev.goal * 0.9);
    goal = Math.max(40, Math.round(goal / 5) * 5);     // chiffre rond, comme sur une vraie affiche
    state.plan = { n, goal, done: 0, left: dur, dur };
    state.warned = state.warned.filter(w => w !== "plan60");
    // pas de lettre (le courrier débordait) : un simple message, et l'affiche du mur se met à jour
    // grand message : ce qu'est un Plan, et où le suivre (case « Plan du Parti » en haut de l'écran)
    if (quiet) { /* rien : voir le rapport */ }
    else if (n === 0) notice("Premier Plan du Parti", `Le Parti exige ${goal} minerais livrés en ${Math.round(dur / 60)} minutes. Suivez le compteur en haut de l'écran.`, "info", 6, true);
    else notice(`Plan n°${n + 1} sur ${PLAN_COUNT}`, `Nouveau quota : ${goal} minerais en ${Math.round(dur / 60 * 10) / 10} minutes.`, "info", 5);
    bus.emit("PLAN_CHANGED");
}

/** Le minerai livré compte pour le Plan en cours. */
bus.on("DELIVERED", (p) => {
    if (state.ending || state.plan.dur === 0) return;
    const d = p as { ore: number; lost: number };
    state.plan.done += d.ore;
    if (d.lost > 0) toast(`Livraison : le Parti n'a compté que ${d.ore} unités sur ${d.ore + d.lost}… Il manque du minerai.`);
    if (state.plan.done >= state.plan.goal) planSuccess();
    bus.emit("PLAN_CHANGED");
});

/** Ce que montre le rapport de fin de Plan (ui/PlanReport.ts). */
export interface PlanReport {
    n: number; ok: boolean; goal: number; done: number; used: number; left: number;
    prime: number; bonus: number; failed: number; next: { goal: number; dur: number } | null;
}

function planSuccess(): void {
    const n = state.plan.n;
    state.plansOk++;
    const prime = Math.round(state.plan.goal * 0.4);
    // prime d'avance : quota rempli avec plus d'un tiers du temps restant
    const bonus = state.plan.left > state.plan.dur / 3 ? Math.round(prime * 0.25) : 0;
    applyEffects({ roubles: prime + bonus, suspicion: -6 });
    bus.emit("PLAN_RESULT", true);
    // stock de dynamite vide : le Parti en renvoie une caisse (sinon la mission « dynamite » du réseau serait impossible)
    if (state.dynamite === 0) { state.dynamite = 1; bus.emit("DYNAMITE_SENT", 1); }
    const rep: PlanReport = { n, ok: true, goal: state.plan.goal, done: state.plan.done, used: state.plan.dur - state.plan.left,
        left: state.plan.left, prime, bonus, failed: state.plansFailed, next: null };
    if (n + 1 >= PLAN_COUNT) { finishPlans(); return; }
    startPlan(n + 1, true);
    rep.next = { goal: state.plan.goal, dur: state.plan.dur };
    bus.emit("PLAN_REPORT", rep);
}

function planFailed(): void {
    const n = state.plan.n;
    state.plansFailed++;
    applyEffects({ suspicion: 15 });
    bus.emit("PLAN_RESULT", false);
    if (state.ending) return;
    if (state.plansFailed >= 3) { end("goulag_plan"); return; }
    const rep: PlanReport = { n, ok: false, goal: state.plan.goal, done: state.plan.done, used: state.plan.dur, left: 0,
        prime: 0, bonus: 0, failed: state.plansFailed, next: null };
    if (n + 1 >= PLAN_COUNT) { finishPlans(); return; }
    startPlan(n + 1, true);
    rep.next = { goal: state.plan.goal, dur: state.plan.dur };
    bus.emit("PLAN_REPORT", rep);
}

/** Tous les Plans sont passés : décoration (si le dossier est propre), sinon arrestation. */
function finishPlans(): void {
    if (state.plansFailed >= 2 || state.stateSuspicion >= 60) { end("goulag_plan"); return; }
    // la famille va mal : la médaille a un goût amer
    end(state.familyMorale < 35 || state.familyHealth < 35 ? "hero_bitter" : "hero");
}

/** Accorde du temps en plus sur le Plan en cours (récompense pour avoir dénoncé l'opposition). */
export function extendPlan(sec: number): void { state.plan.left += sec; state.plan.dur += sec; bus.emit("PLAN_CHANGED"); }

/** Appelé à chaque image pendant la partie. */
export function updatePlan(dt: number): void {
    if (state.ending) return;
    if (state.plan.dur === 0) { startPlan(0); return; }     // nouvelle partie : premier Plan
    if (inspectionPhase() === "visit") return;             // garde-à-vous pendant l'inspection : le chrono attend
    state.plan.left -= dt;
    if (state.plan.left <= 60 && !state.warned.includes("plan60")) {
        state.warned.push("plan60");
        notice("Plus qu'une minute !", `Plan : ${state.plan.done} / ${state.plan.goal} minerais livrés.`, "warn");
    }
    if (state.plan.left <= 0) planFailed();
}
