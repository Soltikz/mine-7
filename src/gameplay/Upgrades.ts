export type UpgradeId = "pick" | "auto" | "sack" | "drill" | "bin" | "planks" | "loco" | "relay" | "sort" | "boots" | "rich" | "drill2" | "brigade";

export interface UpgradeDef {
    id: UpgradeId;
    name: string;
    desc: (level: number) => string;
    base: number;
    growth: number;
    max: number;
    /** Zone de la mine qui doit être ouverte (à la dynamite) pour débloquer cet achat. */
    zone?: number;
}

export const UPGRADES: UpgradeDef[] = [
    { id: "pick", name: "Pioche en acier trempé", base: 15, growth: 1.55, max: 20, desc: l => `+1 minerai par coup (actuel : ${1 + l})` },
    // « autoclicker » : arrêté près d'un gisement, le mineur frappe tout seul ; chaque niveau raccourcit l'attente
    { id: "auto", name: "Marteau-piqueur", base: 35, growth: 1.75, max: 8, desc: l => l ? `Près d'un gisement, le mineur frappe seul : 1 coup toutes les ${autoInterval(l).toFixed(1)} s` : "Arrêté près d'un gisement, le mineur frappe tout seul, sans cliquer" },
    { id: "sack", name: "Sac à dos renforcé", base: 20, growth: 1.5, max: 20, desc: l => `+5 de capacité (actuel : ${15 + 5 * l})` },
    { id: "drill", name: "Extracteur automatique", base: 40, growth: 1.6, max: 20, desc: l => l ? `Extrait ${(0.5 * l).toFixed(1)} minerai/s dans sa trémie` : "Installe au fond de la mine une machine qui extrait seule" },
    { id: "bin", name: "Wagon de minerai supplémentaire", base: 45, growth: 2.1, max: 4, desc: l => `+1 wagon de 10 minerais (convoi actuel : ${l + 1} wagon${l ? "s" : ""}, ${10 * (l + 1)} minerais)` },
    // après les 5 wagons : des planches qui rehaussent les bennes
    { id: "planks", name: "Rehausses en planches", base: 420, growth: 1.9, max: 3, desc: l => `+4 minerais par wagon (actuel : ${10 + 4 * l} par wagon)` },
    { id: "loco", name: "Locotracteur électrique", base: 60, growth: 1.7, max: 12, desc: l => `Convoi plus rapide (×${(1 + 0.25 * l).toFixed(2)})` },
    { id: "relay", name: "Convoi automatique", base: 120, growth: 1, max: 1, desc: l => l ? "Le wagon va chercher le minerai à l'extracteur et part seul" : "Le wagon se rend de lui-même à l'extracteur, puis part livrer (requiert l'extracteur)" },
    { id: "sort", name: "Triage de minerai pur", base: 50, growth: 1.8, max: 12, desc: l => `+0,5 ₽ par minerai (actuel : ${(2 + 0.5 * l).toFixed(1)})` },
    // achats débloqués en agrandissant la mine
    { id: "boots", zone: 1, name: "Bottes de mineur cloutées", base: 80, growth: 1.6, max: 5, desc: l => `+12 % de vitesse de marche (actuel : ×${(1 + 0.12 * l).toFixed(2)})` },
    { id: "rich", zone: 2, name: "Prospection géologique", base: 150, growth: 1.7, max: 8, desc: l => `Gisements plus riches (+3 minerais) et qui repoussent plus vite (${Math.round(30 / (1 + 0.35 * l))} s)` },
    { id: "drill2", zone: 3, name: "Foreuse pneumatique du fond", base: 260, growth: 1.65, max: 10, desc: l => `+0,75 minerai/s dans la trémie de l'extracteur (actuel : +${(0.75 * l).toFixed(2)})` },
    { id: "brigade", zone: 4, name: "Brigade de choc stakhanoviste", base: 420, growth: 1.7, max: 10, desc: l => `Des ouvriers remplissent votre sac : +${(0.35 * (l + 1)).toFixed(2)} minerai/s au prochain niveau` },
];

/** Temps entre deux coups automatiques du marteau-piqueur, selon son niveau (0 = pas de marteau-piqueur).
    Jamais moins de 0,95 s : un coup de pioche dure 0,9 s. */
export const autoInterval = (level: number): number => (level > 0 ? Math.max(0.95, 2.2 - 0.18 * (level - 1)) : 0);

export const upgradeCost = (u: UpgradeDef, level: number): number => Math.floor(u.base * Math.pow(u.growth, level));
