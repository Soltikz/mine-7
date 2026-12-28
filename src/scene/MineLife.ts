import { Color4, ParticleSystem, Vector3 } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { dotTex } from "./EnvironmentBuilder.ts";
import { ceilingHeight, floorHeight } from "./Cave.ts";
import { charPos } from "./Character.ts";
import { kick } from "./FollowCamera.ts";
import { creak, pebbles, rumble } from "../ui/IntroSound.ts";

/* La mine qui « vit » autour du joueur, pour qu'elle ne paraisse pas figée :
   - des lanternes qui baissent un instant (le groupe électrogène tousse) ;
   - un filet de poussière qui tombe du plafond près du mineur, de temps en temps ;
   - plus rarement, une petite secousse du terrain : la caméra tremble, plusieurs filets de poussière, des cailloux. */

/* ---------- filet de poussière ---------- */
const trickle = new ParticleSystem("ceilingDust", 200, scene);
trickle.particleTexture = dotTex;
trickle.emitter = Vector3.Zero();
trickle.minEmitBox = new Vector3(-0.15, 0, -0.15); trickle.maxEmitBox = new Vector3(0.15, 0, 0.15);
trickle.color1 = new Color4(0.62, 0.55, 0.45, 0.55); trickle.color2 = new Color4(0.45, 0.4, 0.34, 0.4);
trickle.colorDead = new Color4(0.4, 0.36, 0.3, 0);
trickle.minSize = 0.03; trickle.maxSize = 0.09;
trickle.minLifeTime = 0.9; trickle.maxLifeTime = 1.6;
trickle.emitRate = 0;
trickle.gravity = new Vector3(0, -4, 0);
trickle.direction1 = new Vector3(-0.1, -0.2, -0.1); trickle.direction2 = new Vector3(0.1, 0, 0.1);
trickle.minEmitPower = 0.2; trickle.maxEmitPower = 0.6;
trickle.blendMode = ParticleSystem.BLENDMODE_STANDARD;
trickle.start();

/** Fait tomber « n » grains de poussière du plafond, à une distance de 1,5 à 4 m du mineur. */
function dustNear(n: number): void {
    const p = charPos();
    const a = Math.random() * Math.PI * 2, r = 1.5 + Math.random() * 2.5;
    const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    // plafond trop haut ou trop bas à cet endroit (hors de la mine) : on renonce
    const y = ceilingHeight(x, z) - 0.1;
    if (!(y > floorHeight(x, z) + 1.5) || y > 8) return;
    trickle.emitter = new Vector3(x, y, z);
    trickle.manualEmitCount = n;
}

/* ---------- minuteries des événements ---------- */
let nextDust = 8;            // prochain filet de poussière
let nextTremor = 150;        // prochaine secousse (2 à 4 minutes)
let brown = 0;               // baisse de tension en cours (secondes restantes)
let nextBrown = 25;          // prochaine baisse de tension
let tremorSteps: number[] = [];   // filets de poussière programmés pendant une secousse

/** Appelé à chaque image pendant la partie. Renvoie le facteur de luminosité des lanternes (1 = normal). */
export function updateMineLife(dt: number): number {
    nextDust -= dt;
    if (nextDust <= 0) { nextDust = 10 + Math.random() * 15; dustNear(40); if (Math.random() < 0.4) pebbles(); }

    nextTremor -= dt;
    if (nextTremor <= 0) {
        nextTremor = 120 + Math.random() * 120;
        kick(0.35);
        rumble(1.8);
        setTimeout(() => creak(), 500);
        tremorSteps = [0.1, 0.5, 0.9, 1.4];
    }
    // les filets de la secousse tombent les uns après les autres
    for (let i = tremorSteps.length - 1; i >= 0; i--) {
        tremorSteps[i] -= dt;
        if (tremorSteps[i] <= 0) { tremorSteps.splice(i, 1); dustNear(60); pebbles(); }
    }

    nextBrown -= dt;
    if (nextBrown <= 0) { nextBrown = 20 + Math.random() * 40; brown = 0.5 + Math.random() * 0.6; }
    if (brown > 0) {
        brown -= dt;
        // la lumière vacille vite pendant la baisse de tension
        return 0.45 + 0.35 * (Math.sin(brown * 47) > 0 ? 1 : 0);
    }
    return 1;
}
