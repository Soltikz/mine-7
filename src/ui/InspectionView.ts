import { Vector3 } from "@babylonjs/core";
import { bus } from "../core/EventBus.ts";
import { holdLeft, inspectionHold, inspectionPhase, inspectorAt } from "../gameplay/Inspection.ts";
import { charPos } from "../scene/Character.ts";
import { camera } from "../scene/MineScene.ts";

/* Ce que le joueur voit pendant une inspection :
   1. l'inspecteur arrive et fouille le bureau (une dizaine de secondes) : le mineur est au garde-à-vous, donc la caméra
      quitte le mineur et filme l'inspecteur ; un bandeau dit pourquoi on ne peut pas bouger, et pour combien de temps ;
   2. il finit sa tournée : la caméra revient derrière le mineur, qui peut retravailler ; un petit bandeau
      rappelle que le chrono du Plan attend et que la draisine occupe la voie.
   Le bandeau est recalculé à chaque image : il est toujours juste, même après une pause. */

const el = document.createElement("div");
el.id = "inspection";
el.hidden = true;
el.innerHTML = `<b></b><span></span>`;
document.body.appendChild(el);
const title = el.querySelector("b") as HTMLElement, sub = el.querySelector("span") as HTMLElement;

/** Écrit dans le bandeau (seulement si le texte change). small : version discrète, pendant la tournée. */
function banner(t: string, s: string, small: boolean): void {
    if (title.textContent !== t) title.textContent = t;
    if (sub.textContent !== s) sub.textContent = s;
    el.classList.toggle("small", small);
    el.hidden = false;
}

let saved: { a: number; b: number; r: number } | null = null;   // réglage de la caméra du jeu, rendu à la fin
const look = new Vector3();

/** Place la caméra en « pos », tournée vers « tgt ». */
function film(pos: Vector3, tgt: Vector3): void {
    camera.target.copyFrom(tgt);
    const d = pos.subtract(tgt), r = d.length();
    camera.radius = r;
    camera.alpha = Math.atan2(d.z, d.x);
    camera.beta = Math.acos(d.y / r);
}

/** Appelé à chaque image pendant la partie. Renvoie vrai si la caméra filme l'inspecteur (la caméra du jeu attend). */
export function updateInspectionView(dt: number): boolean {
    if (inspectionPhase() !== "visit") { el.hidden = true; return giveBack(); }
    if (!inspectionHold()) {
        banner("L'inspecteur fait sa tournée", "Vous pouvez travailler. Le chrono du Plan attend ; la voie est occupée.", true);
        return giveBack();
    }
    banner("Inspection en cours", `Garde-à-vous ! Vous reprenez le travail dans ${Math.max(1, Math.ceil(holdLeft()))} s.`, false);
    const p = inspectorAt();
    const face = new Vector3(Math.min(p.x, 2.6), p.y + 1.7, p.z);      // (visé un peu au-dessus de la tête, pour qu'elle reste sous le bandeau ; pas au-delà de la porte : on ne voit que le noir)
    if (!saved) { saved = { a: camera.alpha, b: camera.beta, r: camera.radius }; look.copyFrom(face); }
    Vector3.LerpToRef(look, face, Math.min(1, dt * 5), look);
    // plan 1 : face à la porte, il arrive en draisine ; plan 2 : près du bureau, il fouille et regarde partout
    film(p.riding ? new Vector3(-2.7, 2.1, -1.5) : new Vector3(-1.3, 1.9, -2.6 + 0.12 * Math.sin(holdLeft() * 0.5)), look);
    return true;
}
/** Rend la caméra au joueur, derrière le mineur, comme il l'avait laissée. */
function giveBack(): boolean {
    if (!saved) return false;
    const p = charPos();
    camera.target.set(p.x, p.y + 1.55, p.z);
    camera.alpha = saved.a; camera.beta = saved.b; camera.radius = saved.r;
    saved = null;
    return false;
}
// nouvelle partie ou fin de l'histoire : plus de bandeau (les fins ont leur propre caméra)
for (const e of ["RESET", "ENDING"] as const) bus.on(e, () => { el.hidden = true; saved = null; });
