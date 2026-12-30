import { Color3, TransformNode } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, brassMat, cyl, darkIronMat, deskRoot, mat } from "./EnvironmentBuilder.ts";
import { addPropSpot, charPos } from "./Character.ts";
import { state } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";
import { RADIO } from "../data/ExtraTexts.ts";
import { speak, speaking } from "../ui/Voice.ts";
import { radio as crackle } from "../ui/IntroSound.ts";

/* La radio du bureau : un vieux poste en bois posé sur le bureau. De temps en temps, Radio Moscou
   diffuse une annonce de propagande (voix + sous-titre). On l'allume ou l'éteint d'un clic.
   Plus on est loin du bureau, moins on l'entend. */

const root = new TransformNode("radio", scene);
root.parent = deskRoot;
// au fond du bureau, entre le registre et la médaille : avant, elle était posée dans le cadre photo
root.position.set(0.2, 1.06, -0.32);
root.rotation.y = 0.12;
/* Le poste : un récepteur à lampes des années 50, comme on en voyait dans les bureaux soviétiques.
   Caisse en bois verni au dessus arrondi, cadran vitré éclairé en haut, toile de haut-parleur derrière
   des baguettes dorées, touches « piano » ivoire et deux gros boutons, posé sur quatre petits pieds. */
const varnish = mat("radioVarnish", "#3e2012", { spec: 0.45 });       // bois verni, brillant
const lightWood = mat("radioTrim", "#b07a45", { spec: 0.3 });         // baguettes de bois clair
const ivory = mat("radioIvory", "#e9dfc4", { spec: 0.4 });            // touches et boutons
const cloth = mat("radioCloth", "#8c7552", {});                        // toile beige du haut-parleur
const ink = mat("radioInk", "#2a1a10", {});                            // graduations du cadran
const needle = mat("radioNeedle", "#c0281c", { emissive: new Color3(0.4, 0.05, 0.02) });
const W = 0.52, D = 0.25, Y0 = 0.025;                                  // largeur, profondeur, hauteur des pieds
const FZ = D / 2;                                                      // face avant
// la caisse et son dessus arrondi (un cylindre couché, aplati en hauteur)
box("radioCase", W, 0.26, D, varnish, 0, Y0 + 0.13, 0, root);
const dome = cyl("radioDome", W, D, varnish, 0, Y0 + 0.26, 0, root, 28);
dome.rotation.x = Math.PI / 2;
dome.scaling.z = 0.32;                                                 // (après la rotation, z local = hauteur)
// pieds
for (const sx of [-1, 1]) for (const sz of [-1, 1]) box("radioFoot", 0.05, Y0, 0.05, darkIronMat, sx * (W / 2 - 0.05), Y0 / 2, sz * (D / 2 - 0.04), root);
// encadrement de la façade en bois clair
box("radioTrim", W - 0.02, 0.012, 0.012, lightWood, 0, Y0 + 0.235, FZ + 0.004, root);
box("radioTrim", W - 0.02, 0.012, 0.012, lightWood, 0, Y0 + 0.018, FZ + 0.004, root);
// cadran vitré : fond éclairé, graduations, aiguille rouge (dialMat s'allume avec la radio)
const dialMat = mat("radioDial", "#e8c070", { emissive: new Color3(0.9, 0.6, 0.2) });
box("radioDial", 0.4, 0.06, 0.006, dialMat, 0, Y0 + 0.275, FZ + 0.002, root);
for (let i = 0; i < 13; i++) box("radioTick", 0.003, i % 3 ? 0.012 : 0.022, 0.004, ink, -0.18 + i * 0.03, Y0 + 0.288, FZ + 0.006, root);
box("radioScale", 0.37, 0.003, 0.004, ink, 0, Y0 + 0.262, FZ + 0.006, root);
const needleMesh = box("radioNeedle", 0.004, 0.05, 0.005, needle, -0.05, Y0 + 0.275, FZ + 0.009, root);
box("radioDialRim", 0.42, 0.006, 0.01, brassMat, 0, Y0 + 0.308, FZ + 0.004, root);
box("radioDialRim", 0.42, 0.006, 0.01, brassMat, 0, Y0 + 0.242, FZ + 0.004, root);
// haut-parleur : toile beige derrière des baguettes verticales dorées
box("radioCloth", 0.4, 0.13, 0.006, cloth, 0, Y0 + 0.155, FZ + 0.002, root);
for (let i = 0; i < 9; i++) box("radioBar", 0.008, 0.13, 0.01, brassMat, -0.18 + i * 0.045, Y0 + 0.155, FZ + 0.007, root);
// en bas : deux gros boutons (volume, accord) et quatre touches ivoire (gammes d'ondes)
for (const x of [-0.19, 0.19]) {
    const k = cyl("radioKnob", 0.055, 0.03, ivory, x, Y0 + 0.055, FZ + 0.015, root, 16);
    k.rotation.x = Math.PI / 2;
    const c = cyl("radioKnobCap", 0.025, 0.034, brassMat, x, Y0 + 0.055, FZ + 0.017, root, 12);
    c.rotation.x = Math.PI / 2;
}
for (let i = 0; i < 4; i++) box("radioKey", 0.045, 0.028, 0.03, ivory, -0.075 + i * 0.05, Y0 + 0.055, FZ + 0.012, root);
// petite plaque de laiton au centre du haut-parleur
box("radioPlate", 0.08, 0.022, 0.006, brassMat, 0, Y0 + 0.155, FZ + 0.013, root);
// fil d'antenne qui part de l'arrière
const ant = cyl("radioAntenna", 0.008, 0.45, darkIronMat, 0.2, Y0 + 0.45, -0.09, root, 5);
ant.rotation.z = -0.35;

