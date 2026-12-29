import { bus } from "../core/EventBus.ts";
import { state } from "../core/GameState.ts";
import { notice } from "../ui/Notice.ts";

/* Accidents de la mine : de temps en temps, un wagon déraille au retour du convoi, ou l'extracteur tombe en panne.
   Il faut alors aller réparer soi-même (quelques clics sur le wagon ou sur la machine) :
   - wagon déraillé : le levier refuse de partir tant qu'il n'est pas remis sur les rails ;
   - extracteur en panne : il ne produit plus rien (et la benne n'a plus rien à apporter).
   Les accidents n'arrivent qu'après le tutoriel, jamais deux à la suite (au moins CALM secondes entre deux). */

const CALM = 200;                 // temps minimal entre deux accidents
const REPAIR_WAGON = 3;           // coups pour remettre un wagon sur les rails
const REPAIR_MACHINE = 4;         // coups pour réparer l'extracteur
let calm = 240;                   // le premier accident n'arrive pas avant 4 minutes de jeu
let machineT = 300 + Math.random() * 120;   // prochaine panne de l'extracteur

/** Les accidents peuvent-ils arriver maintenant ? (tutoriel fini, pas de fin en cours, calme écoulé) */
const allowed = (): boolean => !state.ending && state.tutoStep >= 99 && calm <= 0;

/** Appelé à chaque image pendant la partie (pas pendant les pauses, le registre ou les lettres). */
export function updateAccidents(dt: number): void {
    if (calm > 0) calm -= dt;
    // panne de l'extracteur : seulement s'il est installé et en marche
    if (state.lv.drill > 0 && state.machineBroken === 0) {
        machineT -= dt;
        if (machineT <= 0 && allowed()) {
            state.machineBroken = REPAIR_MACHINE;
            calm = CALM; machineT = 300 + Math.random() * 180;
            bus.emit("MACHINE_BROKEN");
            notice("L'extracteur est en panne !", "Il ne produit plus rien. Allez au fond de la galerie et cliquez sur la machine pour la réparer.", "warn", 6);
        }
    }
}

/* Déraillement : quand le convoi rentre à quai, il y a une chance qu'un wagon sorte des rails. */
bus.on("CART_READY", () => {
    if (!allowed() || state.wagonDerailed > 0 || Math.random() > 0.3) return;
    state.wagonDerailed = REPAIR_WAGON;
    calm = CALM;
    bus.emit("WAGON_DERAILED");
    notice("Un wagon a déraillé !", "Le convoi ne peut pas repartir. Cliquez plusieurs fois sur le wagon pour le remettre sur les rails.", "warn", 6);
});

/** Un coup de réparation sur le wagon. Renvoie vrai s'il y avait quelque chose à réparer. */
export function fixDerail(): boolean {
    if (state.wagonDerailed <= 0) return false;
    state.wagonDerailed--;
    if (state.wagonDerailed === 0) { notice("Wagon remis sur les rails", "Le convoi peut repartir.", "info", 3); bus.emit("WAGON_FIXED"); }
    return true;
}
/** Un coup de réparation sur l'extracteur. Renvoie vrai s'il y avait quelque chose à réparer. */
export function fixMachine(): boolean {
    if (state.machineBroken <= 0) return false;
    state.machineBroken--;
    if (state.machineBroken === 0) { notice("Extracteur réparé", "La machine repart.", "info", 3); bus.emit("MACHINE_FIXED"); }
    return true;
}

bus.on("RESET", () => { calm = 240; machineT = 300 + Math.random() * 120; });
