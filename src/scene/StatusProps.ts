import { Color3, DynamicTexture, MeshBuilder, PointLight, StandardMaterial, TransformNode, Vector3 } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, cyl, darkIronMat, deskRoot, mat, woodDarkMat } from "./EnvironmentBuilder.ts";
import { state } from "../core/GameState.ts";

/* L'histoire montrée dans le décor, sans jauge à l'écran :
   - une photo de la famille sur le bureau : elle se ternit quand la famille va mal (santé et moral),
     et se fissure quand elle est en danger ;
   - une lampe rouge du Parti au mur : plus la suspicion monte, plus elle brille ; au-delà de 60, elle clignote. */

/* ---------- photo de famille ---------- */
const photoTex = new DynamicTexture("familyPhoto", { width: 128, height: 160 }, scene, true);
/** Dessine la photo : fond sépia, Nadia et les deux enfants en silhouettes ; « cracked » ajoute une fissure. */
function drawPhoto(cracked: boolean): void {
    const c = photoTex.getContext() as CanvasRenderingContext2D;
    const g = c.createLinearGradient(0, 0, 0, 160);
    g.addColorStop(0, "#e6d2a4"); g.addColorStop(1, "#b0946a");
    c.fillStyle = g; c.fillRect(0, 0, 128, 160);
    c.fillStyle = "#24180c";
    // silhouette : buste (demi-ellipse) avec la tête posée juste dessus et un cou, à la position x, à l'échelle s
    const person = (x: number, s: number) => {
        const top = 160 - 52 * s;                         // haut des épaules
        c.beginPath(); c.ellipse(x, 160, 27 * s, 52 * s, 0, Math.PI, 0); c.fill();
        c.fillRect(x - 5 * s, top - 8 * s, 10 * s, 10 * s);   // cou
        c.beginPath(); c.ellipse(x, top - 19 * s, 12 * s, 14 * s, 0, 0, Math.PI * 2); c.fill();
    };
    person(64, 1.5);    // Nadia
    person(26, 0.95);   // Macha
    person(103, 0.85);  // Micha
    // vignettage des vieilles photos
    const v = c.createRadialGradient(64, 80, 30, 64, 80, 100);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(40,25,10,0.65)");
    c.fillStyle = v; c.fillRect(0, 0, 128, 160);
    if (cracked) {
        c.strokeStyle = "#f8f2e2"; c.lineWidth = 4; c.lineJoin = "round";
        c.beginPath(); c.moveTo(10, 8); c.lineTo(52, 60); c.lineTo(40, 95); c.lineTo(88, 152); c.stroke();
        c.beginPath(); c.moveTo(52, 60); c.lineTo(110, 48); c.stroke();
    }
    photoTex.update();
}
drawPhoto(false);
const photoMat = new StandardMaterial("photoMat", scene);
// la photo est affichée par sa propre lumière (texture émissive) : son intensité (level) suit l'état de la famille
photoMat.emissiveTexture = photoTex;
photoMat.diffuseColor = new Color3(0, 0, 0);
photoMat.specularColor = new Color3(0, 0, 0);
/** Cadre de la photo (exporté : il tombe et se brise dans la fin « Goulag »). */
export const frame = new TransformNode("photoFrame", scene);
frame.parent = deskRoot;
frame.position.set(1.1, 1.06, -0.12);     // assez en avant : plus loin, le cadre rentrait dans la paroi rocheuse
frame.rotation.x = -0.18;                      // cadre posé, légèrement incliné vers l'arrière
box("frameWood", 0.36, 0.44, 0.03, woodDarkMat, 0, 0.22, 0, frame);
const pic = MeshBuilder.CreatePlane("photo", { width: 0.28, height: 0.35 }, scene);
pic.material = photoMat; pic.parent = frame;
pic.position.set(0, 0.22, 0.017);
pic.rotation.y = Math.PI;                      // le plan regarde vers le joueur (devant le bureau)
box("frameFoot", 0.05, 0.3, 0.03, woodDarkMat, 0, 0.14, -0.1, frame).rotation.x = 0.5;
let cracked = false;
/** Forcer la photo fissurée (true) ou intacte (false) pendant une fin ; null = elle suit l'état de la famille. */
let photoOverride: boolean | null = null;
export function setPhotoOverride(v: boolean | null): void { photoOverride = v; }

/* ---------- médaille de Héros du Travail socialiste (fin « le Parti vous adore ») ---------- */
/* Une étoile d'or posée à plat sur le bureau, à côté de la photo, avec son ruban rouge.
   L'étoile est un disque à 10 sommets dont un sur deux est rapproché du centre. */
