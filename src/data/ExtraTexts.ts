/* Textes des ajouts : radio du Parti, défis du contremaître, rapport de fin de Plan, souvenirs.
   (Données seulement : la logique est dans scene/Radio.ts, gameplay/Challenges.ts, ui/PlanReport.ts, scene/Debris.ts.) */

/** Annonces de Radio Moscou, diffusées de temps en temps par le poste du bureau. */
export const RADIO: string[] = [
    "Ici Moscou. Les mineurs du Donbass ont dépassé leur Plan de cent quarante pour cent. Gloire aux travailleurs de choc !",
    "Ici Moscou. Le Comité central salue les héros du travail de l'Oural, qui donnent au pays son fer et son acier.",
    "Ici Moscou. Le satellite soviétique tourne autour de la Terre. Le monde entier lève les yeux vers l'Union soviétique.",
    "Ici Moscou. Sur les terres vierges du Kazakhstan, la récolte de blé est la plus belle de notre histoire.",
    "Ici Moscou. Rappel aux travailleurs : signaler un saboteur est le devoir de chaque citoyen.",
    "Ici Moscou. À Magnitogorsk, un nouveau haut fourneau a été allumé ce matin. L'acier soviétique coule à flots.",
    "Ici Moscou. Le Parti le rappelle : chaque tonne de minerai rapproche le pays du communisme.",
    "Ici Moscou. Météo de l'Oural : neige et grand froid. Mais les mineurs soviétiques ne craignent pas l'hiver.",
    "Ici Moscou. Le Festival mondial de la jeunesse s'achève dans la joie. La jeunesse du monde a vu la force du socialisme.",
    "Ici Moscou. Message aux brigades des mines : le Parti attend vos chiffres. Ne le décevez pas.",
    "Ici Moscou. Sport : le Spartak bat le Dynamo deux buts à un, devant cent mille spectateurs.",
    "Ici Moscou. Hockey sur glace : notre équipe nationale écrase ses adversaires. Le monde salue nos champions.",
    "Ici Moscou. Échecs : le championnat d'URSS se poursuit. Nos grands maîtres restent les meilleurs du monde.",
    "Ici Moscou. Une nouvelle centrale électrique alimente les villes de Sibérie. La lumière d'Ilitch arrive jusque dans la taïga.",
];

/* Les autres stations du poste (scene/Radio.ts) : chaque clic sur la radio passe à la suivante. */
/** Station « Musique populaire » : le speaker présente l'air suivant (la musique elle-même est jouée par ui/RadioMusic.ts). */
export const RADIO_MUSIC: string[] = [
    "Et maintenant, un air d'accordéon pour les travailleurs de l'équipe de nuit.",
    "Programme musical : l'orchestre populaire de Sverdlovsk joue pour les mineurs de l'Oural.",
    "Vous écoutez le concert du soir. Une valse, pour ceux qui pensent à leur village.",
    "Une marche, pour donner du cœur à l'ouvrage aux brigades de choc.",
];
/** Station « Culture physique » : la gymnastique de production, lue par l'animateur, sur un air de piano. */
export const RADIO_GYM: string[] = [
    "Culture physique de production ! Debout, camarades. Levez les bras… un, deux, trois, quatre.",
    "Penchez-vous en avant. Les mains vers le sol. Un, deux. Respirez profondément.",
    "Tournez les épaules. Un ouvrier en forme est un ouvrier productif. Un, deux, trois, quatre.",
    "Marchez sur place, en levant bien les genoux. Plus haut ! Le Plan n'attend pas.",
    "Fin de la séance. Merci, camarades. Retournez au travail avec énergie.",
];
/** Station interdite, brouillée : une voix venue de l'étranger. Si l'inspecteur l'entend, la suspicion monte. */
export const RADIO_FOREIGN: string[] = [
    "Ici une voix libre… À l'Est, des milliers de prisonniers travaillent encore dans les camps.",
    "Les ouvriers de Berlin et de Budapest se souviennent… Ne croyez pas tout ce que dit Moscou.",
    "Le satellite, oui… Mais combien de mineurs affamés pour le payer ?",
    "Message pour l'Oural : vous n'êtes pas seuls. Nous parlons chaque nuit, à la même heure.",
];

/** Défis du contremaître : objectifs courts et facultatifs. {n} et {s} sont remplacés par le nombre et le temps. */
export const CHALLENGE_TEXTS = {
    deliver: "Livrez {n} minerais en {s}",
    hits: "Donnez {n} coups de pioche en {s}",
    fill: "Remplissez votre sac en {s}",
    convoys: "Envoyez {n} convois en {s}",
};

