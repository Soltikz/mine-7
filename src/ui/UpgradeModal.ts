import { bus } from "../core/EventBus.ts";
import { buyUpgrade, state } from "../core/GameState.ts";
import { CHAPTERS, UPGRADES, upgradeCost, type UpgradeDef, type UpgradeId } from "../gameplay/Upgrades.ts";
import { closeModal } from "./LetterModal.ts";
import { paper } from "./IntroSound.ts";
import { dossierWord } from "../scene/StatusProps.ts";
/* Le registre est un document du Parti : on n'y trouve que les réquisitions de matériel (plus de caisse noire ni de fuite). */

/** Noms des zones (mêmes que dans scene/Zones.ts), pour expliquer un achat verrouillé. */
const ZONE_NAMES = ["Galerie principale", "Galerie sud-est", "Galerie sud-ouest", "Fond ouest", "L'abîme du fond"];
const modal = document.getElementById("modal")!;
let open = false;
export const bookOpen = () => open;

export function closeBook(): void { if (open) { open = false; closeModal(); } }

/* Le registre est un livre ouvert, en 4 chapitres (onglets sur la tranche) :
   page de gauche, la fiche de l'achat choisi (effet, prix, bouton « Réquisitionner ») ;
   page de droite, la liste des achats du chapitre. Changer de chapitre tourne la page. */
let chap = 0;                              // chapitre ouvert (0 à 3)
let sel: UpgradeId = "pick";               // achat dont la fiche est affichée à gauche

/** Ce qu'on peut dire d'un achat : niveau, prix, et la raison s'il est verrouillé. */
function status(u: UpgradeDef) {
    const lvl = state.lv[u.id];
    const maxed = lvl >= u.max;
    const cost = upgradeCost(u, lvl);
    let lock = "";
    // un achat lié à une zone encore fermée est verrouillé, avec la zone à ouvrir
    if (u.zone && !state.zones.includes(u.zone)) lock = `Ouvrez d'abord « ${ZONE_NAMES[u.zone]} » à la dynamite.`;
    else if ((u.id === "relay" || u.id === "drill2") && state.lv.drill < 1) lock = "Installez d'abord l'extracteur automatique.";
    // les rehausses ne se vendent qu'une fois le convoi complet (5 wagons)
    else if (u.id === "planks" && state.lv.bin < 4) lock = "Achetez d'abord les 5 wagons de minerai.";
    const can = !maxed && !lock && state.roubles >= cost;
    return { lvl, maxed, cost, lock, can };
}

/** Une ligne de texte (créée avec textContent, jamais innerHTML, pour ne pas interpréter le texte). */
function el(tag: string, cls: string, text = ""): HTMLElement {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
}

function render(flip = false): void {
    modal.hidden = false;
    modal.innerHTML = "";
    const book = el("div", "book");
    // onglets des chapitres, sur la tranche du livre
    const tabs = el("div", "b-tabs");
    CHAPTERS.forEach((c, i) => {
        const t = el("button", "b-tab" + (i === chap ? " on" : ""), c.title.split(".")[0]);
        t.title = c.title;
        t.onclick = () => {
            if (i === chap) return;
            chap = i;
            sel = UPGRADES.find(u => u.chap === i + 1)!.id;
            paper();                                  // bruit de la page qu'on tourne
            render(true);
        };
        tabs.appendChild(t);
    });
    const close = el("button", "b-close", "×");
    close.onclick = closeBook;

    // ----- page de gauche : la fiche de l'achat choisi -----
    const left = el("div", "b-page b-left");
    left.append(el("div", "b-head", "Registre des réquisitions"),
        el("div", "b-money", `Roubles disponibles : ${Math.floor(state.roubles)} ₽ · Dossier : ${dossierWord()}`));
    const u = UPGRADES.find(x => x.id === sel)!;
    const st = status(u);
    const card = el("div", "b-card");
    card.append(el("div", "b-chap", CHAPTERS[u.chap - 1].title), el("h2", "", u.name),
        el("div", "b-lvl", `Niveau ${st.lvl} / ${u.max}`), el("p", "", u.desc(st.lvl)));
    if (st.lock) card.appendChild(el("div", "b-lock", "Verrouillé : " + st.lock));
    const buy = el("button", "b-buy", st.maxed ? "Niveau maximal atteint" : st.lock ? "Fermé" : `Réquisitionner · ${st.cost} ₽`) as HTMLButtonElement;
    buy.disabled = !st.can;
    if (!st.maxed && !st.lock && !st.can) card.appendChild(el("div", "b-lock", `Il vous manque ${Math.ceil(st.cost - state.roubles)} ₽.`));
    buy.onclick = () => { buyUpgrade(u.id); if (open) render(); };   // (un achat ferme le registre pour montrer la machine)
    card.appendChild(buy);
    left.appendChild(card);
    // tampon du Parti au bas de la page
    left.appendChild(el("div", "b-stamp", "Kombinat n°7"));

    // ----- page de droite : la liste du chapitre -----
    const right = el("div", "b-page b-right" + (flip ? " flip" : ""));
    right.append(el("h3", "", CHAPTERS[chap].title), el("div", "b-intro", CHAPTERS[chap].intro));
    for (const x of UPGRADES.filter(v => v.chap === chap + 1)) {
        const s2 = status(x);
        const line = el("button", "b-item" + (x.id === sel ? " on" : "") + (s2.can ? " can" : ""));
        line.append(el("span", "b-name", x.name),
            el("span", "b-price", s2.maxed ? "max" : s2.lock ? "fermé" : `${s2.cost} ₽`),
            el("span", "b-sub", `niv. ${s2.lvl} / ${x.max}`));
        line.onclick = () => { sel = x.id; render(); };
        right.appendChild(line);
    }
    book.append(tabs, left, el("div", "b-spine"), right, close);
    modal.appendChild(book);
}

export function openBook(): void { open = true; render(); paper(); }   // bruit des pages du registre
bus.on("RESET", () => { open = false; });
