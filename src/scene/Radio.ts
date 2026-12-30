import { Color3, TransformNode } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, brassMat, cyl, darkIronMat, deskRoot, mat, woodDarkMat } from "./EnvironmentBuilder.ts";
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
box("radioCase", 0.5, 0.34, 0.26, woodDarkMat, 0, 0.17, 0, root);
// haut-parleur : une toile sombre derrière une grille
box("radioCloth", 0.26, 0.2, 0.01, mat("radioCloth", "#2a2420", {}), -0.08, 0.19, 0.131, root);
for (let i = 0; i < 4; i++) box("radioBar", 0.26, 0.012, 0.012, brassMat, -0.08, 0.11 + i * 0.05, 0.137, root);
// cadran éclairé et deux boutons
const dialMat = mat("radioDial", "#e8c070", { emissive: new Color3(0.9, 0.6, 0.2) });
box("radioDial", 0.12, 0.08, 0.01, dialMat, 0.15, 0.23, 0.131, root);
for (const x of [0.11, 0.19]) {
    const k = cyl("radioKnob", 0.05, 0.03, darkIronMat, x, 0.1, 0.14, root, 10);
    k.rotation.x = Math.PI / 2;
}
// antenne
const ant = cyl("radioAntenna", 0.012, 0.5, darkIronMat, 0.2, 0.55, -0.08, root, 5);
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
    bus.emit("NOTICE", { t: state.radioOn ? "Radio allumée" : "Radio éteinte", s: state.radioOn ? "Radio Moscou diffusera ses annonces de temps en temps." : "Plus d'annonces du Parti… pour l'instant.", kind: "info" });
    if (state.radioOn) nextT = 4;
}

/** Appelé à chaque image pendant la partie. */
export function updateRadio(dt: number, t: number): void {
    // cadran allumé qui vacille un peu quand la radio marche
    dialMat.emissiveColor = state.radioOn ? new Color3(0.9, 0.6, 0.2).scale(0.85 + 0.15 * Math.sin(t * 7)) : new Color3(0.05, 0.03, 0.02);
    if (subT > 0) { subT -= dt; if (subT <= 0) sub.classList.remove("on"); }
    if (!state.radioOn || state.ending || state.tutoStep < 99) return;
    nextT -= dt;
    // on attend qu'aucune autre voix ne parle (lettre, pensée)
    if (nextT <= 0 && !speaking()) { nextT = 150 + Math.random() * 90; announce(); }
}

bus.on("RESET", () => { nextT = 70; sub.classList.remove("on"); subT = 0; });
