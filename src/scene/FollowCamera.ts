import { camera, canvas } from "./MineScene.ts";
import { charInput, charPos, charYaw } from "./Character.ts";
import { state } from "../core/GameState.ts";
import { openInside } from "./Zones.ts";
import { bus } from "../core/EventBus.ts";

/* Caméra à la 3e personne : elle suit le mineur et reste dans la galerie. */
/* De base, elle se replace toute seule derrière le dos du mineur quand il marche.
   On peut quand même la tourner en glissant la souris (clic maintenu) et la rapprocher à la molette :
   après un mouvement de souris, elle laisse le joueur regarder où il veut pendant 2,5 s avant de revenir. */
let manualT = 0;                       // temps restant pendant lequel la caméra garde l'angle choisi à la souris
canvas.addEventListener("pointermove", (e) => { if (e.buttons && (Math.abs(e.movementX) + Math.abs(e.movementY)) > 1) manualT = 2.5; });
let desired = 6.2;
canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    desired = Math.max(2.5, Math.min(9, desired + e.deltaY * 0.004));
}, { passive: false });
let shake = 0;
bus.on("BLAST", () => { shake = 1; });
/** Petite secousse (coup de pioche…) ; a = force entre 0 et 1. */
export function kick(a: number): void { shake = Math.max(shake, a); }

function inside(x: number, y: number, z: number): boolean {
    return openInside(x, z) && y < 4.8 && y > 0.9;
}

/** Distance que la caméra du jeu prendra derrière ce point, avec ces angles (raccourcie si un mur la gênerait).
    Sert aussi à la fin de la cinématique, pour arriver exactement à la place de la caméra du jeu, sans à-coup. */
export function clampedRadius(tx: number, ty: number, tz: number, alpha: number, beta: number): number {
    const sb = Math.sin(beta), cb = Math.cos(beta);
    let r = desired;
    for (; r > 2; r -= 0.25) {
        if (inside(tx + Math.cos(alpha) * sb * r, ty + cb * r, tz + Math.sin(alpha) * sb * r)) break;
    }
    return r;
}

/** Distance libre (jusqu'à max) entre ce point et un mur, dans la direction donnée par les angles alpha / beta.
    On avance par pas de 0,2 m depuis le point regardé : on s'arrête au premier pas qui sort de la galerie,
    pour que la caméra ne passe jamais derrière un mur (utilisé par la présentation des achats). */
export function freeRadius(tx: number, ty: number, tz: number, alpha: number, beta: number, max: number): number {
    const sb = Math.sin(beta), cb = Math.cos(beta);
    let r = 0.4;
    for (; r < max; r += 0.2) {
        if (!inside(tx + Math.cos(alpha) * sb * r, ty + cb * r, tz + Math.sin(alpha) * sb * r)) return Math.max(0.4, r - 0.45);
    }
    return max;
}

/** Ramène doucement la caméra derrière le dos du mineur (sauf juste après un mouvement de souris). */
function followBehind(dt: number): void {
    manualT = Math.max(0, manualT - dt);
    if (manualT > 0 || state.riding) return;
    const { ix, iz } = charInput();
    // on ne recentre pas quand le joueur recule (la caméra ferait demi-tour devant lui)
    if ((ix === 0 && iz === 0) || iz < 0) return;
    // la caméra (ArcRotate) est placée à l'angle alpha autour de la cible ; derrière le mineur,
    // c'est l'opposé de la direction où il regarde (sin yaw, cos yaw)
    const yaw = charYaw();
    const want = Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
    let d = want - camera.alpha;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    // en marche avant on suit vite ; en tournant (gauche/droite seules) on suit plus lentement, pour garder le contrôle
    camera.alpha += d * Math.min(1, dt * (iz > 0 ? 2.4 : 1.2));
}

export function updateCamera(dt: number): void {
    followBehind(dt);
    const p = charPos();
    const k = Math.min(1, dt * 8);
    camera.target.x += (p.x - camera.target.x) * k;
    camera.target.y += (p.y + 1.55 - camera.target.y) * k;
    camera.target.z += (p.z - camera.target.z) * k;
    // ne pas sortir de la galerie : on rapproche la caméra si un mur la bloquerait
    const sb = Math.sin(camera.beta), cb = Math.cos(camera.beta);
    let r = desired;
    for (; r > camera.lowerRadiusLimit!; r -= 0.25) {
        const x = camera.target.x + Math.cos(camera.alpha) * sb * r;
        const y = camera.target.y + cb * r;
        const z = camera.target.z + Math.sin(camera.alpha) * sb * r;
        if (inside(x, y, z)) break;
    }
    camera.radius += (r - camera.radius) * Math.min(1, dt * 10);
    if (shake > 0.01) {
        camera.target.x += (Math.random() - 0.5) * 0.5 * shake;
        camera.target.y += (Math.random() - 0.5) * 0.5 * shake;
        camera.target.z += (Math.random() - 0.5) * 0.5 * shake;
        shake *= Math.max(0, 1 - dt * 2.2);
    }
}
