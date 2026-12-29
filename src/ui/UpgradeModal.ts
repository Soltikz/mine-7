import { bus } from "../core/EventBus.ts";
import { buyUpgrade, state } from "../core/GameState.ts";
import { UPGRADES, upgradeCost } from "../gameplay/Upgrades.ts";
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

function row(title: string, sub: string, label: string, disabled: boolean, act: () => void): HTMLElement {
    const r = document.createElement("div");
    r.className = "row";
    const d = document.createElement("div");
    d.innerHTML = `<b></b><small></small>`;
    d.querySelector("b")!.textContent = title;
    d.querySelector("small")!.textContent = sub;
    const b = document.createElement("button");
    b.textContent = label;
    b.disabled = disabled;
    b.onclick = () => { act(); if (open) render(); };     // (un achat ferme le registre pour montrer la machine)
    r.append(d, b);
    return r;
}

function render(): void {
    modal.hidden = false;
    modal.innerHTML = `<div class="paper"><button class="close">×</button><h2>Registre de réquisition</h2><div class="from">Roubles disponibles : ${Math.floor(state.roubles)} ₽<br>Dossier au Parti : ${dossierWord()}</div><h3>Équipement</h3><div id="ups"></div></div>`;
    (modal.querySelector(".close") as HTMLElement).onclick = closeBook;
    const ups = modal.querySelector("#ups")!;
    for (const u of UPGRADES) {
        const lvl = state.lv[u.id];
        const maxed = lvl >= u.max;
        const cost = upgradeCost(u, lvl);
        // un achat lié à une zone encore fermée est affiché verrouillé, avec la zone à ouvrir
        const locked = !!u.zone && !state.zones.includes(u.zone);
        const needDrill = (u.id === "relay" || u.id === "drill2") && state.lv.drill < 1;
        // les rehausses ne se vendent qu'une fois le convoi complet (5 wagons)
        const needWagons = u.id === "planks" && state.lv.bin < 4;
        const sub = needWagons && !maxed ? "Verrouillé : achetez d'abord les 5 wagons de minerai" : locked ? `Verrouillé : ouvrez « ${ZONE_NAMES[u.zone!]} » à la dynamite` : u.desc(lvl);
        ups.appendChild(row(`${u.name} · niv. ${lvl}`, sub, (locked || needWagons) && !maxed ? "Fermé" : maxed ? "Max" : `${cost} ₽`, locked || maxed || state.roubles < cost || needDrill || needWagons, () => buyUpgrade(u.id)));
    }
}

export function openBook(): void { open = true; render(); paper(); }   // bruit des pages du registre
bus.on("RESET", () => { open = false; });
