import { ORE_NAME, state, WAR_TAX, type Mix, type OreKind } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";
import { cartState } from "../scene/CartController.ts";
import { floatScreen } from "./FloatText.ts";
import { currentLetter, pendingCount } from "../gameplay/NarrativeEngine.ts";
import { openLetter } from "./LetterModal.ts";
import { paper } from "./IntroSound.ts";
import { notice } from "./Notice.ts";
import { PLAN_COUNT } from "../gameplay/Plan.ts";

const $ = (id: string) => document.getElementById(id)!;
/* Interface réduite : seulement l'argent (roubles), le sac à dos et le convoi, plus les messages d'aide. */
const el = {
    roubles: $("roubles"), pack: $("pack"), packBar: $("packBar") as HTMLElement,
    ore: $("ore"), oreBar: $("oreBar") as HTMLElement, cartLbl: $("cartLbl"), toasts: $("toasts"),
    mailbox: $("mailbox") as HTMLButtonElement, mailN: $("mailN"),
    planBox: $("planBox"), planLbl: $("planLbl"), planVal: $("planVal"), planBar: $("planBar") as HTMLElement, planTime: $("planTime"),
};

/* Rappel du courrier : une case « Courrier » apparaît dans le HUD tant qu'une lettre attend,
   avec le nombre de lettres. Un clic dessus (ou la touche E) ouvre la lettre, où que l'on soit dans la mine.
   À chaque nouvelle lettre : bruit de papier et petit message ; la case pulse doucement. */
let lastCount = 0;
function updateMail(): void {
    const n = pendingCount();
    el.mailbox.hidden = n === 0;
    el.mailN.textContent = n === 1 ? "1 lettre" : `${n} lettres`;
    // une lettre du réseau se repère tout de suite (case bleue)
    el.mailbox.classList.toggle("secret", currentLetter()?.kind === "secret");
    if (n > lastCount) {
        paper();
        // grand message au centre : on ne peut pas rater une lettre
        if (currentLetter()?.kind === "secret" && n === 1) notice("Un papier plié dans le wagon…", "Appuyez sur E pour le lire.", "mail", 4.5);
        else notice("Vous avez reçu une lettre", "Appuyez sur E (ou cliquez sur « Courrier » en haut) pour la lire.", "mail", 4.5);
    }
    lastCount = n;
}
el.mailbox.onclick = () => openLetter();
bus.on("LETTER_CHANGED", updateMail);
bus.on("RESET", () => { lastCount = 0; updateMail(); });
const fmt = (n: number) => Math.floor(n).toLocaleString("fr-FR");
/** Fait « pulser » la case qui contient l'élément (animation CSS « pop ») pour attirer l'œil sur un gain. */
function pop(e: HTMLElement): void {
    const box = e.closest(".box") as HTMLElement | null;
    if (!box) return;
    box.classList.remove("pop");
    void box.offsetWidth;            // relance l'animation
    box.classList.add("pop");
}
let prev = { roubles: state.roubles, pack: state.pack, ore: state.currentOre };

export function updateHUD(): void {
    el.roubles.textContent = fmt(state.roubles) + " ₽";
    el.pack.textContent = `${Math.floor(state.pack)} / ${state.packCap}`;
    el.packBar.style.width = Math.min(100, (state.pack / state.packCap) * 100) + "%";
    el.ore.textContent = `${Math.floor(state.currentOre)} / ${state.cartCapacity}`;
    el.oreBar.style.width = Math.min(100, (state.currentOre / state.cartCapacity) * 100) + "%";
    // la barre du convoi montre la part de chaque minerai : vert (uranium), orange (fer), gris (pauvre)
    const m = state.convoyMix, t = m.poor + m.iron + m.uran;
    if (t > 0.01) {
        const a = (m.uran / t) * 100, b = a + (m.iron / t) * 100;
        el.oreBar.style.background = `linear-gradient(90deg, #7dff6a 0 ${a}%, #ff9a3c ${a}% ${b}%, #8a8580 ${b}% 100%)`;
    } else el.oreBar.style.background = "";
    const cs = cartState();
    el.cartLbl.textContent = cs === "IDLE_LOADING" ? "Convoi · à quai" : cs === "DRIVING" ? "Convoi · vous conduisez" : cs === "FETCHING" || cs === "LOADING_EXTRACTOR" || cs === "SHUTTLE_BACK" ? "Convoi · trajet vers l'extracteur" : "Convoi · en transit";
    // une case pulse quand sa valeur augmente
    if (Math.floor(state.roubles) > Math.floor(prev.roubles)) pop(el.roubles);
    if (Math.floor(state.pack) > Math.floor(prev.pack)) pop(el.pack);
    if (Math.floor(state.currentOre) > Math.floor(prev.ore)) pop(el.ore);
    prev = { roubles: state.roubles, pack: state.pack, ore: state.currentOre };
    // Plan en cours : numéro, minerai livré / quota, barre de progression et temps restant (clignote sous 1 minute)
    const p = state.plan;
    el.planBox.hidden = p.dur === 0;
    el.planLbl.textContent = `Plan du Parti n°${p.n + 1} / ${PLAN_COUNT}`;
    el.planVal.textContent = `${fmt(p.done)} / ${fmt(p.goal)} livrés`;
    el.planBar.style.width = Math.min(100, (p.done / Math.max(1, p.goal)) * 100) + "%";
    const left = Math.max(0, Math.ceil(p.left));
    el.planTime.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    el.planBox.classList.toggle("late", left <= 60);
}

function toast(msg: string): void {
    const d = document.createElement("div");
    d.className = "toast";
    d.textContent = msg;
    el.toasts.appendChild(d);
    setTimeout(() => d.remove(), 3500);
}
bus.on("TOAST", m => toast(m as string));
bus.on("DELIVERED", p => {
    const d = p as { ore: number; gain: number; mix: Mix };
    // détail par sorte de minerai : « 12 fer + 8 uranium »
    const parts = (["uran", "iron", "poor"] as OreKind[]).filter(k => d.mix[k] > 0).map(k => `${d.mix[k]} ${ORE_NAME[k]}`);
    toast(`Livraison : ${parts.join(" + ") || "0 unité"} → +${d.gain} ₽ (taxe de guerre ${Math.round(WAR_TAX * 100)} %)`);
    // « +X ₽ » qui s'envole de la case de l'argent
    const r = el.roubles.getBoundingClientRect();
    floatScreen(r.right + 10, r.top + 6, `+${d.gain} ₽`, "money");
});
bus.on("UPGRADED", () => toast("Réquisition accordée."));
bus.on("BLAST", () => {
    const f = $("flash");
    f.classList.remove("on");
    void f.offsetWidth;
    f.classList.add("on");
});
