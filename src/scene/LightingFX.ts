import { Color3, type StandardMaterial } from "@babylonjs/core";
import { beacon, bulb, scene } from "./MineScene.ts";

/* Baisse de tension (voir MineLife.ts) : 1 = normal, plus petit = lumière qui faiblit. */
let power = 1;
/** Règle la tension du réseau électrique de la mine (appelé chaque image par main.ts). */
export function setPower(p: number): void { power = p; }
const glassBase = new Color3(1, 0.62, 0.28);   // couleur d'origine du verre des lanternes

let alert = false;
let alertLevel = 0;

/** Active ou coupe le gyrophare du portail. */
export function setAlert(on: boolean): void { alert = on; }

/** Scintillement de l'ampoule (sinus + micro-bruit) et pulsation du gyrophare. */
export function updateLights(t: number, dt: number): void {
    const n = Math.sin(t * 9.1) * 0.5 + Math.sin(t * 23.7 + 1.3) * 0.3 + (Math.random() - 0.5) * 0.4;
    bulb.intensity = 2.4 * power * (1 + n * 0.09 + Math.sin(t * 1.7) * 0.03);
    // le verre de toutes les lanternes partage le même matériau : elles baissent ensemble
    const glass = scene.getMaterialByName("lampGlass") as StandardMaterial | null;
    if (glass) glass.emissiveColor.copyFrom(glassBase).scaleInPlace(power);
    alertLevel += ((alert ? 1 : 0) - alertLevel) * Math.min(1, dt * 12);
    const pulse = 0.5 + 0.5 * Math.sin(t * 16);
    beacon.intensity = alertLevel * (2 + 9 * pulse);
    // le faisceau tourne légèrement comme un gyrophare
    beacon.direction.x = 0.1 + Math.sin(t * 8) * 0.55 * alertLevel;
    beacon.direction.z = 0.35 + Math.cos(t * 8) * 0.3 * alertLevel;
}
