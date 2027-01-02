import { bus } from "./EventBus.ts";
import { UPGRADES, upgradeCost, type UpgradeId, autoInterval } from "../gameplay/Upgrades.ts";

export const WAR_TAX = 0.2;        // part de chaque livraison retenue par l'État (« taxe de guerre »)
/* Les 3 fins du jeu (chacune a ses variantes, toutes liées à la famille) :
   - le Parti vous décore : hero (famille en forme) / hero_bitter (famille au plus mal) ;
   - l'opposition vous fait passer à l'Ouest : escape (avec la famille) / escape_alone (seul) ;
   - le Goulag : goulag (suspicion du Parti) / goulag_plan (Plans ratés) / goulag_family (dénoncé par les siens)
     / goulag_mourning (la famille n'a pas survécu) / goulag_caught (opposant trouvé pendant une inspection). */
export type EndingId = "hero" | "hero_bitter" | "escape" | "escape_alone" | "goulag" | "goulag_plan" | "goulag_family" | "goulag_mourning" | "goulag_caught";

export interface Effects { roubles?: number; health?: number; morale?: number; suspicion?: number }

/** Quota en cours fixé par le Parti (voir gameplay/Plan.ts). */
export interface PlanState {
    /** Numéro du Plan (0 = premier). */
    n: number;
    /** Minerai à livrer et minerai déjà compté. */
    goal: number; done: number;
    /** Temps restant et durée totale accordée (secondes). */
    left: number; dur: number;
}
/** Réseau d'opposition (voir gameplay/Opposition.ts). */
export interface NetState {
    /** none : pas encore de contact ; open : lettres en cours ; closed : le réseau vous a lâché ; betrayed : vous l'avez dénoncé. */
    status: "none" | "open" | "closed" | "betrayed";
    /** Missions réussies (4 = le réseau prépare votre départ). */
    done: number;
    /** Mission en cours (null = aucune) et sa progression. */
    mission: string | null; prog: number;
    /** Refus successifs (2 = le réseau coupe le contact). */
    refused: number;
    /** Temps avant la prochaine lettre du réseau (secondes). */
    nextLetter: number;
}

/** Les trois sortes de minerai : pauvre (gris), fer (orange), uranium (vert). */
export type OreKind = "poor" | "iron" | "uran";
/** Quantité de chaque sorte de minerai dans un contenant. */
export type Mix = Record<OreKind, number>;
export const emptyMix = (): Mix => ({ poor: 0, iron: 0, uran: 0 });

export interface State {
    roubles: number; currentOre: number; cartCapacity: number; oreValue: number; clickPower: number;
    autoMineRate: number; cartSpeed: number;
    /** Secondes entre deux coups automatiques du marteau-piqueur (0 = pas acheté). */
    autoClick: number; autoLeverUnlocked: boolean; walkSpeed: number; packRate: number;
    /** Temps de jeu écoulé (secondes) : remplace les jours. */
    playTime: number;
    pack: number; packCap: number; extractorOre: number; extractorCap: number;
    /** Sortes de minerai dans le sac et dans le convoi (le total reste dans pack / currentOre). */
    packMix: Mix; convoyMix: Mix;
    familyMorale: number; familyHealth: number; stateSuspicion: number;
    totalDelivered: number;
    plan: PlanState; plansOk: number; plansFailed: number;
    net: NetState;
    /** Une lettre du réseau est sur vous : à brûler au poêle avant une inspection. */
    secretNote: boolean;
    /** Planque derrière les planches : ouverte ou fermée, et ce qu'elle contient. */
    hideoutOpen: boolean; hidFugitive: boolean; hidOre: number; hidDynamite: number;
    /** Part de chaque livraison volée par l'opposition trahie (0 = wagon réparé). */
    skim: number;
    /** Avertissements déjà envoyés (pour ne pas les répéter). */
    warned: string[];
    lv: Record<UpgradeId, number>;
    cartBusy: boolean;
    /** Le joueur est assis dans le wagon passager (non sauvegardé). */
    riding: boolean;
    ending: EndingId | null;
    usedLetters: string[];
    dynamite: number; dynSent: number; zones: number[];
    /** La cinématique d'introduction a déjà été vue (faux pour une partie neuve). */
    introSeen: boolean;
    /** Étape du tutoriel du Parti (0 = début, 99 = terminé). */
    tutoStep: number;
    /** Accidents : nombre de coups encore nécessaires pour remettre le wagon sur les rails / réparer l'extracteur (0 = tout va bien). */
    wagonDerailed: number; machineBroken: number;
    /** Souvenirs trouvés (objets cachés dans les décombres, cadeaux de la famille), dans l'ordre où on les a eus. */
    keepsakes: string[];
    /** Tas de décombres déjà déblayés (numéros). */
    debrisDone: number[];
    /** La radio du bureau est allumée. */
    radioOn: boolean;
    radioSt: number;            // dernière station écoutée (scene/Radio.ts)
}

