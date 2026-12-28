import { Matrix, Vector3 } from "@babylonjs/core";
import { camera, engine, scene } from "../scene/MineScene.ts";

/* Petits textes qui s'envolent (« +2 » au-dessus d'un gisement, « +18 ₽ » près de l'argent).
   Le point 3D est projeté sur l'écran au moment du coup ; le texte monte puis s'efface grâce à une animation CSS. */

/** Fait s'envoler « text » depuis le point 3D « at ». cls : style CSS en plus (couleur), par exemple "ore". */
export function floatAt(at: Vector3, text: string, cls = ""): void {
    const w = engine.getRenderWidth(), h = engine.getRenderHeight();
    const p = Vector3.Project(at, Matrix.Identity(), scene.getTransformMatrix(), camera.viewport.toGlobal(w, h));
    if (p.z < 0 || p.z > 1) return;                  // point derrière la caméra : rien à afficher
    // l'image peut être rendue à une autre résolution que sa taille à l'écran : on ramène en pixels CSS
    const r = engine.getRenderingCanvas()!.getBoundingClientRect();
    floatScreen(r.left + p.x * r.width / w, r.top + p.y * r.height / h, text, cls);
}
/** Même chose depuis une position à l'écran (en pixels). */
export function floatScreen(x: number, y: number, text: string, cls = ""): void {
    const el = document.createElement("div");
    el.className = "float " + cls;
    el.textContent = text;
    el.style.left = x + "px";
    el.style.top = y + "px";
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1100);             // durée de l'animation CSS « floatUp »
}
