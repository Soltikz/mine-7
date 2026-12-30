import { Color3 } from "@babylonjs/core";
import { state } from "../core/GameState.ts";
import { bus } from "../core/EventBus.ts";
import { UPGRADES } from "./Upgrades.ts";
import { status } from "../ui/UpgradeModal.ts";
import { bookMesh } from "../scene/EnvironmentBuilder.ts";
import { highlight } from "../scene/MineScene.ts";
import { notice } from "../ui/Notice.ts";
import { think } from "../ui/Thoughts.ts";

/* Pousser à s'équiper : piocher toujours avec les mêmes outils devient vite répétitif.
   Dès qu'on a assez de roubles pour une réquisition, le registre rouge du bureau s'illumine,
   et de temps en temps (au plus toutes les 2 minutes) un message rappelle ce qu'on peut acheter. */

const book = [bookMesh, ...bookMesh.getChildMeshes()];
let lit = false;
let checkT = 0;
let remindT = 60;            // premier rappel au plus tôt une minute après le tutoriel

/** Appelé à chaque image pendant la partie. */
export function updateNudge(dt: number): void {
    checkT -= dt; remindT -= dt;
    if (checkT > 0) return;
    checkT = 1;                                              // une vérification par seconde suffit
    // (pendant une fin ou le tutoriel : le registre ne s'illumine pas)
    const quiet = state.ending || state.tutoStep < 99;
    // achat possible le plus cher (le plus utile, en général)
    const can = quiet ? undefined : UPGRADES.filter(u => status(u).can).sort((a, b) => status(b).cost - status(a).cost)[0];
    if (!!can !== lit) {
        lit = !!can;
        for (const m of book) { if (lit) highlight.addMesh(m as never, new Color3(1, 0.3, 0.2)); else highlight.removeMesh(m as never); }
    }
    if (can && remindT <= 0) {
        remindT = 300;                        // rappel au plus toutes les 5 minutes (le registre brille déjà)
        notice("Le registre vous attend", `Vous avez de quoi réquisitionner « ${can.name} » (${status(can).cost} ₽). Cliquez sur le registre rouge du bureau.`, "info", 5);
        think("upgrade");
    }
}
// juste après un achat, on laisse tranquille un moment
bus.on("UPGRADED", () => { remindT = 120; });
// une fin commence : le registre s'éteint (la boucle du jeu ne tourne plus pendant les cinématiques)
bus.on("ENDING", () => { lit = false; for (const m of book) highlight.removeMesh(m as never); });