const KEY = "mine7.spec.v3";       // v3 : plus de jours, Plans et réseau (les anciennes sauvegardes repartent de zéro)
const fresh = (): State => ({
    roubles: 0, currentOre: 0, cartCapacity: 10, oreValue: 2, clickPower: 1, autoMineRate: 0, autoClick: 0, cartSpeed: 1, autoLeverUnlocked: false, walkSpeed: 1, packRate: 0,
    playTime: 0, pack: 0, packCap: 15, extractorOre: 0, extractorCap: 40, packMix: emptyMix(), convoyMix: emptyMix(),
    familyMorale: 70, familyHealth: 70, stateSuspicion: 10,
    totalDelivered: 0,
    plan: { n: 0, goal: 0, done: 0, left: 0, dur: 0 }, plansOk: 0, plansFailed: 0,
    net: { status: "none", done: 0, mission: null, prog: 0, refused: 0, nextLetter: 300 },
    secretNote: false, hideoutOpen: false, hidFugitive: false, hidOre: 0, hidDynamite: 0, skim: 0, warned: [],
    lv: { pick: 0, auto: 0, sack: 0, drill: 0, bin: 0, planks: 0, loco: 0, relay: 0, sort: 0, boots: 0, rich: 0, drill2: 0, brigade: 0, signal: 0, xz1: 0, xz2: 0, xz3: 0, xz4: 0, lines: 0 },
    cartBusy: false, riding: false, ending: null, usedLetters: [],
    dynamite: 0, dynSent: 0, zones: [],
    introSeen: false,
    tutoStep: 0,
    wagonDerailed: 0, machineBroken: 0, keepsakes: [], debrisDone: [], radioOn: true, radioSt: 1,
});

export let state: State = load();
let saveT = 0;

function load(): State {
    try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
            const parsed = JSON.parse(raw) as Partial<State>;
            const s = { ...fresh(), ...parsed };
            // sauvegarde d'avant la cinématique : la partie est déjà commencée, on ne la rejoue pas
            if (parsed.introSeen === undefined) s.introSeen = true;
            // sauvegarde d'avant le tutoriel : le joueur connaît déjà le jeu
            if (parsed.tutoStep === undefined) s.tutoStep = 99;
            s.lv = { ...fresh().lv, ...(s.lv ?? {}) };
            s.zones = Array.isArray(s.zones) ? s.zones : [];
            s.plan = { ...fresh().plan, ...(s.plan ?? {}) };
            s.net = { ...fresh().net, ...(s.net ?? {}) };
            // le courrier n'est pas sauvegardé : une lettre du réseau non lue sera renvoyée
            if (s.net.mission === "letter") { s.net.mission = null; s.net.nextLetter = 20; }
            // anciennes sauvegardes : le sac pouvait contenir des fractions de minerai
            s.pack = Math.floor(s.pack);
            s.cartBusy = false;
            s.riding = false;
            s.lv.bin = Math.min(4, s.lv.bin); // anciennes sauvegardes : au plus 4 wagons de plus
            if (s.ending) return fresh();
            return s;
        }
    } catch { /* sauvegarde illisible : on repart de zéro */ }
    return fresh();
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* quota */ } };
/** Sauvegarde tout de suite (bouton « Sauvegarder et quitter » du menu de pause). */
export const saveNow = (): void => { if (!state.ending) save(); };
export function resetGame(): void {
    state = fresh();
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    recompute();
    bus.emit("RESET");
}

