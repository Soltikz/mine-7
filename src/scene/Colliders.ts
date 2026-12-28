import { Mesh, Vector3 } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { floorHeight } from "./Cave.ts";
import { nodes } from "./Nodes.ts";
import { convoyCars } from "./CartController.ts";

/* Collisions du mineur avec le décor (bois, pierre, caisses, tonneaux…).
   Le mineur se déplace sur le sol : on travaille donc « vu de dessus », en 2D (plan x / z).
   Chaque objet solide devient une forme au sol :
   - un cercle pour ce qui est rond ou petit (poteaux, tonneaux, colonnes, stalagmites, rochers, gisements) ;
   - un rectangle orienté pour ce qui est anguleux (caisses, wagonnet cassé).
   Le mineur est lui-même un cercle de rayon PLAYER_R : s'il entre dans une forme, on le repousse juste au bord.
   Comme on ne le repousse que perpendiculairement au bord, il glisse le long de l'obstacle au lieu de s'y coller. */

export const PLAYER_R = 0.3;

interface Circle { kind: "circle"; x: number; z: number; r: number; active?: () => boolean }
interface Box { kind: "box"; x: number; z: number; ax: [number, number]; az: [number, number]; hx: number; hz: number }
type Shape = Circle | Box;

let shapes: Shape[] | null = null;

/** Objets ronds (ou assez fins pour qu'un cercle suffise), reconnus par le nom de leur maillage. */
const ROUND = new Set(["beamP", "sidePost", "doorPost", "pole", "barrel", "column", "spike", "lump", "stop"]);
/** Objets anguleux : on garde leur rectangle orienté. */
const BOXY = new Set(["crate", "w"]);

/** Vrai si le maillage touche le sol et dépasse assez pour gêner la marche (ni plafond, ni caillou). */
function standsOnFloor(m: Mesh, minY: number, maxY: number, cx: number, cz: number): boolean {
    const fl = floorHeight(cx, cz);
    return minY < fl + 0.6 && maxY > fl + 0.3 && !m.name.startsWith("pebble");
}

/** Relève une fois pour toutes les formes au sol des objets solides de la scène. */
function build(): Shape[] {
    const out: Shape[] = [];
    for (const m of scene.meshes) {
        if (!(m instanceof Mesh) || !m.isEnabled() || !m.isVisible) continue;
        const round = ROUND.has(m.name), boxy = BOXY.has(m.name);
        if (!round && !boxy) continue;
        // les rochers des gisements et les débris d'explosion sont gérés à part (ou ignorés)
        if (m.name === "lump" && m.parent?.name !== "caveDeco") continue;
        // certains maillages ont été déformés après création : on recalcule leur boîte englobante
        m.refreshBoundingInfo();
        m.computeWorldMatrix(true);
        const bb = m.getBoundingInfo().boundingBox;
        const c = bb.centerWorld, mn = bb.minimumWorld, mx = bb.maximumWorld;
        if (!standsOnFloor(m, mn.y, mx.y, c.x, c.z)) continue;
        if (round) {
            // rayon : moyenne des demi-largeurs, un peu réduite pour les formes irrégulières (rochers, colonnes)
            const half = ((mx.x - mn.x) + (mx.z - mn.z)) / 4;
            const k = m.name === "lump" || m.name === "column" || m.name === "spike" ? 0.75 : 1;
            out.push({ kind: "circle", x: c.x, z: c.z, r: Math.max(0.12, half * k) });
        } else {
            // rectangle orienté : axes locaux x et z du maillage, projetés sur le sol
            const W = m.getWorldMatrix();
            const ex = Vector3.TransformNormal(new Vector3(1, 0, 0), W), ez = Vector3.TransformNormal(new Vector3(0, 0, 1), W);
            const lx = Math.hypot(ex.x, ex.z), lz = Math.hypot(ez.x, ez.z);
            const ext = bb.extendSize;   // demi-dimensions dans le repère du maillage
            out.push({ kind: "box", x: c.x, z: c.z, ax: [ex.x / lx, ex.z / lx], az: [ez.x / lz, ez.z / lz], hx: ext.x * lx, hz: ext.z * lz });
        }
    }
    // gisements de minerai : leur socle de roche bloque tant que la zone est ouverte (racine affichée)
    for (const n of nodes) out.push({ kind: "circle", x: n.pos.x, z: n.pos.z, r: 0.75, active: () => n.root.isEnabled() });
    return out;
}

/** Demi-longueur et demi-largeur d'une voiture du convoi (caisse + roues), en mètres. */
const CAR_HX = 0.95, CAR_HZ = 0.62;
/** Rectangles des wagons, recalculés à chaque appel puisque le convoi roule.
    Une voiture tournée de ry autour de l'axe vertical a son axe x local en (cos ry, -sin ry) au sol. */
function carShapes(): Box[] {
    return convoyCars().map(c => ({
        kind: "box", x: c.x, z: c.z,
        ax: [Math.cos(c.ry), -Math.sin(c.ry)], az: [Math.sin(c.ry), Math.cos(c.ry)], hx: CAR_HX, hz: CAR_HZ,
    }));
}

/** Repousse un cercle (x, z, rayon r) hors de tous les obstacles (décor fixe + wagons). Renvoie la position corrigée. */
export function pushOut(x: number, z: number, r = PLAYER_R): [number, number] {
    shapes ??= build();
    const all: Shape[] = [...shapes, ...carShapes()];
    // deux passes : utile quand deux obstacles proches se renvoient le mineur
    for (let pass = 0; pass < 2; pass++) {
        for (const s of all) {
            if (s.kind === "circle" && s.active && !s.active()) continue;
            if (s.kind === "circle") {
                const dx = x - s.x, dz = z - s.z, min = s.r + r;
                const d2 = dx * dx + dz * dz;
                if (d2 >= min * min) continue;
                const d = Math.sqrt(d2) || 1e-4;
                x = s.x + (dx / d) * min; z = s.z + (dz / d) * min;
            } else {
                // coordonnées du mineur dans le repère du rectangle
                const dx = x - s.x, dz = z - s.z;
                const u = dx * s.ax[0] + dz * s.ax[1], v = dx * s.az[0] + dz * s.az[1];
                // point du rectangle le plus proche du mineur
                const cu = Math.max(-s.hx, Math.min(s.hx, u)), cv = Math.max(-s.hz, Math.min(s.hz, v));
                let nu = u - cu, nv = v - cv;
                const d = Math.hypot(nu, nv);
                if (d >= r) continue;
                let pu: number, pv: number;
                if (d > 1e-4) {
                    // dehors mais trop près : on recule le long de la normale
                    pu = cu + (nu / d) * r; pv = cv + (nv / d) * r;
                } else {
                    // centre à l'intérieur : on sort par le côté le plus proche
                    const gaps = [s.hx - u, s.hx + u, s.hz - v, s.hz + v];
                    const g = Math.min(...gaps);
                    pu = u; pv = v;
                    if (g === gaps[0]) pu = s.hx + r; else if (g === gaps[1]) pu = -s.hx - r;
                    else if (g === gaps[2]) pv = s.hz + r; else pv = -s.hz - r;
                    nu = nv = 0;
                }
                x = s.x + pu * s.ax[0] + pv * s.az[0];
                z = s.z + pu * s.ax[1] + pv * s.az[1];
            }
        }
    }
    return [x, z];
}

/** Liste des obstacles relevés (outil de mise au point, depuis la console). */
export const colliderShapes = () => (shapes ??= build());
/** Nombre d'obstacles relevés (outil de mise au point). */
export const colliderCount = () => (shapes ??= build()).length;
