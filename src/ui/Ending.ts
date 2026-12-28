import { bus } from "../core/EventBus.ts";
import { resetGame, state, type EndingId } from "../core/GameState.ts";

/* Écran de fin (provisoire : ces cartes seront remplacées par de courtes cinématiques, écrites plus tard).
   Les trois fins, chacune avec ses variantes, toutes liées à la famille :
   1. le Parti vous décore ; 2. l'opposition vous fait passer à l'Ouest ; 3. le Goulag. */
const box = document.getElementById("ending")!;
const TEXTS: Record<EndingId, [string, string]> = {
    hero: ["Héros du Travail socialiste",
        "4 octobre 1957. La radio annonce que le premier satellite artificiel tourne autour de la Terre. Le même jour, devant toute la brigade, on vous épingle l'étoile d'or. Nadia pleure de fierté au premier rang ; Micha ne vous lâche plus la main."],
    hero_bitter: ["Une étoile sur un bureau vide",
        "4 octobre 1957. Le Parti vous décore de l'étoile d'or de Héros du Travail socialiste. Personne de votre famille n'est venu. Le soir, vous posez la médaille sur le bureau, à côté d'une photo fissurée."],
    escape: ["De l'autre côté",
        "Dans la nuit, un camion bâché traverse la forêt avec Nadia, Macha et Micha serrés contre vous. Les papiers du réseau tiennent jusqu'à la frontière. Derrière vous, l'Oural s'efface dans la neige."],
    escape_alone: ["Destinataire inconnu",
        "Vous êtes passé à l'Ouest, seul. Chaque mois, vous écrivez à Nadia. Chaque mois, la lettre revient avec le même tampon : « Destinataire inconnu »."],
    goulag: ["Le retour au camp",
        "Votre dossier est devenu trop lourd. Un camion gris vous attend à l'aube devant le puits. Six ans après votre libération, vous retrouvez les barbelés. Votre famille ne recevra plus de nouvelles."],
    goulag_plan: ["Saboteur du Plan",
        "Le Plan n'a pas été rempli. Pour le Parti, un retard est une faute, et plusieurs retards sont un sabotage. Le procès dure dix minutes. Nadia apprend la sentence par le journal."],
    goulag_family: ["Dénoncé par les siens",
        "Micha a tout raconté à son maître d'école : vos silences, vos doutes, votre colère contre le Plan. Le Comité n'a eu qu'à venir vous chercher. Nadia n'a pas ouvert la porte."],
    goulag_mourning: ["La maison froide",
        "Le télégramme est arrivé trop tard. Vous avez quitté la mine sans autorisation pour l'enterrement. Au retour, deux hommes du Comité vous attendaient. Il ne reste plus personne pour vous écrire."],
    goulag_caught: ["La planque",
        "L'inspecteur a écarté les planches. Il n'a rien dit ; il a simplement noté votre nom. Le soir même, vous étiez dans le même camion que l'homme que vous aviez caché."],
};

bus.on("ENDING", (id) => {
    const [t, p] = TEXTS[id as EndingId];
    const min = Math.round(state.playTime / 60);
    box.hidden = false;
    box.innerHTML = `<div class="paper"><h2></h2><p></p><p><i>${min} min de jeu · ${state.totalDelivered} unités livrées · ${state.plansOk} Plan(s) rempli(s)</i></p><button class="endbtn">Recommencer</button></div>`;
    box.querySelector("h2")!.textContent = t;
    box.querySelector("p")!.textContent = p;
    (box.querySelector(".endbtn") as HTMLElement).onclick = () => { box.hidden = true; resetGame(); };
});