/** Phrases du Parti en bas du rapport de fin de Plan, selon le résultat. */
export const REPORT_WORDS = {
    great: "Travail exemplaire. Le Parti cite la mine n°7 en exemple.",
    ok: "Le quota est rempli. Le Parti attend davantage au prochain Plan.",
    late: "Le quota est rempli, mais de justesse. Le Parti vous a à l'œil.",
    failed: "Quota non rempli. Ce retard est inscrit à votre dossier.",
};

/** Souvenirs : objets trouvés dans les décombres (avec un souvenir de Volkov, en flashback)
    et cadeaux envoyés par la famille. Tous sont rangés dans le registre, au chapitre « Souvenirs ». */
export interface Keepsake {
    name: string;
    /** Ce qu'on voit : l'objet lui-même. */
    found: string;
    /** Le souvenir qu'il réveille (lu par Volkov). Les cadeaux de la famille n'en ont pas : ils parlent d'eux-mêmes. */
    memory?: string;
    /** Date et lieu du souvenir, affichés en haut du flashback. */
    when?: string;
}
export const KEEPSAKES: Record<string, Keepsake> = {
    montre: {
        name: "Une montre arrêtée",
        found: "Une montre de gousset, coincée sous une pierre. Elle s'est arrêtée à quatre heures douze.",
        when: "Sverdlovsk, 1931",
        memory: "Mon père remontait du puits, noir de charbon. Il m'a mis sa montre dans la main. « Un mineur doit savoir l'heure, Grigori. Même au fond, le temps passe. » Il est mort l'hiver suivant.",
    },
    casque: {
        name: "Un casque cabossé",
        found: "Un vieux casque de mineur, enfoncé sur le côté. À l'intérieur, un nom presque effacé : Lev.",
        when: "Puits n°3, 1949",
        memory: "Le plafond a cédé d'un coup. J'ai entendu Lev crier, puis plus rien. On a creusé deux jours. Le rapport a parlé d'une erreur du mineur. Lev ne faisait jamais d'erreur.",
    },
    cuillere: {
        name: "Une cuillère tordue",
        found: "Une cuillère en fer, tordue. Un numéro est gravé sur le manche : 12-417.",
        when: "Camp de la Kolyma, baraque 12, 1951",
        memory: "Moins quarante dehors. Sérioja a coupé son pain en deux et m'en a donné la moitié. « Mange, Volkov. Il faut qu'un de nous deux sorte d'ici pour raconter. »",
    },
    medaille: {
        name: "Une médaille",
        found: "Une médaille « Pour la prise de Berlin », couverte de poussière. Quelqu'un l'a perdue, ou jetée.",
        when: "Berlin, mai 1945",
        memory: "On criait, on pleurait, on tirait en l'air. J'avais vingt-deux ans et je pensais que tout allait changer. Six ans plus tard, on m'arrêtait pour une phrase dite au mauvais moment.",
    },
    photo: {
        name: "Une photo abîmée",
        found: "Une photo à moitié brûlée. On y devine une femme en robe claire, devant une église.",
        when: "Sverdlovsk, 1946",
        memory: "Nadia portait la robe de sa sœur, trop grande pour elle. Il n'y avait ni fleurs ni musique, seulement nos deux mères et un photographe qui toussait. C'était le plus beau jour de ma vie.",
    },
    cheval: {
        name: "Un cheval en bois",
        found: "Un petit cheval sculpté dans du bois de pin. Il lui manque une patte.",
        when: "Sverdlovsk, 1950",
        memory: "Micha venait de naître. J'ai taillé un cheval pendant toute une nuit, au couteau, près du poêle. Nadia riait : « Il est trop petit pour jouer, Grigori. » Je n'ai pas vu ses premiers pas.",
    },
    lettre: {
        name: "Une lettre jamais envoyée",
        found: "Une lettre pliée en quatre, l'encre a coulé. On ne lit plus que « ma chérie » et une signature.",
        when: "Camp de la Kolyma, 1953",
        memory: "J'écrivais à Nadia chaque dimanche. Les gardiens prenaient les lettres et les jetaient au feu devant nous. J'ai continué quand même. Écrire, c'était encore être un homme.",
    },
    // cadeaux de la famille (arrivent par lettre)
    echarpe: { name: "L'écharpe de Nadia", found: "Une écharpe de laine rouge, tricotée par Nadia. Elle sent encore la maison." },
    dessin: { name: "Le dessin de Micha", found: "Un dessin au crayon : un mineur géant avec une étoile sur le casque. En dessous : « Papa ».", },
    bulletin: { name: "Le bulletin de Macha", found: "Le bulletin de Macha : « 5 sur 5 en calcul. Élève sérieuse et appliquée. »" },
};
/** Les objets cachés dans les décombres, dans l'ordre où on les trouve. */
export const HIDDEN_ORDER = ["montre", "cuillere", "casque", "medaille", "photo", "cheval", "lettre"];
