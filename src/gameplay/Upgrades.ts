export type UpgradeId = "pick" | "auto" | "sack" | "drill" | "bin" | "planks" | "loco" | "relay" | "sort" | "boots" | "rich" | "drill2" | "brigade" | "signal" | "xz1" | "xz2" | "xz3" | "xz4" | "lines" | "zcap";

export interface UpgradeDef {
    id: UpgradeId;
    name: string;
    desc: (level: number) => string;
    base: number;
    growth: number;
    max: number;
    /** Petite description de l'objet, montrée dans le registre (ce que c'est, en une ou deux phrases). */
    about: string;
    /** Chapitre du registre : 1 le mineur, 2 le convoi, 3 l'extracteur, 4 la galerie. */
    chap: 1 | 2 | 3 | 4;
    /** Zone de la mine qui doit être ouverte (à la dynamite) pour débloquer cet achat. */
    zone?: number;
}

/** Prix d'un minerai (prix de base « b ») avec « l » niveaux de triage, écrit à la française : « 2,5 ₽ ». */
const p = (b: number, l: number): string => `${(Math.round(b * (1 + 0.25 * l) * 10) / 10).toString().replace(".", ",")} ₽`;

export const UPGRADES: UpgradeDef[] = [
    { id: "pick", about: "Une pioche forgée à l'usine de Magnitogorsk, plus dure que la roche de l'Oural.", chap: 1, name: "Pioche en acier trempé", base: 15, growth: 1.55, max: 20, desc: l => `+1 minerai par coup (actuel : ${2 + l})` },
    // « autoclicker » : arrêté près d'un gisement, le mineur frappe tout seul ; chaque niveau raccourcit l'attente
    // achat unique (pas de niveaux) : il débloque le minage en restant appuyé
    { id: "auto", about: "Un marteau à air comprimé, comme ceux des brigades d'élite. Plus besoin de lever la pioche à chaque coup.", chap: 1, name: "Marteau-piqueur", base: 60, growth: 1, max: 1, desc: l => l ? "Acquis : restez appuyé sur le clic (ou Espace) pour piocher en continu, 1 coup par seconde" : "Achat unique : restez appuyé sur le clic ou sur Espace pour piocher en continu, au lieu de cliquer à chaque coup" },
    { id: "sack", about: "Un sac en toile de bâche, cousu double. On peut y entasser davantage de minerai avant de remonter.", chap: 1, name: "Sac à dos renforcé", base: 20, growth: 1.5, max: 20, desc: l => `+5 de capacité (actuel : ${15 + 5 * l})` },
    { id: "drill", about: "Une machine installée au fond de la galerie. Elle creuse la roche toute seule et remplit sa trémie.", chap: 3, name: "Extracteur automatique", base: 40, growth: 1.6, max: 20, desc: l => l ? `Extrait ${(0.5 * l).toFixed(1)} minerai/s dans sa trémie` : "Installe au fond de la mine une machine qui extrait seule" },
    { id: "bin", about: "Un wagon de plus accroché au convoi. Chaque voyage vers la surface emporte davantage de minerai.", chap: 2, name: "Wagon de minerai supplémentaire", base: 45, growth: 2.1, max: 4, desc: l => `+1 wagon de 10 minerais (convoi actuel : ${l + 1} wagon${l ? "s" : ""}, ${10 * (l + 1)} minerais)` },
    // après les 5 wagons : des planches qui rehaussent les bennes
    { id: "planks", about: "Des planches clouées sur le bord des bennes pour les rendre plus hautes. Chaque wagon en contient plus.", chap: 2, name: "Rehausses en planches", base: 420, growth: 1.9, max: 3, desc: l => `+4 minerais par wagon (actuel : ${10 + 4 * l} par wagon)` },
    { id: "loco", about: "Un petit locotracteur électrique remplace les chevaux. Le convoi part et revient plus vite.", chap: 2, name: "Locotracteur électrique", base: 60, growth: 1.7, max: 12, desc: l => `Convoi plus rapide (×${(1 + 0.25 * l).toFixed(2)})` },
    // (identifiant « relay » gardé pour les anciennes sauvegardes ; c'était le « convoi automatique »)
    { id: "relay", about: "Une benne suspendue à un rail sous les poutres. Elle apporte seule le minerai de l'extracteur jusqu'au convoi.", chap: 3, name: "Wagonnet de l'extracteur", base: 120, growth: 1.8, max: 5, desc: l => l ? `Benne suspendue sur son propre rail : ${6 + 4 * l} minerais par voyage, vidés dans votre convoi à quai` : "Une benne suspendue au plafond apporte seule le minerai de l'extracteur jusqu'au convoi à quai" },
    // départ automatique : le convoi plein part tout seul (le levier se tire sans le contremaître)
    { id: "signal", about: "Un aiguilleur posté près de la porte surveille les bennes. Dès que le convoi est plein, il tire le levier à votre place.", chap: 2, name: "Aiguilleur : départ automatique", base: 160, growth: 1, max: 1, desc: l => l ? "Acquis : dès que les wagons sont pleins, le convoi part tout seul" : "Achat unique : quand les wagons sont pleins, le convoi part tout seul vers la surface, sans tirer le levier" },
    { id: "sort", about: "Une équipe trie le minerai avant la livraison. Le minerai pur est payé plus cher par le Parti.", chap: 2, name: "Triage de minerai pur", base: 50, growth: 1.8, max: 12, desc: l => `Le minerai trié est payé plus cher : +25 % sur tous les prix à chaque niveau. Aujourd'hui : pauvre ${p(1, l)}, fer ${p(2, l)}, uranium ${p(6, l)} par minerai. Au niveau suivant : fer ${p(2, l + 1)}, uranium ${p(6, l + 1)}.` },
    // achats débloqués en agrandissant la mine
    { id: "boots", about: "Des semelles cloutées qui accrochent sur la roche mouillée. On marche plus vite sans glisser.", chap: 1, zone: 1, name: "Bottes de mineur cloutées", base: 80, growth: 1.6, max: 5, desc: l => `+12 % de vitesse de marche (actuel : ×${(1 + 0.12 * l).toFixed(2)})` },
    { id: "rich", about: "Des géologues de Sverdlovsk viennent sonder la roche. Ils indiquent où se trouvent les filons les plus riches.", chap: 4, zone: 2, name: "Prospection géologique", base: 150, growth: 1.7, max: 8, desc: l => `Gisements plus riches (+3 minerais) et qui repoussent plus vite (${Math.round(14 / (1 + 0.35 * l))} s)` },
    // un extracteur par galerie rouverte : il remplit seul le wagonnet de sa galerie (scene/ZoneCarts.ts) ;
    // ceux du fond extraient de l'uranium, payé 3 fois plus cher, mais ils coûtent plus cher aussi
    ...([[1, "galerie sud-est", "fer", 180], [2, "galerie sud-ouest", "fer", 220], [3, "fond ouest", "uranium", 480], [4, "abîme du fond", "uranium", 650]] as const).map(([z, where, ore, base]): UpgradeDef => ({
        id: `xz${z}` as UpgradeId, chap: 3, zone: z, base, growth: 1.6, max: 8,
        name: `Extracteur : ${where}`,
        about: `Une petite foreuse montée au-dessus du wagonnet (${where}). Elle extrait du ${ore} et le verse dans le wagonnet ; la benne suspendue de la galerie l'emporte jusqu'au convoi à quai.`,
        desc: l => l ? `Extrait ${(0.4 * l).toFixed(1).replace(".", ",")} ${ore}/s dans le wagonnet de la galerie (${(0.4 * (l + 1)).toFixed(1).replace(".", ",")}/s au niveau suivant)` : `Installe une foreuse sur le wagonnet de la galerie : 0,4 ${ore}/s, livré seul au convoi`,
    })),
    // bennes suspendues des galeries (scene/OreLines.ts) : chaque niveau les rend plus rapides et plus grandes
    { id: "lines", about: "Des treuils plus puissants et des bennes en tôle plus larges pour les rails suspendus des galeries. Le minerai arrive plus vite au convoi.", chap: 3, zone: 1, name: "Bennes suspendues : treuils renforcés", base: 200, growth: 1.7, max: 8,
        desc: l => `Bennes des galeries +20 % plus rapides et +6 minerais par voyage (actuel : vitesse ×${(1 + 0.2 * l).toFixed(1).replace(".", ",")}, +${6 * l} minerais)` },
    // rehausses des wagonnets de galerie (scene/ZoneCarts.ts)
    { id: "zcap", about: "Des planches clouées tout autour des petits wagonnets des galeries. On peut y verser un sac bien plus gros sans attendre la benne.", chap: 4, zone: 1, name: "Wagonnets de galerie agrandis", base: 90, growth: 1.6, max: 8,
        desc: l => `+10 minerais dans chaque wagonnet de galerie (actuel : ${25 + 10 * l})` },
    { id: "drill2", about: "Une foreuse à air comprimé branchée sur l'extracteur. Elle creuse beaucoup plus vite.", chap: 3, zone: 3, name: "Foreuse pneumatique du fond", base: 260, growth: 1.65, max: 10, desc: l => `+0,75 minerai/s dans la trémie de l'extracteur (actuel : +${(0.75 * l).toFixed(2)})` },
    // un ouvrier par galerie rouverte (scene/Brigade.ts) ; au-delà, les niveaux suivants les font travailler plus vite
    { id: "brigade", about: "Des travailleurs de choc, qui veulent battre les records. Chacun s'installe dans une galerie rouverte, y pioche toute la journée et remplit le wagonnet de sa galerie.", chap: 4, zone: 4, name: "Brigade de choc stakhanoviste", base: 420, growth: 1.7, max: 10,
        desc: l => `Un ouvrier par galerie ouverte (4 au plus), qui remplit son wagonnet : ${(0.35 * (l + 1)).toFixed(2).replace(".", ",")} minerai/s en tout au prochain niveau` },
];

/** Temps entre deux coups quand on reste appuyé avec le marteau-piqueur (0 = pas de marteau-piqueur). */
export const autoInterval = (level: number): number => (level > 0 ? 1 : 0);

/** Les chapitres du registre : titre et petite phrase d'introduction. */
export const CHAPTERS: { title: string; intro: string }[] = [
    { title: "I. Le mineur", intro: "Outils et équipement du contremaître." },
    { title: "II. Le convoi", intro: "Wagons, traction et triage du minerai." },
    { title: "III. L'extracteur", intro: "La machine du fond, qui extrait seule." },
    { title: "IV. La galerie", intro: "Ce qu'offrent les galeries rouvertes à la dynamite." },
];

export const upgradeCost = (u: UpgradeDef, level: number): number => Math.floor(u.base * Math.pow(u.growth, level));
