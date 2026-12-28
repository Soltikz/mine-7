import type { EndingId } from "../core/GameState.ts";

/* Textes des cinématiques de fin (Ending.ts), à part pour pouvoir les retoucher sans toucher au déroulé.
   - title : le grand titre de l'écran final ;
   - typed : les lignes tapées à la machine sur fond noir ;
   - caption : la légende en bas de l'écran pendant un plan filmé dans la mine. */

/* ---------- fin 1 : le Parti vous adore ---------- */
export const HERO = {
    radio: ["4 octobre 1957.", "Radio Moscou : le premier satellite artificiel tourne autour de la Terre."],
    convoy: "Le minerai de la mine n°7 est là-haut, lui aussi.",
    poster: "Huit Plans sur huit. Le Parti n'oublie pas ses héros.",
    desk: "Héros du Travail socialiste. Nadia a pleuré de fierté. Micha ne vous lâche plus la main.",
    deskBitter: "Héros du Travail socialiste. Personne de votre famille n'est venu à la cérémonie.",
};

/* ---------- fin 2 : l'opposition vous fait passer à l'Ouest (« l'évasion ») ---------- */
export const ESCAPE = {
    seriozha: "Sérioja : « C'est ce soir, camarade. Le convoi de 23 heures ne sera pas contrôlé. »",
    alarm: "« Arrêtez ce convoi ! »",
    // texte final sur fond noir, selon que la famille a suivi ou non
    family: ["À l'aube, la frontière.", "Micha dort sur vos genoux. Nadia ne lâche pas votre main.", "Derrière vous, l'Oural s'efface dans la neige."],
    alone: ["Vienne, 1958.", "La photo est tout ce qui vous reste.", "Vos lettres reviennent toutes : « Destinataire inconnu »."],
};

/* ---------- fin 3 : le Goulag ---------- */
export const GOULAG = {
    alarm: "La lampe rouge du Parti s'allume.",
    order: "« Camarade contremaître, suivez-nous. »",
    // deux lignes par variante, puis la ligne commune « last »
    why: {
        goulag: ["Votre dossier est devenu trop lourd.", "Six ans après votre libération, vous retrouvez les barbelés."],
        goulag_plan: ["Le Plan n'a pas été rempli.", "Le procès a duré dix minutes. Saboteur du Plan."],
        goulag_family: ["Micha a tout raconté à son maître d'école.", "Nadia n'a pas ouvert la porte."],
        goulag_mourning: ["Le télégramme est arrivé trop tard.", "Il ne reste plus personne pour vous écrire."],
        goulag_caught: ["L'inspecteur a écarté les planches.", "Vous voyagez dans le même camion que l'homme que vous aviez caché."],
    } as Record<string, [string, string]>,
    last: "Kolyma, hiver 1958.",
};

/** Titre de l'écran final, pour chaque fin. */
export const TITLES: Record<EndingId, string> = {
    hero: "Héros du Travail socialiste",
    hero_bitter: "Une étoile sur un bureau vide",
    escape: "De l'autre côté",
    escape_alone: "Destinataire inconnu",
    goulag: "Le retour au camp",
    goulag_plan: "Saboteur du Plan",
    goulag_family: "Dénoncé par les siens",
    goulag_mourning: "La maison froide",
    goulag_caught: "La planque",
};
export const SKIP = "Passer ▸";
export const RESTART = "Recommencer";
