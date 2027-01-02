/* Pensées du contremaître Volkov : de petites phrases qu'il se dit à lui-même, à voix haute,
   quand il se passe quelque chose dans la partie (voir ui/Thoughts.ts, qui les déclenche).
   Plusieurs phrases par situation : on en tire une au hasard. */
export const THOUGHTS: Record<string, string[]> = {
    start: ["Encore une journée sous la roche.", "Allez, Grigori. Pour Nadia et les petits."],
    firstOre: ["Le Parti veut du minerai. Il en aura.", "Un coup après l'autre. Comme au camp."],
    packFull: ["Le sac est plein. Au wagon.", "Assez porté. Le wagon m'attend."],
    delivered: ["Un convoi de plus pour la Patrie.", "Quelques roubles de plus pour la maison."],
    familyLetter: ["Une lettre de la maison…", "Nadia m'écrit encore."],
    secretLetter: ["Sérioja… Je croyais ne plus jamais entendre ce nom.", "S'ils trouvent ce papier sur moi, c'est fini."],
    inspection: ["L'inspecteur. Qu'il ne trouve rien, surtout.", "Pas de bruit, pas d'erreur. Comme toujours."],
    planFailed: ["Ils vont m'en vouloir. Ils notent tout.", "Le Plan… Toujours plus, toujours plus vite."],
    planOk: ["Le Plan est rempli. Pour combien de temps ?", "Ils sont contents. Pour cette fois."],
    dynamite: ["De la dynamite. Ils veulent qu'on creuse plus profond.", "Une caisse de dynamite… Attention aux mains."],
    zone: ["Plus profond, l'air est plus lourd.", "Personne n'était descendu ici depuis des années."],
    upgrade: ["Avec ces roubles, je pourrais réquisitionner du matériel.", "Toujours la même vieille pioche… Le registre, Grigori."],
    skim: ["On me sabote. Il manque du minerai… Qui pourrait faire ça ?", "Le compte n'y est pas. Quelqu'un se sert dans mes wagons."],
    derail: ["Bon sang, le wagon ! Il est sorti des rails.", "Un wagon par terre ! Il faut le remettre sur la voie."],
    idle: ["Micha doit avoir grandi.", "Six ans au camp… et me voilà encore sous terre.", "Il fait froid, même ici.", "Les lanternes tiennent encore. Pour l'instant."],
};
