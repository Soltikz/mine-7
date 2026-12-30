import { Color3, TransformNode } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, brassMat, cyl, darkIronMat, deskRoot, mat } from "./EnvironmentBuilder.ts";
import { addPropSpot, charPos } from "./Character.ts";
import { applyEffects, state } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";
import { RADIO, RADIO_FOREIGN, RADIO_GYM, RADIO_MUSIC } from "../data/ExtraTexts.ts";
import type { Who } from "../data/VoiceLines.ts";
import { notice } from "../ui/Notice.ts";
import { type Bed, setRadioLevel, startBed, stopBed } from "../ui/RadioMusic.ts";
import { speak, speaking } from "../ui/Voice.ts";
import { audioOut, radio as crackle } from "../ui/IntroSound.ts";

/* La radio du bureau : un vieux poste en bois posé sur le bureau. De temps en temps, Radio Moscou
   diffuse une annonce de propagande (voix + sous-titre). Chaque clic change de station : Radio Moscou,
   musique populaire, culture physique, ou une station étrangère interdite (et brouillée).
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

// « œil magique » : le petit voyant vert des postes à lampes, qui brille quand une station est captée
const eyeMat = mat("radioEye", "#2f6a36", { emissive: new Color3(0.2, 1, 0.35) });
const eye = cyl("radioEye", 0.028, 0.012, eyeMat, 0, Y0 + 0.325, FZ + 0.004, root, 16);
eye.rotation.x = Math.PI / 2;
cyl("radioEyeRim", 0.036, 0.008, brassMat, 0, Y0 + 0.325, FZ + 0.001, root, 16).rotation.x = Math.PI / 2;

/** Identifiant de l'objet cliquable (le mineur se tourne vers la radio). */
export const radioId = addPropSpot(0.6 + 0.2, -2.7 - 0.32);
for (const m of root.getChildMeshes()) m.metadata = { act: "prop", id: radioId };

// sous-titre de la radio (en bas de l'écran, au-dessus des pensées de Volkov)
const sub = document.createElement("div");
sub.id = "radioSub";
document.body.appendChild(sub);
let subT = 0;
/** Affiche un sous-titre pendant « dur » secondes. */
function subtitle(text: string, dur: number): void { sub.textContent = text; sub.classList.add("on"); subT = dur; }

/* ---------- les stations ----------
   Chaque clic sur le poste passe à la station suivante : éteint → Radio Moscou → Musique populaire
   → Culture physique → Ondes étrangères → éteint. L'aiguille du cadran se déplace sur la station choisie. */
interface Station { name: string; bed: Bed; who: Who; lines: string[]; every: [number, number]; inOrder?: boolean; needle: number }
const STATIONS: Station[] = [
    { name: "Radio Moscou", bed: "moscow", who: "radio", lines: RADIO, every: [60, 110], needle: -0.12 },
    { name: "Musique populaire", bed: "music", who: "radio", lines: RADIO_MUSIC, every: [90, 140], needle: -0.02 },
    { name: "Culture physique", bed: "gym", who: "radio", lines: RADIO_GYM, every: [13, 16], inOrder: true, needle: 0.07 },
    { name: "Ondes étrangères (interdit)", bed: "foreign", who: "foreign", lines: RADIO_FOREIGN, every: [25, 40], needle: 0.16 },
];
const NEEDLE_OFF = -0.17;
/** Station écoutée : 0 = éteint, 1 à 4 = STATIONS[n - 1]. */
let station = state.radioOn ? Math.max(1, state.radioSt) : 0;
let bedOn: Bed | null = null;       // le son de station qui tourne vraiment (il attend que le son du jeu soit prêt)
let nextT = 70;                     // prochaine phrase du speaker (première annonce après un peu plus d'une minute)
let idx = 0;
export const radioStation = (): number => station;

/** Le speaker de la station lit sa phrase suivante (dans l'ordre pour la gymnastique, au hasard sinon). */
function announce(st: Station): void {
    const text = st.inOrder ? st.lines[idx++ % st.lines.length] : st.lines[Math.floor(Math.random() * st.lines.length)];
    crackle(0.8);
    setTimeout(() => {
        if (STATIONS[station - 1] !== st || speaking()) return;
        speak(st.who, text, level());
        subtitle(text, 2.5 + text.length * 0.065);
    }, 700);
    // la gymnastique fait une pause après la dernière phrase, avant de reprendre la séance
    if (st.inOrder && idx % st.lines.length === 0) nextT += 40;
}

/** Volume selon la distance au bureau : fort à côté, faible au fond de la mine. */
function level(): number {
    const p = charPos();
    return Math.max(0.15, Math.min(1, 1.6 - Math.hypot(p.x - 1.65, p.z + 3) * 0.06));
}

/** Clic sur la radio : station suivante (ou extinction après la dernière). */
export function toggleRadio(): void {
    station = (station + 1) % (STATIONS.length + 1);
    state.radioOn = station > 0;
    if (station > 0) state.radioSt = station;
    crackle(0.5);
    idx = 0;
    nextT = station === 2 ? 2 : 4;
    // (pas de grand message : le nom de la station s'affiche en sous-titre)
    subtitle(station ? "📻 " + STATIONS[station - 1].name : "📻 Radio éteinte", 2.2);
}

/** Appelé à chaque image pendant la partie. */
export function updateRadio(dt: number, t: number): void {
    const on = station > 0 && !state.ending;
    const st = on ? STATIONS[station - 1] : null;
    // cadran allumé qui vacille un peu, œil magique vert, aiguille qui glisse vers la station
    dialMat.emissiveColor = on ? new Color3(0.9, 0.6, 0.2).scale(0.85 + 0.15 * Math.sin(t * 7)) : new Color3(0.05, 0.03, 0.02);
    eyeMat.emissiveColor = on ? new Color3(0.2, 1, 0.35).scale(st!.bed === "foreign" ? 0.4 + 0.4 * Math.random() : 0.8) : new Color3(0, 0.03, 0.01);
    const want = st ? st.needle + 0.004 * Math.sin(t * 0.7) : NEEDLE_OFF;
    needleMesh.position.x += (want - needleMesh.position.x) * Math.min(1, dt * 4);
    if (subT > 0) { subT -= dt; if (subT <= 0) sub.classList.remove("on"); }
    // le son de la station : démarré dès que possible, coupé à l'extinction ou pendant une fin
    const bed = st ? st.bed : null;
    if (bed !== bedOn) { if (bed) { startBed(bed); if (audioOut()) bedOn = bed; } else { stopBed(); bedOn = null; } }
    // la musique baisse quand quelqu'un parle (speaker, lettre, pensée)
    setRadioLevel(on ? level() * (speaking() ? 0.3 : 1) : 0);
    if (!st || state.tutoStep < 99) return;
    nextT -= dt;
    if (nextT <= 0 && !speaking()) { nextT = st.every[0] + Math.random() * (st.every[1] - st.every[0]); announce(st); }
}

// l'inspecteur arrive : s'il entend la station étrangère, il coupe le poste et le note dans votre dossier
bus.on("INSPECTION_VISIT", () => {
    if (station !== 4) return;
    station = 0; state.radioOn = false;
    applyEffects({ suspicion: 15 });
    notice("L'inspecteur a entendu la radio", "Une station étrangère, dans le bureau d'un contremaître ! C'est noté dans votre dossier (+suspicion).", "warn", 5);
});
bus.on("RESET", () => { nextT = 70; sub.classList.remove("on"); subT = 0; station = 1; });
