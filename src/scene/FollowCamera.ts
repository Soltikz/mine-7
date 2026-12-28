import { camera, canvas } from "./MineScene.ts";
import { charPos } from "./Character.ts";
import { openInside } from "./Zones.ts";
import { bus } from "../core/EventBus.ts";

/* Caméra à la 3e personne : elle suit le mineur et reste dans la galerie. */
/* La caméra se tourne en glissant la souris (clic maintenu) et se rapproche à la molette. */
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

export function updateCamera(dt: number): void {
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