/** Identifiant de l'objet cliquable (le mineur se tourne vers la radio). */
export const radioId = addPropSpot(0.6 + 0.2, -2.7 - 0.32);
for (const m of root.getChildMeshes()) m.metadata = { act: "prop", id: radioId };

// sous-titre de la radio (en bas de l'écran, au-dessus des pensées de Volkov)
const sub = document.createElement("div");
sub.id = "radioSub";
document.body.appendChild(sub);
let subT = 0;

let nextT = 70;                   // première annonce après un peu plus d'une minute
let order = [...RADIO.keys()].sort(() => Math.random() - 0.5);
let idx = 0;

/** Diffuse une annonce : grésillement, puis la voix du speaker, avec le sous-titre. */
function announce(): void {
    if (idx >= order.length) { order = [...RADIO.keys()].sort(() => Math.random() - 0.5); idx = 0; }
    const text = RADIO[order[idx++]];
    crackle(1.2);
    setTimeout(() => {
        if (!state.radioOn || speaking()) return;
        // volume selon la distance au bureau : fort à côté, faible au fond de la mine
        const p = charPos();
        const d = Math.hypot(p.x - 1.65, p.z + 3);
        speak("radio", text, Math.max(0.25, Math.min(1, 1.6 - d * 0.06)));
        sub.textContent = text;
        sub.classList.add("on");
        subT = 2.5 + text.length * 0.065;
    }, 900);
}

/** Clic sur la radio : on l'allume ou on l'éteint. */
export function toggleRadio(): void {
    state.radioOn = !state.radioOn;
    crackle(0.4);
    // (pas de grand message : le cadran s'allume ou s'éteint, et on entend le grésillement)
    if (state.radioOn) nextT = 4;
}

/** Appelé à chaque image pendant la partie. */
export function updateRadio(dt: number, t: number): void {
    // cadran allumé qui vacille un peu quand la radio marche
    dialMat.emissiveColor = state.radioOn ? new Color3(0.9, 0.6, 0.2).scale(0.85 + 0.15 * Math.sin(t * 7)) : new Color3(0.05, 0.03, 0.02);
    if (state.radioOn) needleMesh.position.x = -0.05 + 0.006 * Math.sin(t * 0.7);   // on « cherche la station »
    if (subT > 0) { subT -= dt; if (subT <= 0) sub.classList.remove("on"); }
    if (!state.radioOn || state.ending || state.tutoStep < 99) return;
    nextT -= dt;
    // on attend qu'aucune autre voix ne parle (lettre, pensée)
    if (nextT <= 0 && !speaking()) { nextT = 150 + Math.random() * 90; announce(); }
}

bus.on("RESET", () => { nextT = 70; sub.classList.remove("on"); subT = 0; });
