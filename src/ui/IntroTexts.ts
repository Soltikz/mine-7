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
        credits: "Personnages 3D : Quaternius (CC0, poly.pizza) · Voix : fish.audio",
    },
    /** Liste des commandes (panneau « Commandes » du menu). */
    controlList: [
        ["Z Q S D", "marcher"],
        ["Clic maintenu + souris", "regarder autour"],
        ["Molette", "rapprocher / éloigner la caméra"],
        ["Clic", "piocher (un coup par clic ; maintenu avec le marteau-piqueur), vider le sac, utiliser"],
        ["Espace", "piocher le gisement d'à côté ; loin des gisements : tirer le levier"],
        ["F", "monter dans le wagon passager (Z / S pour conduire)"],
        ["B", "ouvrir le registre"],
        ["M", "carte de la mine (où poser la dynamite)"],
        ["E", "vider le sac (à côté d'un wagon), sinon lire le courrier"],
        ["Échap / P", "pause (lexique et commandes) ; fermer une fenêtre"],
    ] as [string, string][],

    /** Lexique du menu de pause : les mots du jeu expliqués simplement. */
    lexicon: [
        ["Le Parti", "Le Parti communiste, qui dirige l'URSS. C'est votre patron : il fixe les quotas, paie, récompense… et punit."],
        ["Le Plan", "Le quota de minerai que le Parti exige, avec une date limite. Il est affiché en haut de l'écran (et sur l'affiche ПЛАН près du bureau). 8 Plans en tout ; 3 Plans ratés = arrestation."],
        ["La suspicion", "Ce que le Parti pense de vous. Elle monte quand vous désobéissez ou aidez l'opposition. Trop haute : vous êtes arrêté."],
        ["L'inspection", "Une sirène retentit : l'inspecteur descend dans 30 secondes. Avant qu'il arrive, brûlez les lettres secrètes au poêle et refermez la planque (les planches du tunnel secret, près de la sortie). Pendant qu'il fouille le bureau, une dizaine de secondes, vous êtes au garde-à-vous : ensuite, vous pouvez retravailler."],
        ["La dynamite", "Le Parti en envoie quand vous livrez beaucoup. Elle va directement dans votre stock. Suivez la colonne de lumière rouge jusqu'au panneau « dynamite ici » et cliquez dessus pour faire sauter l'éboulis."],
        ["Les panneaux « dynamite ici »", "Ils marquent les éboulis qui bloquent des galeries plus profondes. Derrière : des gisements plus riches et de nouveaux achats au registre."],
        ["Le registre", "Le livre rouge sur le bureau (touche B). On y achète le matériel : pioche, sac, wagons, machines…"],
        ["L'opposition", "Sérioja, un ancien camarade du Goulag, glisse des lettres secrètes dans le wagon. L'aider peut vous faire fuir à l'Ouest… ou vous envoyer en camp."],
        ["Le KGB", "La police politique. Ses agents en manteau gris surveillent tout le monde, même votre famille."],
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
            "Approchez-vous d'un gisement de minerai (les rochers brillants) et cliquez dessus. Chaque clic (ou Espace) donne un coup de pioche ; le marteau-piqueur du registre permet de rester appuyé.",
            "Portez le sac au wagon, à quai, et cliquez dessus pour le vider.",
            "Tirez le levier près de la porte (clic ou Espace) : le convoi part.",
            "Le convoi monte à la surface. Vous êtes payé à chaque livraison.",
            "Ouvrez le registre rouge sur le bureau (ou B) : c'est là que l'on demande du matériel.",
            "En haut de l'écran : le Plan du Parti, votre quota de minerai à livrer avant la fin du chrono. Échap met le jeu en pause et explique tous les mots du jeu.",
        ],
        done: "Instruction terminée. Le Parti compte sur vous, camarade Volkov.",
    },
};
