/* Textes du menu, de la cinématique d'introduction et du tutoriel du Parti.
   Tous les textes affichés sont rassemblés ici, pour pouvoir les réécrire sans toucher au code
   (Menu.ts, Intro.ts, Tutorial.ts). Garder des phrases courtes : chaque plan dure de 5 à 8 secondes.

   Les personnages :
   - Grigori Mikhaïlovitch Volkov, le contremaître : ancien détenu du Goulag, libéré à l'amnistie de 1956
     mais « affecté » à la mine n°7, qu'il n'a pas le droit de quitter ;
   - Nadejda (Nadia), sa femme, restée au village avec leur fils Micha, malade. */

export const INTRO_TEXTS = {
    /** Menu principal (affiché à chaque lancement). */
    menu: {
        title: "Шахта №7",
        subtitle: "Le Contremaître · Oural, 1957",
        continue: "Continuer",
        newGame: "Nouvelle partie",
        confirm: "Effacer la partie en cours ?",
        controls: "Commandes",
        credits: "Modèle du mineur : Quaternius (CC0)",
    },
    /** Liste des commandes (panneau « Commandes » du menu). */
    controlList: [
        ["Z Q S D", "marcher"],
        ["Clic maintenu + souris", "regarder autour"],
        ["Molette", "rapprocher / éloigner la caméra"],
        ["Clic", "piocher, vider le sac, utiliser"],
        ["Espace", "tirer le levier"],
        ["F", "monter dans le wagon passager (Z / S pour conduire)"],
        ["B", "ouvrir le registre"],
        ["E", "lire le courrier"],
        ["Échap", "fermer une fenêtre"],
    ] as [string, string][],

    /** Plan 1 : écran noir, texte tapé à la machine, ligne par ligne. */
    opening: ["Oural, hiver 1957.", "Mine n°7. Trois cents mètres sous la neige."],

    /** Plan 2 : l'ordre du Parti, sur papier tamponné. */
    partyLetter: {
        title: "Ordre n°57-114",
        from: "Ministère de l'Industrie lourde",
        text: "Camarade contremaître Volkov,\nLe Plan quinquennal exige votre minerai. Chaque convoi expédié est une victoire pour la Patrie.\nChaque retard sera noté.",
        stamp: "ПЛАН",
    },

    /** Plans 3 à 6 : légendes en bas de l'écran pendant le survol de la mine. */
    mine: "Sous la roche, le minerai. À coups de pioche, remplissez votre sac.",
    convoy: "Sac plein ? Chargez les wagons. Un coup de levier, et le convoi monte à la surface.",
    upgrades: "Remplissez une demande au registre : le Parti vous fournira le nécessaire.",
    dynamite: "Là où la roche s'est effondrée, la dynamite du Parti rouvrira le chemin.",

    /** Plan 7 : la lettre de la famille. */
    familyLetter: {
        title: "Une lettre de la maison",
        from: "Nadia",
        text: "Micha tousse encore. Le médecin veut être payé avant de revenir.\nEnvoie ce que tu peux… mais ne fais rien qui attire leurs regards.",
    },
    stakes: "Vos choix décideront du sort de votre famille… et de votre place au Parti.",

    skip: "Passer ▸",

    /** Tutoriel : instructions du Parti, une par étape, après la cinématique. */
    tuto: {
        header: "Instruction du Parti",
        skip: "Je connais le travail",
        steps: [
            "Prenez votre poste, camarade. Marchez avec Z Q S D ; maintenez le clic et glissez pour regarder.",
            "Approchez-vous d'un gisement de minerai et cliquez dessus pour le piocher.",
            "Portez le sac au wagon, à quai, et cliquez dessus pour le vider.",
            "Tirez le levier près de la porte (clic ou Espace) : le convoi part.",
            "Le convoi monte à la surface. Vous êtes payé à chaque livraison.",
            "Ouvrez le registre rouge sur le bureau (ou B) : c'est là que l'on demande du matériel.",
        ],
        done: "Instruction terminée. Le Parti compte sur vous, camarade Volkov.",
    },
};
