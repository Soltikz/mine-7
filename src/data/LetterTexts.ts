/* Textes des lettres écrites dans le code (réseau d'opposition, lettres d'alerte), rassemblés ici
   pour qu'on puisse les relire et les corriger facilement, et pour que le script des voix
   (tools/voices.mjs) puisse les retrouver tous et les faire lire. */

/** Minerai à mettre de côté pour la mission « minerai » du réseau. */
export const ORE_GOAL = 40;

/** Lettres de Sérioja : [titre, texte] pour chaque mission. */
export const NET_TEXTS: Record<string, [string, string]> = {
    message: ["Un vieil ami",
        "Volkov,\n\nTu te souviens de moi : la baraque 12, l'hiver 1951. Nous sommes quelques-uns à ne pas avoir oublié.\n\nGlisse le papier ci-joint dans le prochain convoi. Personne ne le cherchera sous le minerai.\n\n— S."],
    minerai: ["Le minerai des autres",
        `Volkov,\n\nLe minerai que tu livres part fabriquer leurs fusées. Mets-en ${ORE_GOAL} unités de côté dans ta planque, derrière les planches, près de la sortie : le vieux tunnel qui passe là débouche chez nous. Nous les prendrons par là.\n\nAttention : ce qui n'est pas livré manque au Plan.\n\n— S.`],
    fugitif: ["Un homme à cacher",
        "Volkov,\n\nUn camarade est recherché. Cache-le trois minutes dans ta planque, le temps que nos gens arrivent.\n\nIls viendront fouiller, c'est certain. Ferme bien les planches.\n\n— S."],
    dynamite: ["La dernière caisse",
        "Volkov,\n\nIl nous faut une caisse de dynamite du Parti. Dépose-la dans ta planque, à l'entrée du vieux tunnel : nos gens la prendront par là.\n\nAprès cela, nous serons quittes, et nous préparerons ton départ.\n\n— S."],
};

/** Dernière lettre du réseau : le départ (avec la famille, ou la famille refuse). */
export const DEPART = {
    family: ["Cette nuit",
        "Volkov,\n\nUn camion bâché attendra à la sortie du puits, cette nuit. Nadia et les enfants sont prévenus : ils viennent avec toi.\n\nNe prends rien. Ne dis rien.\n\n— S."] as [string, string],
    refuse: ["Nadia ne veut pas venir",
        "Volkov,\n\nTout est prêt, mais ta femme refuse de partir. Elle dit qu'elle ne te connaît plus.\n\nNous pouvons cacher ta famille dans ta planque jusqu'au départ, le temps que tu lui parles. C'est très risqué : ils fouilleront.\n\nOu tu pars seul, cette nuit.\n\n— S."] as [string, string],
};

/** Lettres d'alerte (NarrativeEngine.ts), chacune envoyée une seule fois. */
export const WARN = {
    purge: { from: "Comité de sécurité de l'État", title: "Avertissement",
        text: "Votre dossier est examiné. Votre loyauté est mise en doute. Le prochain écart sera le dernier." },
    micha: { from: "Ta femme, Nadejda", title: "Micha a parlé",
        text: "Micha a raconté à son maître d'école que tu ne crois plus au Plan. Il dit qu'un bon Pionnier doit tout dire.\n\nJe ne le reconnais plus. Nous ne te reconnaissons plus." },
    sante: { from: "Ta mère", title: "Ils ont froid",
        text: "Le petit ne se lève plus. Nadia donne sa part de pain aux enfants. S'il te plaît, mon fils." },
};
