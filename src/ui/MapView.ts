import { state } from "../core/GameState.ts";
import { MINE, RAIL_Z } from "../scene/Layout.ts";
import { canBlast, zoneOpen, ZONES } from "../scene/Zones.ts";
import { charPos, charYaw } from "../scene/Character.ts";
import { EXTR_X, X_LOAD } from "../scene/EnvironmentBuilder.ts";

/* Carte de la mine (touche M) : un plan vu de dessus, dessiné au canvas sur une feuille crème.
   - les galeries ouvertes sont claires, celles encore fermées par un éboulis sont sombres et hachurées ;
   - chaque éboulis qu'on peut faire sauter est marqué d'une caisse de dynamite rouge qui clignote
     (gris avec un cadenas s'il faut d'abord ouvrir la galerie d'avant) ;
   - les repères : bureau, convoi à quai, trémie, extracteur, sortie, et le mineur (flèche rouge = où il regarde).
   Le jeu continue pendant qu'on regarde la carte ; M ou Échap la referme. */

const wrap = document.createElement("div");
wrap.id = "mineMap";
wrap.hidden = true;
wrap.innerHTML = `<div class="m-sheet"><div class="m-head"><b>Carte de la mine n°7</b><span>M ou Échap pour fermer</span></div>
<canvas width="980" height="490"></canvas><div class="m-legend"></div></div>`;
document.body.appendChild(wrap);
const cv = wrap.querySelector("canvas") as HTMLCanvasElement;
const ctx = cv.getContext("2d")!;
const legend = wrap.querySelector(".m-legend") as HTMLElement;

// passage des coordonnées du jeu (x, z) aux pixels du canvas : x vers la droite, z vers le haut
const PAD = 30;
const SX = (cv.width - 2 * PAD) / (MINE.x1 + 6 - MINE.x0);      // (+6 m à droite : la sortie)
const SZ = (cv.height - 2 * PAD) / (MINE.z1 - MINE.z0);
const S = Math.min(SX, SZ);
const px = (x: number) => PAD + (x - MINE.x0) * S;
const pz = (z: number) => cv.height - PAD - (z - MINE.z0) * S;

let open = false;
export const mapOpen = (): boolean => open;
/** Ouvre ou ferme la carte. */
export function toggleMap(force?: boolean): void {
    open = force ?? !open;
    wrap.hidden = !open;
    if (open) requestAnimationFrame(draw);
}

/** Petit texte centré. */
function label(text: string, x: number, y: number, size = 15, color = "#2a1d14", bold = true): void {
    ctx.font = `${bold ? "bold " : ""}${size}px Georgia, serif`;
    ctx.fillStyle = color; ctx.textAlign = "center"; ctx.fillText(text, x, y);
}
/** Repère : un rond de couleur avec son nom dessous. */
function mark(x: number, z: number, color: string, name: string): void {
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(px(x), pz(z), 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#1a1714"; ctx.lineWidth = 2; ctx.stroke();
    label(name, px(x), pz(z) + 22, 13);
}
/** Caisse de dynamite (trois bâtons rouges) ; « on » : on peut faire sauter, sinon grisée avec un cadenas. */
function dynamite(x: number, y: number, on: boolean, t: number): void {
    const k = on ? 1 + 0.12 * Math.sin(t * 6) : 1;
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
    if (on) { ctx.fillStyle = "rgba(220,40,20,.25)"; ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = on ? "#c0281c" : "#8a8580";
    for (const dx of [-9, 0, 9]) ctx.fillRect(dx - 4, -12, 8, 24);
    ctx.fillStyle = "#1a1714"; ctx.fillRect(-14, -2, 28, 4);
    if (!on) { ctx.strokeStyle = "#1a1714"; ctx.lineWidth = 3; ctx.strokeRect(-6, 13, 12, 9); ctx.beginPath(); ctx.arc(0, 13, 4, Math.PI, 0); ctx.stroke(); }
    ctx.restore();
}

function draw(now: number): void {
    if (!open) return;
    const t = now / 1000;
    ctx.fillStyle = "#e6d9b4"; ctx.fillRect(0, 0, cv.width, cv.height);
    // galeries
    for (const z of ZONES) {
        const r = z.rect, x = px(r.x0), y = pz(r.z1), w = (r.x1 - r.x0) * S, h = (r.z1 - r.z0) * S;
        const isOpen = zoneOpen(z.id);
        ctx.fillStyle = isOpen ? "#c9a878" : "#4a423a";
        ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
        if (!isOpen) {
            // hachures : la galerie est encore fermée
            ctx.save(); ctx.beginPath(); ctx.rect(x + 3, y + 3, w - 6, h - 6); ctx.clip();
            ctx.strokeStyle = "rgba(0,0,0,.35)"; ctx.lineWidth = 3;
            for (let k = -h; k < w; k += 16) { ctx.beginPath(); ctx.moveTo(x + k, y + h); ctx.lineTo(x + k + h, y); ctx.stroke(); }
            ctx.restore();
        }
        label(isOpen ? z.name : z.name + " (fermée)", x + w / 2, y + 24, 15, isOpen ? "#2a1d14" : "#e6d9b4");
    }
    // la voie du convoi, jusqu'à la sortie
    ctx.strokeStyle = "#3a2a1c"; ctx.lineWidth = 4; ctx.setLineDash([10, 6]);
    ctx.beginPath(); ctx.moveTo(px(EXTR_X + 1), pz(RAIL_Z)); ctx.lineTo(px(MINE.x1 + 5), pz(RAIL_Z)); ctx.stroke();
    ctx.setLineDash([]);
    label("SORTIE →", px(MINE.x1 + 3), pz(RAIL_Z) - 12, 13);
    // repères
    mark(0.6, -2.7, "#b3261e", "Bureau (registre)");
    mark(X_LOAD - 2, RAIL_Z, "#e0b020", "Convoi à quai");
    if (ZONES.some(z => z.id > 0 && zoneOpen(z.id))) mark(-7.05, -1.2, "#8a8580", "Trémie");
    mark(EXTR_X, RAIL_Z, "#5a7a50", "Extracteur");
    // éboulis : où poser la dynamite
    const ready: string[] = [];
    for (const z of ZONES) {
        if (!z.plug || zoneOpen(z.id)) continue;
        const ok = canBlast(z.id);
        dynamite(px(z.plug.x), pz(z.plug.z), ok && state.dynamite > 0, t);
        if (ok) ready.push(z.name);
    }
    // le mineur : rond rouge et flèche dans la direction où il regarde
    const p = charPos(), a = charYaw();
    const cx = px(p.x), cy = pz(p.z);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a + Math.PI);
    ctx.fillStyle = "#d42a1a"; ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(9, -8); ctx.lineTo(-9, -8); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
    label("Vous", cx, cy - 16, 13, "#d42a1a");
    // légende sous la carte
    const n = state.dynamite;
    legend.innerHTML = ready.length
        ? (n > 0
            ? `<b>${n} caisse${n > 1 ? "s" : ""} de dynamite.</b> Les caisses rouges qui clignotent montrent les éboulis à faire sauter : ${ready.join(", ")}. Allez-y et cliquez sur le panneau vert.`
            : `<b>Pas de dynamite.</b> Livrez du minerai : le Parti en enverra. Éboulis à ouvrir ensuite : ${ready.join(", ")}.`)
        : (ZONES.every(z => zoneOpen(z.id)) ? "Toutes les galeries sont ouvertes." : "Ouvrez d'abord les galeries voisines (cadenas gris).");
    requestAnimationFrame(draw);
}
