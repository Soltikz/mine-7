import { bus } from "../core/EventBus.ts";
import { buyUpgrade, state } from "../core/GameState.ts";
import { CHAPTERS, UPGRADES, upgradeCost, type UpgradeDef, type UpgradeId } from "../gameplay/Upgrades.ts";
import { closeModal } from "./LetterModal.ts";
import { paper } from "./IntroSound.ts";
import { HIDDEN_ORDER, KEEPSAKES } from "../data/ExtraTexts.ts";
import { showKeepsake } from "./Flashback.ts";
/* Le registre est un document du Parti : on n'y trouve que les réquisitions de matériel (plus de caisse noire ni de fuite). */

/** Noms des zones (mêmes que dans scene/Zones.ts), pour expliquer un achat verrouillé. */
const ZONE_NAMES = ["Galerie principale", "Galerie sud-est", "Galerie sud-ouest", "Fond ouest", "L'abîme du fond"];
const modal = document.getElementById("modal")!;
let open = false;
export const bookOpen = () => open;

export function closeBook(): void { if (open) { open = false; closeModal(); } }

/* Le registre est un livre ouvert, en 4 chapitres d'achats (onglets sur la tranche), plus un 5e : « Souvenirs ».
   page de gauche, la fiche de l'achat choisi (effet, prix, bouton « Réquisitionner ») ;
   page de droite, la liste des achats du chapitre. Changer de chapitre tourne la page. */
let chap = 0;                              // chapitre ouvert (0 à 3 : achats ; 4 : souvenirs)
const MEMO = 4;                            // numéro du chapitre « Souvenirs »
/** Tous les titres d'onglets : les chapitres d'achats, puis les souvenirs. */
const TABS = [...CHAPTERS.map(c => c.title), "V. Souvenirs"];
let sel: UpgradeId = "pick";               // achat dont la fiche est affichée à gauche

/** Ce qu'on peut dire d'un achat : niveau, prix, et la raison s'il est verrouillé. */
export function status(u: UpgradeDef) {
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
    TABS.forEach((title, i) => {
        const t = el("button", "b-tab" + (i === chap ? " on" : ""), title.split(".")[0]);
        t.title = title;
        t.onclick = () => {
            if (i === chap) return;
            chap = i;
            if (i !== MEMO) sel = UPGRADES.find(u => u.chap === i + 1)!.id;
            paper();                                  // bruit de la page qu'on tourne
            render(true);
        };
        tabs.appendChild(t);
    });
    const close = el("button", "b-close", "×");
    close.onclick = closeBook;
    if (chap === MEMO) { memorial(book, tabs, close, flip); return; }

    // ----- page de gauche : la fiche de l'achat choisi -----
    const left = el("div", "b-page b-left");
    // page épurée : le nom, ce que c'est, ce que ça fait, le niveau, et le bouton
    left.append(el("div", "b-money", `${Math.floor(state.roubles)} ₽ disponibles`));
    const u = UPGRADES.find(x => x.id === sel)!;
    const st = status(u);
    const card = el("div", "b-card");
    card.append(el("h2", "", u.name), el("p", "b-about", u.about));
    const eff = el("div", "b-effect");
    eff.append(el("b", "", "Effet"), el("span", "", u.desc(st.lvl)));
    card.appendChild(eff);
    // niveau : des petites cases (pleines = achetées), ou « achat unique »
    const lv = el("div", "b-pips");
    if (u.max === 1) lv.textContent = st.lvl ? "Acquis" : "Achat unique";
    else for (let i = 0; i < u.max; i++) lv.appendChild(el("i", i < st.lvl ? "on" : ""));
    card.appendChild(lv);
    if (st.lock) card.appendChild(el("div", "b-lock", st.lock));
    const buy = el("button", "b-buy", st.maxed ? "Niveau maximal atteint" : st.lock ? "Fermé" : `Réquisitionner · ${st.cost} ₽`) as HTMLButtonElement;
    buy.disabled = !st.can;
    if (!st.maxed && !st.lock && !st.can) card.appendChild(el("div", "b-lock", `Il vous manque ${Math.ceil(st.cost - state.roubles)} ₽`));
    buy.onclick = () => { buyUpgrade(u.id); if (open) render(); };   // (un achat ferme le registre pour montrer la machine)
    card.appendChild(buy);
    left.appendChild(card);
    // tampon du Parti au bas de la page
    left.appendChild(el("div", "b-stamp", "Kombinat n°7"));

    // ----- page de droite : la liste du chapitre -----
    const right = el("div", "b-page b-right" + (flip ? " flip" : ""));
    right.append(el("h3", "", CHAPTERS[chap].title));
    for (const x of UPGRADES.filter(v => v.chap === chap + 1)) {
        const s2 = status(x);
        const line = el("button", "b-item" + (x.id === sel ? " on" : "") + (s2.can ? " can" : ""));
        // une ligne simple : le nom et le prix (ou « acquis », « fermé »)
        line.append(el("span", "b-name", x.name),
            el("span", "b-price", s2.maxed ? (x.max === 1 ? "acquis" : "max") : s2.lock ? "fermé" : `${s2.cost} ₽`));
        line.onclick = () => { sel = x.id; render(); };
        right.appendChild(line);
    }
    book.append(tabs, left, el("div", "b-spine"), right, close);
    modal.appendChild(book);
}

/* Chapitre « Souvenirs » : à gauche, les objets trouvés dans les décombres (une case vide « ? » pour ceux pas encore trouvés) ;
   à droite, les cadeaux reçus de la famille. Cliquer un objet trouvé rouvre son souvenir. */
const GIFTS = Object.keys(KEEPSAKES).filter(k => !KEEPSAKES[k].memory);
function memorial(book: HTMLElement, tabs: HTMLElement, close: HTMLElement, flip: boolean): void {
    const page = (title: string, intro: string, keys: string[], cls: string): HTMLElement => {
        const p = el("div", "b-page " + cls);
        p.append(el("h3", "", title), el("p", "b-about", intro));
        for (const k of keys) {
            const got = state.keepsakes.includes(k);
            const line = el("button", "b-item b-memo" + (got ? " can" : ""));
            line.append(el("span", "b-name", got ? KEEPSAKES[k].name : (KEEPSAKES[k].memory ? "? · pas encore trouvé" : "? · pas encore reçu")),
                el("span", "b-price", got ? (KEEPSAKES[k].when ?? "") : ""));
            (line as HTMLButtonElement).disabled = !got;
            line.onclick = () => { open = false; showKeepsake(k, false); };   // le registre se referme pour laisser place au souvenir
            p.appendChild(line);
        }
        return p;
    };
    const left = page("Trouvé dans la mine", "Objets oubliés sous les décombres. Cassez les tas de pierres pour en trouver d'autres.", HIDDEN_ORDER, "b-left");
    left.appendChild(el("div", "b-stamp", "Kombinat n°7"));
    const right = page("Reçu de la maison", "Ce que la famille a envoyé par la poste.", GIFTS, "b-right" + (flip ? " flip" : ""));
    book.append(tabs, left, el("div", "b-spine"), right, close);
    modal.appendChild(book);
}

export function openBook(): void { open = true; render(); paper(); }   // bruit des pages du registre
bus.on("RESET", () => { open = false; });
