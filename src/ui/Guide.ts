import { Matrix, Vector3 } from "@babylonjs/core";
import { bus } from "../core/EventBus.ts";
import { state } from "../core/GameState.ts";
import { floorHeight } from "../scene/Cave.ts";
import { charPos } from "../scene/Character.ts";
import { camera, engine, scene } from "../scene/MineScene.ts";
import { STOVE } from "../scene/StoryProps.ts";
import { canBlast, plugSpot, ZONES } from "../scene/Zones.ts";

/* Flèches de guidage : elles montrent à l'écran où aller, sans message à lire.
   - une lettre secrète sur soi → le poêle où la brûler ;
   - de la dynamite en stock → l'éboulis le plus proche qu'on peut faire sauter.
   Si l'endroit est dans l'image, le repère flotte au-dessus ; sinon il se colle au bord de l'écran et sa flèche
   indique de quel côté tourner. La distance est écrite en mètres. Tout près de l'objet, le repère disparaît.
   Pour ne pas gêner, il est bien visible au début (BRIGHT secondes), puis devient petit et transparent. */

const BRIGHT = 20, NEAR = 3;
interface Marker { el: HTMLElement; dist: HTMLElement; arrow: HTMLElement; bright: number; on: boolean; x: number; y: number }
function marker(kind: string, label: string, icon: string): Marker {
    const el = document.createElement("div");
    el.className = "guide " + kind;
    el.hidden = true;
    el.innerHTML = `<i></i><svg viewBox="0 0 24 24" width="26" height="26">${icon}</svg><b>${label}</b><span></span>`;
    document.body.appendChild(el);
    return { el, dist: el.querySelector("span")!, arrow: el.querySelector("i")!, bright: BRIGHT, on: false, x: 0, y: 0 };
}
// petits dessins : une flamme, et trois bâtons de dynamite avec leur mèche
const stove = marker("fire", "Brûler la lettre",
    `<path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9z" fill="#ff9a3c"/><path d="M12 12c1 2 3 3 3 5a3 3 0 0 1-6 0c0-2 2-3 3-5z" fill="#ffe08a"/>`);
const blast = marker("dyn", "Dynamite ici",
    `<path d="M4 8h4v13H4zM10 8h4v13h-4zM16 8h4v13h-4z" fill="#e0382a"/><path d="M3 13h18v3H3z" fill="#1a1714"/><path d="M12 8c0-4 3-5 6-5" stroke="#e8dcc0" stroke-width="1.6" fill="none"/><circle cx="19" cy="3" r="2" fill="#ffc040"/>`);

/** Place un repère sur le point « at » (ou le cache si at = null), sans recouvrir l'autre repère. */
function place(m: Marker, at: Vector3 | null, dt: number, other?: Marker): void {
    const p = charPos();
    const d = at ? Math.hypot(at.x - p.x, at.z - p.z) : 0;
    if (!at) { m.on = false; m.el.hidden = true; return; }
    if (!m.on) { m.on = true; m.bright = BRIGHT; }          // il vient d'apparaître : bien visible
    m.bright -= dt;
    if (d < NEAR) { m.el.hidden = true; return; }
    const r = engine.getRenderingCanvas()!.getBoundingClientRect();
    // zone où le repère peut se mettre (on laisse les bords aux compteurs et aux messages)
    const x0 = 70, x1 = r.width - 70, y0 = 130, y1 = r.height - 120, cx = r.width / 2, cy = (y0 + y1) / 2;
    const v = Vector3.TransformCoordinates(at, camera.getViewMatrix());       // vu de la caméra : x à droite, y en haut, z devant
    let x = 0, y = 0, seen = false;
    if (v.z > 0.1) {
        const w = engine.getRenderWidth(), h = engine.getRenderHeight();
        const s = Vector3.Project(at, Matrix.Identity(), scene.getTransformMatrix(), camera.viewport.toGlobal(w, h));
        x = s.x * r.width / w; y = s.y * r.height / h;
        seen = x > x0 && x < x1 && y > y0 && y < y1;
    }
    let ang = Math.PI / 2;                                    // flèche vers le bas : « c'est là »
    if (!seen) {
        // hors de l'image : on va du centre vers le bord, du côté de l'objet (derrière nous : vers le bas)
        const dx = v.x, dy = v.z > 0 ? -v.y : Math.abs(v.z);
        const k = Math.min((x1 - cx) / Math.max(1e-3, Math.abs(dx)), (y1 - cy) / Math.max(1e-3, Math.abs(dy)));
        x = cx + dx * k; y = cy + dy * k;
        ang = Math.atan2(dy, dx);
    }
    if (other && !other.el.hidden && Math.abs(x - other.x) < 110 && Math.abs(y - other.y) < 100) y = other.y + (other.y > cy ? -100 : 100);
    m.x = x; m.y = y;
    m.el.style.left = r.left + x + "px"; m.el.style.top = r.top + y + "px";
    m.arrow.style.transform = `rotate(${ang}rad) translateX(${seen ? 30 : 36}px)`;
    const txt = Math.round(d) + " m";
    if (m.dist.textContent !== txt) m.dist.textContent = txt;
    m.el.classList.toggle("calm", m.bright <= 0);
    m.el.hidden = false;
}

const at = (x: number, z: number, h: number): Vector3 => new Vector3(x, floorHeight(x, z) + h, z);
/** Éboulis ouvrable le plus proche du mineur. */
function nearestPlug(): Vector3 | null {
    const p = charPos();
    let best: Vector3 | null = null, bd = Infinity;
    for (const z of ZONES) {
        if (!z.plug || !canBlast(z.id)) continue;
        const { stand, look } = plugSpot(z.id);           // (stand : devant l'éboulis, au pied de la colonne de lumière)
        const d = Math.hypot(look[0] - p.x, look[1] - p.z);
        if (d < bd) { bd = d; best = at(stand[0], stand[1], 2.3); }
    }
    return best;
}
/** Cache les repères (menu, pause, cinématique, inspection…) ; ils reviennent au prochain updateGuide. */
export function hideGuide(): void { stove.el.hidden = blast.el.hidden = true; }
/** Appelé à chaque image pendant la partie, après la caméra. */
export function updateGuide(dt: number): void {
    if (state.tutoStep < 99 || state.riding) { hideGuide(); return; }
    place(stove, state.secretNote ? at(STOVE.x, STOVE.z, 1.7) : null, dt);
    place(blast, state.dynamite > 0 ? nearestPlug() : null, dt, stove);
}
// nouvelle caisse de dynamite : le repère redevient bien visible
bus.on("DYNAMITE_SENT", () => { blast.bright = BRIGHT; });