const clamp = (v: number) => Math.max(0, Math.min(100, v));

export function recompute(): void {
    const l = state.lv;
    // 2 minerais par coup dès le début : les premières minutes avancent plus vite
    state.clickPower = 2 + l.pick;
    state.autoClick = autoInterval(l.auto);
    state.autoMineRate = 0.5 * l.drill + (l.drill > 0 ? 0.75 * l.drill2 : 0);
    state.walkSpeed = 1 + 0.12 * l.boots;
    state.packRate = 0.35 * l.brigade;
    state.packCap = 15 + 5 * l.sack;
    // capacité du convoi : 10 minerais par wagon, 1 wagon de base + 1 par achat
    // + 4 minerais par wagon et par niveau de rehausses en planches
    state.cartCapacity = (10 + 4 * l.planks) * (1 + l.bin);
    state.extractorCap = 2 * state.cartCapacity;
    state.cartSpeed = 1 + 0.25 * l.loco;
    // (l'ancien « convoi automatique » est remplacé par le wagonnet de l'extracteur, qui a sa propre voie : scene/Tram.ts)
    state.autoLeverUnlocked = false;
    state.oreValue = 2 * (1 + 0.25 * l.sort);      // prix du fer (2 ₽ de base, +25 % par niveau de triage)
}
recompute();

/* ---------- les sortes de minerai et leur prix ----------
   Chaque contenant (sac, wagonnet de galerie, convoi) garde son total dans un simple nombre,
   et à côté la part de chaque sorte (« mix »). Quand on verse du minerai d'un contenant à l'autre,
   on prend un peu de chaque sorte, en proportion de ce qu'il contient. */

/** Prix de base de chaque sorte, en roubles (avant le triage et la taxe de guerre). */
export const ORE_PRICE: Record<OreKind, number> = { poor: 1, iron: 2, uran: 6 };
/** Nom affiché de chaque sorte. */
export const ORE_NAME: Record<OreKind, string> = { poor: "pauvre", iron: "fer", uran: "uranium" };
/** Le triage augmente tous les prix de 25 % par niveau. */
export const sortBonus = (): number => 1 + 0.25 * state.lv.sort;
const mixTotal = (m: Mix): number => m.poor + m.iron + m.uran;
/** Ajoute le minerai « from » au mix « to ». */
export function addMix(to: Mix, from: Mix): void { to.poor += from.poor; to.iron += from.iron; to.uran += from.uran; }
/** Retire n minerais d'un contenant qui en contient « total », un peu de chaque sorte ; renvoie ce qui est retiré.
    (Si le mix est vide, par exemple une ancienne sauvegarde, on considère que c'est du fer.) */
export function takeMix(m: Mix, total: number, n: number): Mix {
    const out = emptyMix();
    if (n <= 0) return out;
    const t = mixTotal(m);
    if (t <= 0.001) { out.iron = n; return out; }
    const k = Math.min(1, n / Math.max(total, t, n));
    for (const key of ["poor", "iron", "uran"] as const) { out[key] = m[key] * k; m[key] -= out[key]; }
    // la part retirée doit faire exactement n (le reste éventuel compte comme du fer)
    out.iron += Math.max(0, n - mixTotal(out));
    return out;
}
/** Répartit n minerais entiers selon les proportions du mix (pour la paie et le message de livraison). */
function shareOf(m: Mix, n: number): Mix {
    const t = mixTotal(m), out = emptyMix();
    if (t <= 0.001) { out.iron = n; return out; }
    out.uran = Math.round(n * m.uran / t);
    out.poor = Math.min(n - out.uran, Math.round(n * m.poor / t));
    out.iron = n - out.uran - out.poor;
    return out;
}

export function toast(msg: string): void { bus.emit("TOAST", msg); }