export const medal = new TransformNode("medal", scene);
medal.parent = deskRoot;
medal.position.set(0.72, 1.075, 0.02);
{
    const gold = mat("medalGold", "#e8b830", { spec: 0.9, emissive: new Color3(0.45, 0.32, 0.05) });
    const star = MeshBuilder.CreateDisc("medalStar", { radius: 0.09, tessellation: 10, updatable: true }, scene);
    const pos = star.getVerticesData("position")!;
    for (let i = 1; i < pos.length / 3; i++) {           // le sommet 0 est le centre du disque
        const k = (i - 1) % 2 === 0 ? 1 : 0.42;
        pos[i * 3] *= k; pos[i * 3 + 1] *= k;
    }
    star.updateVerticesData("position", pos);
    star.material = gold; star.parent = medal;
    star.rotation.x = Math.PI / 2; star.rotation.y = Math.PI / 2;   // à plat, une pointe vers le haut de la photo
    star.position.y = 0.012;
    box("medalRibbon", 0.07, 0.01, 0.1, mat("medalRibbon", "#b3261e", {}), 0, 0.006, -0.13, medal);
    box("medalBar", 0.08, 0.012, 0.025, gold, 0, 0.01, -0.075, medal);
}
medal.setEnabled(false);

/* ---------- lampe rouge du Parti ---------- */
const lampRoot = new TransformNode("partyLamp", scene);
lampRoot.parent = deskRoot;
lampRoot.position.set(-1.5, 2.1, -0.75);
box("lampBracket", 0.06, 0.06, 0.4, darkIronMat, 0, 0, 0.2, lampRoot);
cyl("lampBase", 0.22, 0.1, darkIronMat, 0, -0.05, 0.4, lampRoot, 10);
const bulbMat = mat("partyBulb", "#5a0c08", { emissive: new Color3(0.3, 0.02, 0.01) });
bulbMat.disableLighting = true;
const bulb = MeshBuilder.CreateSphere("partyBulbMesh", { diameter: 0.2, segments: 10 }, scene);
bulb.material = bulbMat; bulb.parent = lampRoot; bulb.position.set(0, -0.17, 0.4);
// grille de protection : quatre barreaux autour de l'ampoule
for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    cyl("lampCage", 0.015, 0.26, darkIronMat, Math.cos(a) * 0.12, -0.17, 0.4 + Math.sin(a) * 0.12, lampRoot, 4);
}
const redLight = new PointLight("partyLight", Vector3.Zero(), scene);
redLight.parent = lampRoot;
redLight.position.set(0, -0.2, 0.5);
redLight.diffuse = new Color3(1, 0.12, 0.06);
redLight.specular = new Color3(0, 0, 0);
redLight.range = 4;

/** Mise à jour à chaque image (t : temps écoulé, pour le clignotement). */
/** Inspection en approche : la lampe du Parti clignote vite et à pleine puissance. */
let alarm = false;
export function setAlarm(on: boolean): void { alarm = on; }

export function updateStatusProps(t: number): void {
    // photo : de 100 % (famille en forme) à 40 % de luminosité (famille au plus mal)
    const fam = (state.familyHealth + state.familyMorale) / 200;
    const k = 0.4 + 0.6 * Math.max(0, Math.min(1, fam));
    photoTex.level = 0.75 * k;
    const danger = photoOverride ?? state.familyHealth < 30;
    if (danger !== cracked) { cracked = danger; drawPhoto(cracked); }
    // lampe : éteinte à 0 de suspicion, pleine à 100 ; elle clignote au-delà de 60
    const s = alarm ? 1 : state.stateSuspicion / 100;
    const blink = alarm ? (Math.sin(t * 14) > 0 ? 1 : 0.1) : state.stateSuspicion > 60 ? (Math.sin(t * 6) > 0 ? 1 : 0.25) : 1;
    const glow = (0.1 + 0.9 * s) * blink;
    bulbMat.emissiveColor.set(0.25 + 0.75 * glow, 0.02 + 0.08 * glow, 0.01);
    redLight.intensity = 1.6 * s * blink;
}

/** États en toutes lettres, pour le registre. */
export function familyWord(): string {
    const f = (state.familyHealth + state.familyMorale) / 2;
    return state.familyHealth < 30 ? "en danger" : f > 65 ? "rassurée" : f > 40 ? "inquiète" : "désespérée";
}
export function dossierWord(): string {
    const s = state.stateSuspicion;
    return s < 25 ? "irréprochable" : s < 50 ? "surveillé" : s < 75 ? "suspect" : "à la veille d'une arrestation";
}
