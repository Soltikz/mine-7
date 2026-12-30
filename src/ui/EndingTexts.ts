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
    // la cérémonie à Moscou (narrateur, puis le dignitaire du Parti à la tribune)
    hall: "Moscou, palais des Syndicats. 7 novembre 1957.",
    speech: "Pour huit Plans sur huit, le camarade contremaître de la mine numéro 7 est fait Héros du Travail socialiste !",
    front: "Au premier rang, Nadia, Macha et Micha applaudissent plus fort que tout le monde.",
    frontBitter: "Au premier rang, trois chaises portent votre nom. Elles sont restées vides.",
    // le soir, à la maison
    home: "Le soir, Nadia a mis la nappe des grands jours. Micha ne lâche plus la médaille.",
    homeBitter: "Le soir, l'appartement est froid. La médaille brille devant une seule assiette.",
    // dernières lignes tapées sur fond noir
    last: ["Votre portrait est affiché dans toutes les mines de l'Oural.", "Le Parti n'oublie pas ses héros. Il n'oublie rien."],
    lastBitter: ["Votre portrait est affiché dans toutes les mines de l'Oural.", "Personne ne vous demande ce que cette étoile vous a coûté."],
};

/* ---------- fin 2 : l'opposition vous fait passer à l'Ouest (« l'évasion ») ---------- */
export const ESCAPE = {
    seriozha: "Sérioja : « C'est ce soir, camarade. Le convoi de 23 heures ne sera pas contrôlé. »",
    alarm: "« Arrêtez ce convoi ! »",
    // la frontière, de nuit
    border: "Deux nuits plus tard, la frontière.",
    guide: "Sérioja : « Quand le projecteur passe, on ne bouge plus. Après la borne, vous êtes libres. »",
    // après : l'aube de l'autre côté (avec la famille), ou une chambre à Vienne (seul)
    family: ["De l'autre côté, le jour se lève.", "Micha dort sur vos genoux. Nadia ne lâche pas votre main.", "Derrière vous, l'Oural s'efface dans la neige."],
    alone: ["Vienne, 1958.", "La photo est tout ce qui vous reste.", "Vos lettres reviennent toutes : « Destinataire inconnu »."],
    last: "Vous ne reverrez jamais la mine numéro 7.",
    lastAlone: "Chaque soir, vous écrivez quand même.",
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

/** Le procès (fin « Goulag ») : l'accusation lue par le président du tribunal (selon la raison de l'arrestation), puis le verdict. */
export const TRIAL = {
    charge: {
        goulag: "Article 58. L'accusé a désobéi au Parti et aidé les ennemis du peuple.",
        goulag_plan: "Article 58, alinéa 7. L'accusé a saboté le Plan socialiste de la mine numéro 7.",
        goulag_family: "Article 58, alinéa 10. Propagande antisoviétique. Dénoncé par son propre fils.",
        // (le deuil n'est pas un crime pour le Parti : on lui reproche de ne plus travailler)
        goulag_mourning: "Article 58, alinéa 14. Sabotage. L'accusé a cessé de servir le Parti et abandonné la mine numéro 7.",
        goulag_caught: "Article 58, alinéa 12. L'accusé cachait un ennemi du peuple dans sa mine.",
    } as Record<string, string>,
    verdict: "Le tribunal du peuple vous condamne à dix ans de camp de travail. Le verdict est sans appel.",
};
/** L'arrivée au camp : ce que dit le portail. */
export const CAMP_LINE = "Sur le portail, en lettres rouges : « Le travail est une affaire d'honneur. »";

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
/** Sous le titre final : pourquoi la partie s'est terminée ainsi, dit simplement. */
export const REASONS: Record<EndingId, string> = {
    hero: "Vous avez rempli les 8 Plans du Parti sans éveiller de soupçons.",
    hero_bitter: "Vous avez rempli les 8 Plans… mais votre famille a souffert de votre absence.",
    escape: "Vous avez aidé l'opposition jusqu'au bout, et votre famille a accepté de partir avec vous.",
    escape_alone: "Vous avez aidé l'opposition, mais votre famille a refusé de vous suivre.",
    goulag: "Arrêté : votre suspicion est devenue trop haute (trop de désobéissance et d'aide à l'opposition).",
    goulag_plan: "Arrêté : vous avez raté trop de Plans du Parti. On vous accuse de sabotage.",
    goulag_family: "Arrêté : votre fils vous a dénoncé. Le moral de votre famille était tombé trop bas.",
    goulag_mourning: "Arrêté : votre famille est morte de froid et de faim. Sa santé était tombée à zéro.",
    goulag_caught: "Arrêté : l'inspecteur a trouvé l'homme caché dans votre planque.",
};
export const SKIP = "Passer ▸";
export const RESTART = "Recommencer";