/** Ajoute du minerai (de la sorte « kind ») au sac à dos. Renvoie la quantité réellement ajoutée. */
export function addToPack(n: number, kind: OreKind = "iron"): number {
    if (state.ending) return 0;
    const add = Math.max(0, Math.min(n, state.packCap - state.pack));
    state.pack += add;
    state.packMix[kind] += add;
    return add;
}
/** Verse le sac dans le wagon à quai. Renvoie la quantité versée (0 si rien, -1 si impossible). */
export function depositPack(): number {
    if (state.ending) return -1;
    if (state.cartBusy) { return -1; }
    if (state.pack < 1) { return 0; }
    const room = state.cartCapacity - state.currentOre;
    if (room < 1) { return -1; }
    const n = Math.min(Math.floor(state.pack), Math.floor(room));
    addMix(state.convoyMix, takeMix(state.packMix, state.pack, n));
    state.pack -= n;
    state.currentOre += n;
    return n;
}
/** Prend le minerai stocké dans l'extracteur pour le mettre dans le sac. */
export function takeFromExtractor(): number {
    if (state.extractorOre < 1) { return 0; }
    const n = Math.min(Math.floor(state.extractorOre), Math.floor(state.packCap - state.pack));
    if (n < 1) { return 0; }
    state.extractorOre -= n;
    state.pack += n;
    state.packMix.iron += n;                  // l'extracteur de la galerie principale extrait du fer
    return n;
}
/** Le wagon est arrivé à l'extracteur : il se charge. */
bus.on("EXTRACTOR_LOAD", () => {
    const n = Math.min(Math.floor(state.extractorOre), Math.floor(state.cartCapacity - state.currentOre));
    if (n > 0) { state.extractorOre -= n; state.currentOre += n; state.convoyMix.iron += n; }
});

/** Verrous posés par d'autres parties du jeu : pendant la visite de l'inspecteur, sa draisine occupe la voie. */
export const locks = { convoy: false };

export function dispatch(): boolean {
    // la draisine de l'inspecteur est sur la voie : on dit pourquoi le levier ne répond pas
    if (!state.ending && locks.convoy && state.currentOre >= 1) bus.emit("NOTICE", { t: "Voie occupée par la draisine de l'inspecteur", kind: "tip" });
    if (state.ending || state.cartBusy || locks.convoy) return false;
    if (state.riding) { return false; }
    if (state.currentOre < 1) { return false; }
    // un wagon déraillé bloque le départ (voir gameplay/Accidents.ts)
    if (state.wagonDerailed > 0) { bus.emit("NOTICE", { t: "Un wagon a déraillé", s: "Remettez-le sur les rails (cliquez sur le wagon) avant d'envoyer le convoi.", kind: "warn" }); return false; }
    state.cartBusy = true;
    bus.emit("TRIGGER_DISPATCH");
    return true;
}

bus.on("CART_PROCESS", () => {
    const sent = Math.floor(state.currentOre);
    // wagon trafiqué par l'opposition trahie : une partie du minerai disparaît avant d'arriver au Parti
    const ore = Math.floor(sent * (1 - state.skim));
    // chaque sorte de minerai a son prix : on compte combien il y en a de chaque dans ce qui arrive
    const mix = shareOf(state.convoyMix, ore);
    const value = (Object.keys(mix) as OreKind[]).reduce((s, k) => s + mix[k] * ORE_PRICE[k], 0) * sortBonus();
    const gain = Math.round(value * (1 - WAR_TAX));
    state.convoyMix = emptyMix();
    state.roubles += gain;
    state.totalDelivered += ore;
    state.currentOre = 0;
    shipDynamite();
    bus.emit("DELIVERED", { ore, gain, lost: sent - ore, mix });
});
/** Le Parti envoie de la dynamite à mesure que la production avance (minerai livré cumulé). */
export const DYNAMITE_AT = [25, 90, 200, 380];
function shipDynamite(): void {
    while (state.dynSent < DYNAMITE_AT.length && state.totalDelivered >= DYNAMITE_AT[state.dynSent]) {
        state.dynSent++;
        state.dynamite++;
        bus.emit("DYNAMITE_SENT", state.dynamite);
        // grand message (Notice.ts) : la dynamite va directement dans le stock, il n'y a rien à ramasser
        bus.emit("NOTICE", { t: "Le Parti vous envoie de la dynamite", s: "Elle est dans votre stock. Approchez-vous d'un panneau « dynamite ici » et cliquez dessus pour faire sauter l'éboulis." });
    }
}
/** Retire un bâton de dynamite du stock. */
export function useDynamite(): boolean {
    if (state.dynamite < 1) return false;
    state.dynamite--;
    return true;
}
bus.on("CART_READY", () => { state.cartBusy = false; });

