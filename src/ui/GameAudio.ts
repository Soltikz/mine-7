import { bus } from "../core/EventBus.ts";
import { state } from "../core/GameState.ts";
import { charPos } from "../scene/Character.ts";
import { kick } from "../scene/FollowCamera.ts";
import * as snd from "./IntroSound.ts";

/* Sons pendant la partie. Les sons eux-mêmes sont fabriqués dans IntroSound.ts ; ici on les déclenche :
   - sur les événements du jeu (levier, convoi, paie, achat, explosion…) ;
   - à chaque image (updateAudio) : bruits de pas quand le mineur marche, et ambiance de la mine
     (vent continu, gouttes d'eau et grincements de bois à des moments au hasard).
   Les coups de pioche, le minerai versé et le papier sont déclenchés directement dans main.ts et les fenêtres. */

/* ---------- événements du jeu ---------- */
bus.on("TRIGGER_DISPATCH", () => { snd.clunk(); setTimeout(() => snd.rumble(3.2), 350); });   // levier, puis le convoi part
bus.on("TRIGGER_FETCH", () => snd.rumble(2.5));        // convoi automatique qui va chercher le minerai à l'extracteur
bus.on("CART_READY", () => snd.clunk());               // le convoi est revenu à quai
bus.on("WAGON_DERAILED", () => { snd.crash(); kick(0.7); setTimeout(() => snd.pebbles(), 500); });   // un wagon sort des rails
bus.on("DELIVERED", () => snd.coin());                 // paie de la livraison
bus.on("UPGRADED", () => snd.stamp());                 // réquisition tamponnée
bus.on("DYNAMITE_SENT", () => snd.clunk());            // caisse de dynamite posée
bus.on("BLAST", () => { snd.boom(); setTimeout(() => snd.pebbles(), 700); });
bus.on("ZONE_OPENED", () => setTimeout(() => snd.rumble(1.6), 400));

/* ---------- à chaque image ---------- */
let lastX = 0, lastZ = 0, walked = 0;     // distance parcourue depuis le dernier pas
let nextAmb = 4;                          // temps avant le prochain bruit d'ambiance

/** Appelé à chaque image pendant la partie (pas pendant le menu ni la cinématique). */
export function updateAudio(dt: number): void {
    // vent de fond, plus discret que dans la cinématique (relancé après elle)
    if (!snd.windRunning()) snd.windStart(0.035);
    // pas : un bruit tous les 0,9 m parcourus à pied
    const p = charPos();
    const d = Math.hypot(p.x - lastX, p.z - lastZ);
    lastX = p.x; lastZ = p.z;
    if (!state.riding && d < 1) {         // (d < 1 : on ignore les téléportations, par exemple la descente du wagon)
        walked += d;
        if (walked > 0.9) { walked = 0; snd.step(); }
    }
    // ambiance : une goutte d'eau (le plus souvent) ou un étai qui grince, toutes les 3 à 9 secondes
    nextAmb -= dt;
    if (nextAmb <= 0) {
        nextAmb = 3 + Math.random() * 6;
        if (Math.random() < 0.7) snd.drip(); else snd.creak();
    }
}
