import { TransformNode } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, cyl, darkIronMat, ironMat, woodDarkMat, X_DARK, X_DOOR } from "./EnvironmentBuilder.ts";
import { trackZ } from "./Layout.ts";

/* La draisine : un petit chariot à bras qui roule sur la voie du convoi. Elle amène dans la mine les gens
   qui descendent d'en haut (l'inspecteur du Parti, les ouvriers de la brigade) et les remonte.
   Elle entre par la porte de la mine et s'arrête entre la porte et le convoi à quai.
   Ce fichier ne fait que la dessiner et la placer ; ce sont Inspection.ts et Brigade.ts qui la font rouler. */

/** Abscisse où elle s'arrête (entre le convoi à quai et la porte), et celle où elle est cachée (derrière le rideau noir). */
export const DRAISINE_STOP = 0.6;
export const DRAISINE_OUT = X_DARK + 1.5;

const root = new TransformNode("draisine", scene);
// plateau en planches sur un châssis de fer, 4 roues, et le balancier à bras qu'on pompe pour avancer
box("draiDeck", 1.7, 0.08, 1.0, woodDarkMat, 0, 0.42, 0, root);
box("draiFrame", 1.6, 0.12, 0.9, darkIronMat, 0, 0.32, 0, root);
const wheels: TransformNode[] = [];
for (const [x, z] of [[-0.55, -0.42], [0.55, -0.42], [-0.55, 0.42], [0.55, 0.42]]) {
    const w = cyl("draiWheel", 0.3, 0.07, darkIronMat, x, 0.2, z, root, 10);
    w.rotation.x = Math.PI / 2;
    wheels.push(w);
}
cyl("draiPost", 0.08, 0.7, ironMat, 0, 0.8, 0, root, 8);
const lever = new TransformNode("draiLever", scene);
lever.parent = root; lever.position.y = 1.15;
box("draiBar", 1.1, 0.05, 0.05, ironMat, 0, 0, 0, lever);
for (const x of [-0.55, 0.55]) box("draiHandle", 0.05, 0.05, 0.5, darkIronMat, x, 0, 0, lever);
for (const m of root.getChildMeshes()) m.isPickable = false;
root.setEnabled(false);

/* La remorque à prisonnier (fin « Goulag ») : un plateau accroché derrière la draisine (côté porte), entouré
   d'une rambarde de fer, où montent le prisonnier et l'agent qui le garde. */
/** Distance entre le centre de la draisine et celui de la remorque. */
export const TRAILER_GAP = 1.85;
const trailer = new TransformNode("draiTrailer", scene);
box("trlDeck", 1.5, 0.08, 1.0, woodDarkMat, 0, 0.42, 0, trailer);
box("trlFrame", 1.4, 0.12, 0.9, darkIronMat, 0, 0.32, 0, trailer);
box("trlHitch", 0.45, 0.06, 0.08, darkIronMat, -0.95, 0.34, 0, trailer);     // timon vers la draisine
const tWheels: TransformNode[] = [];
for (const [x, z] of [[-0.45, -0.42], [0.45, -0.42], [-0.45, 0.42], [0.45, 0.42]]) {
    const w = cyl("trlWheel", 0.3, 0.07, darkIronMat, x, 0.2, z, trailer, 10);
    w.rotation.x = Math.PI / 2;
    tWheels.push(w);
}
// rambarde : montants aux coins et au milieu, deux lisses ; côté couloir (z < 0) ouvert au milieu pour monter
for (const [x, z] of [[-0.72, -0.48], [0.72, -0.48], [-0.72, 0.48], [0.72, 0.48], [0, 0.48]]) cyl("trlPost", 0.04, 0.9, ironMat, x, 0.9, z, trailer, 6);
box("trlRail", 1.46, 0.04, 0.04, ironMat, 0, 1.32, 0.48, trailer);
box("trlRail", 1.46, 0.04, 0.04, ironMat, 0, 0.92, 0.48, trailer);
for (const x of [-0.72, 0.72]) { box("trlRail", 0.04, 0.04, 0.96, ironMat, x, 1.32, 0, trailer); box("trlRail", 0.04, 0.04, 0.96, ironMat, x, 0.92, 0, trailer); }
for (const x of [-0.48, 0.48]) box("trlRail", 0.5, 0.04, 0.04, ironMat, x, 1.32, -0.48, trailer);
for (const m of trailer.getChildMeshes()) m.isPickable = false;
trailer.setEnabled(false);

let lastX = DRAISINE_OUT;
let pump = 0;                // phase du balancier
/** Place la draisine à l'abscisse x (sur la voie), ou la cache (on = false). Les roues tournent et le balancier pompe en roulant. */
export function placeDraisine(on: boolean, x = DRAISINE_OUT, withTrailer = false): void {
    root.setEnabled(on && x < X_DARK + 0.9);       // cachée derrière le rideau noir de la sortie
    const tx = x + TRAILER_GAP;
    trailer.setEnabled(on && withTrailer && tx < X_DARK + 0.9);
    if (!on) return;
    trailer.position.set(tx, 0, trackZ(tx));
    for (const w of tWheels) w.rotation.y += (x - lastX) / 0.15;
    const moved = x - lastX;
    lastX = x;
    root.position.set(x, 0, trackZ(x));
    for (const w of wheels) w.rotation.y += moved / 0.15;
    pump += Math.abs(moved) * 3;
    lever.rotation.x = Math.sin(pump) * 0.35;
}
/** Position (au sol) où un passager se tient debout sur la draisine. */
export const draisineSpot = (x: number): { x: number; z: number } => ({ x, z: trackZ(x) });
/** La draisine a franchi la porte (vers l'intérieur) : on peut refermer derrière elle. */
export const draisineInside = (x: number): boolean => x < X_DOOR - 1.2;
/** Hauteur du plateau, où se tiennent les passagers. */
export const DECK_Y = 0.46;