export function applyEffects(e: Effects): void {
    if (e.roubles) state.roubles = Math.max(0, state.roubles + e.roubles);
    if (e.health) state.familyHealth = clamp(state.familyHealth + e.health);
    if (e.morale) state.familyMorale = clamp(state.familyMorale + e.morale);
    if (e.suspicion) state.stateSuspicion = clamp(state.stateSuspicion + e.suspicion);
    checkEndings();
}

export function buyUpgrade(id: UpgradeId): boolean {
    const u = UPGRADES.find(x => x.id === id)!;
    const lvl = state.lv[id];
    const cost = upgradeCost(u, lvl);
    if (lvl >= u.max || state.roubles < cost) return false;
    if (id === "relay" && state.lv.drill < 1) { toast("Installez d'abord l'extracteur automatique."); return false; }
    if (id === "planks" && state.lv.bin < 4) { toast("Achetez d'abord les 5 wagons de minerai."); return false; }
    if (id === "drill2" && state.lv.drill < 1) { toast("Installez d'abord l'extracteur automatique."); return false; }
    if (u.zone && !state.zones.includes(u.zone)) { toast("Ouvrez d'abord cette partie de la mine à la dynamite."); return false; }
    state.roubles -= cost;
    state.lv[id]++;
    recompute();
    bus.emit("UPGRADED", id);
    return true;
}

/** Termine la partie sur la fin « id » (une seule fois). */
export function end(id: EndingId): void {
    if (state.ending) return;
    state.ending = id;
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    bus.emit("ENDING", id);
}
function checkEndings(): void {
    if (state.ending) return;
    // la famille n'a pas survécu, ou elle vous a renié (Micha parle à son maître d'école) : le Parti vous arrête
    if (state.familyHealth <= 0) end("goulag_mourning");
    else if (state.familyMorale <= 0) end("goulag_family");
    else if (state.stateSuspicion >= 100) end("goulag");
}
export const checkEndingsNow = checkEndings;

let brigadeAcc = 0;            // minerai en cours d'extraction par la brigade (moins d'une unité)
let autoT = 0;                 // attente avant le départ automatique du convoi plein
export function tick(dt: number): void {
    if (state.ending) return;
    state.playTime += dt;
    // l'extracteur automatique remplit sa trémie
    if (state.lv.drill > 0 && state.machineBroken === 0) state.extractorOre = Math.min(state.extractorCap, state.extractorOre + state.autoMineRate * dt);
    // brigade de choc : des ouvriers remplissent le sac du contremaître
    if (state.packRate > 0) {
        // on n'ajoute au sac que des minerais entiers (sinon un coup de pioche affichait « +11,0652… »)
        brigadeAcc = Math.min(5, brigadeAcc + state.packRate * dt);
        const add = Math.min(Math.floor(state.packCap - state.pack), Math.floor(brigadeAcc));
        if (add > 0) { brigadeAcc -= add; state.pack += add; state.packMix.iron += add; }
    }
    // aiguilleur (achat « signal ») : convoi plein et à quai, il part tout seul après une seconde et demie
    if (state.lv.signal > 0 && !state.cartBusy && !state.riding && state.wagonDerailed === 0 && state.currentOre >= state.cartCapacity - 0.01) {
        autoT += dt;
        if (autoT >= 1.5) { autoT = 0; dispatch(); }   // départ en silence, sans message
    } else autoT = 0;
    saveT += dt;
    if (saveT > 5) { saveT = 0; save(); }
}
