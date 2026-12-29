import { voiceKey, type Who } from "../data/VoiceLines.ts";

/* Lecture des voix : chaque réplique a son fichier voices/<clé>.mp3 (fabriqué par tools/voices.mjs,
   voir data/VoiceLines.ts). On utilise un simple élément <audio>, qui fonctionne aussi quand le jeu
   est ouvert directement depuis le dossier build (adresse file://).
   Une seule voix à la fois : une nouvelle réplique coupe la précédente. Si le fichier n'existe pas
   (texte modifié sans relancer le script), on n'entend rien, et le jeu continue normalement. */

let cur: HTMLAudioElement | null = null;
let volume = 1;

/** Lit une réplique. who : le personnage qui parle (choisit la voix) ; vol : volume de cette réplique (0 à 1). */
export function speak(who: Who, text: string, vol = 1): void {
    stopVoice();
    if (!text || volume <= 0) return;
    const a = new Audio(`voices/${voiceKey(who, text)}.mp3`);
    a.volume = volume * vol;
    a.addEventListener("error", () => { if (cur === a) cur = null; });
    a.play().catch(() => { if (cur === a) cur = null; });
    cur = a;
}
/** Une voix est en train de parler. */
export const speaking = (): boolean => !!cur && !cur.ended && !(cur.paused && cur.currentTime > 0) && cur.error === null;
/** Coupe la voix en cours. */
export function stopVoice(): void {
    if (!cur) return;
    cur.pause();
    cur = null;
}
/** Volume des voix (0 à 1). */
export function setVoiceVolume(v: number): void { volume = v; if (cur) cur.volume = v; }
