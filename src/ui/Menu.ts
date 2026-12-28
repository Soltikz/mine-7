import { INTRO_TEXTS as T } from "./IntroTexts.ts";

/* Menu principal, affiché à chaque lancement par-dessus la mine (filmée en arrière-plan par Intro.ts).
   - « Continuer » : seulement s'il existe une partie commencée ;
   - « Nouvelle partie » : demande une confirmation si une partie est en cours (elle serait effacée) ;
   - « Commandes » : ouvre ou ferme la liste des touches.
   Le premier clic dans le menu sert aussi à autoriser le son (les navigateurs l'exigent). */

export interface MenuActions { onContinue: () => void; onNew: () => void }

const el = document.createElement("div");
el.id = "menu";
el.hidden = true;
el.innerHTML = `
  <div class="m-col">
    <h1></h1>
    <div class="m-sub"></div>
    <button class="m-btn m-continue"></button>
    <button class="m-btn m-new"></button>
    <button class="m-btn m-ctrl"></button>
    <div class="m-controls"></div>
  </div>
  <div class="m-credits"></div>`;
document.body.appendChild(el);
const q = <E extends HTMLElement>(s: string) => el.querySelector(s) as E;
const btnContinue = q<HTMLButtonElement>(".m-continue"), btnNew = q<HTMLButtonElement>(".m-new");
const btnCtrl = q<HTMLButtonElement>(".m-ctrl"), ctrlPanel = q(".m-controls");
q("h1").textContent = T.menu.title;
q(".m-sub").textContent = T.menu.subtitle;
q(".m-credits").textContent = T.menu.credits;
btnContinue.textContent = T.menu.continue;
btnCtrl.textContent = T.menu.controls;
// tableau des commandes : une ligne par touche
ctrlPanel.innerHTML = T.controlList.map(([k, what]) => `<div><kbd>${k}</kbd><span>${what}</span></div>`).join("");

let actions: MenuActions | null = null;
let confirming = false;

/** Ouvre le menu. hasSave : une partie est commencée (on propose alors « Continuer »). */
export function openMenu(hasSave: boolean, a: MenuActions): void {
    actions = a;
    confirming = false;
    btnNew.textContent = T.menu.newGame;
    btnNew.classList.remove("warn");
    btnContinue.hidden = !hasSave;
    // le bouton principal (mis en avant) est « Continuer » s'il y a une partie, sinon « Nouvelle partie »
    btnContinue.classList.toggle("main", hasSave);
    btnNew.classList.toggle("main", !hasSave);
    btnNew.dataset.save = hasSave ? "1" : "";
    ctrlPanel.classList.remove("on");
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add("on"));
}
/** Ferme le menu en fondu. */
export function closeMenu(): void {
    el.classList.remove("on");
    setTimeout(() => { if (!el.classList.contains("on")) el.hidden = true; }, 700);
}

btnContinue.addEventListener("click", () => { closeMenu(); actions?.onContinue(); });
btnNew.addEventListener("click", () => {
    // partie en cours : un premier clic demande confirmation, le second lance la nouvelle partie
    if (btnNew.dataset.save && !confirming) {
        confirming = true;
        btnNew.textContent = T.menu.confirm;
        btnNew.classList.add("warn");
        return;
    }
    closeMenu();
    actions?.onNew();
});
btnCtrl.addEventListener("click", () => ctrlPanel.classList.toggle("on"));
