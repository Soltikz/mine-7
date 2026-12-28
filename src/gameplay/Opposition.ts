import { bus } from "../core/EventBus.ts";
import { applyEffects, end, state, toast } from "../core/GameState.ts";
import { pushLetter, type Letter, type LetterOption } from "./NarrativeEngine.ts";
import { extendPlan } from "./Plan.ts";
import { forceInspection } from "./Inspection.ts";

/* Le réseau d'opposition (fin 2).
   Un ancien codétenu de Volkov au Goulag, « Sérioja », fait passer des lettres cachées dans le wagon qui revient
   de la surface. Chaque lettre propose une mission. Lue, la lettre reste sur vous : il faut la brûler au poêle
   avant qu'un inspecteur ne la trouve. Pour chaque lettre on peut :
   - accepter la mission (un peu de suspicion) ;
   - refuser (deux refus et le réseau coupe le contact) ;
   - dénoncer le réseau au Parti : prime de 150 ₽ ou 1 min 30 de plus sur le Plan… mais le réseau se venge
     en posant un double fond sous le premier wagon, qui vole un quart de chaque livraison.
   Quatre missions réussies : le réseau organise votre passage à l'Ouest, avec votre famille si elle vous suit. */

export const MISSIONS = ["message", "minerai", "fugitif", "dynamite"] as const;
const ORE_GOAL = 40;              // minerai à mettre de côté pour la mission « minerai »
const FUGITIVE_TIME = 180;        // temps à garder l'opposant caché
const FAMILY_TIME = 150;          // dernière mission : cacher la famille avant le départ
const FIRST_CONTACT = 300;        // première lettre du réseau après 5 minutes de jeu
let revengeT = -1;                // compte à rebours avant que l'opposition trahie ne trafique le wagon

const TEXTS: Record<string, [string, string]> = {
    message: ["Un vieil ami",
        "Volkov,\n\nTu te souviens de moi : la baraque 12, l'hiver 1951. Nous sommes quelques-uns à ne pas avoir oublié.\n\nGlisse le papier ci-joint dans le prochain convoi. Personne ne le cherchera sous le minerai.\n\n— S."],
    minerai: ["Le minerai des autres",
        `Volkov,\n\nLe minerai que tu livres part fabriquer leurs fusées. Mets-en ${ORE_GOAL} unités de côté dans ta planque, derrière les planches. Nous les prendrons au prochain retour du convoi.\n\nAttention : ce qui n'est pas livré manque au Plan.\n\n— S.`],
    fugitif: ["Un homme à cacher",
        "Volkov,\n\nUn camarade est recherché. Cache-le trois minutes dans ta planque, le temps que nos gens arrivent.\n\nIls viendront fouiller, c'est certain. Ferme bien les planches.\n\n— S."],
    dynamite: ["La dernière caisse",
        "Volkov,\n\nIl nous faut une caisse de dynamite du Parti. Dépose-la dans ta planque : nous la prendrons au prochain retour du convoi.\n\nAprès cela, nous serons quittes, et nous préparerons ton départ.\n\n— S."],
};

/** La lettre du réseau pour la mission en cours (ou le départ quand les 4 missions sont faites). */
function sendLetter(): void {
    const net = state.net;
    net.mission = "letter";             // une lettre attend : pas d'autre en même temps
    if (net.done >= MISSIONS.length) { departureLetter(); return; }
    const id = MISSIONS[net.done];
    const [title, text] = TEXTS[id];
    const options: LetterOption[] = [
        { label: "Accepter la mission", effects: { suspicion: 3 }, act: () => accept(id) },
        { label: "Refuser", effects: {}, act: refuse },
        { label: "Dénoncer au Parti (prime de 150 ₽)", effects: { roubles: 150, suspicion: -10 }, act: () => betray() },
        { label: "Dénoncer au Parti (1 min 30 de plus sur le Plan)", effects: { suspicion: -10 }, act: () => { extendPlan(90); betray(); } },
    ];
    pushLetter(secret("net" + net.done, title, text, options));
    bus.emit("NET_CHANGED");
}
function secret(id: string, title: string, text: string, options: LetterOption[]): Letter {
    return { id, kind: "secret", from: "Glissée sous le minerai du wagon", title, text, options };
}

function accept(id: string): void {
    const net = state.net;
    net.mission = id; net.prog = 0;
    state.secretNote = true;            // la lettre est dans votre poche : à brûler au poêle
    if (id === "fugitif") hideSomeone();
    toast("La lettre est dans votre poche. Brûlez-la au poêle avant qu'on ne la trouve.");
}
function refuse(): void {
    const net = state.net;
    net.refused++;
    net.mission = null;
    state.secretNote = true;
    if (net.refused >= 2) { net.status = "closed"; toast("Le réseau ne vous écrira plus."); }
    else net.nextLetter = 200;
}
/** Dénoncer : le réseau est démantelé… mais ses amis se vengent sur le wagon une minute plus tard. */
function betray(): void {
    const net = state.net;
    net.status = "betrayed";
    net.mission = null;
    revengeT = 60;
    toast("Le Parti vous remercie de votre vigilance.");
}
/** Cacher quelqu'un dans la planque : elle s'ouvre, et une inspection arrive forcément pendant ce temps. */
function hideSomeone(harsh = false): void {
    state.hidFugitive = true;
    state.hideoutOpen = true;
    forceInspection(40 + Math.random() * 50, harsh ? 20 : 30);
}

/** Mission réussie : merci du réseau, puis la lettre suivante un peu plus tard. */
function complete(): void {
    const net = state.net;
    net.done++;
    net.mission = null; net.prog = 0;
    applyEffects({ suspicion: 3 });
    toast(`Le réseau a reçu votre aide (${net.done} / ${MISSIONS.length}).`);
    net.nextLetter = net.done >= MISSIONS.length ? 45 : 150 + Math.random() * 60;
    bus.emit("NET_CHANGED");
}

/** Les 4 missions sont faites : le réseau propose le départ. La famille ne suit que si elle vous fait encore confiance. */
function departureLetter(): void {
    if (state.familyMorale >= 40) {
        pushLetter(secret("depart", "Cette nuit",
            "Volkov,\n\nUn camion bâché attendra à la sortie du puits, cette nuit. Nadia et les enfants sont prévenus : ils viennent avec toi.\n\nNe prends rien. Ne dis rien.\n\n— S.",
            [{ label: "Partir avec les miens", effects: {}, act: () => end("escape") }]));
        return;
    }
    pushLetter(secret("depart", "Nadia ne veut pas venir",
        "Volkov,\n\nTout est prêt, mais ta femme refuse de partir. Elle dit qu'elle ne te connaît plus.\n\nNous pouvons cacher ta famille dans ta planque jusqu'au départ, le temps que tu lui parles. C'est très risqué : ils fouilleront.\n\nOu tu pars seul, cette nuit.\n\n— S.",
        [
            { label: "Cacher ma famille et tenter de la convaincre", effects: {}, act: () => { state.net.mission = "famille"; state.net.prog = 0; state.secretNote = true; hideSomeone(true); } },
            { label: "Partir seul", effects: {}, act: () => end("escape_alone") },
        ]));
}

/** Clic sur la planque : l'ouvrir, y déposer ce que demande la mission, ou la refermer. */
export function useHideout(): void {
    if (!state.hideoutOpen) { state.hideoutOpen = true; return; }
    const m = state.net.mission;
    if (m === "minerai" && state.pack >= 1 && state.hidOre < ORE_GOAL) {
        const n = Math.min(Math.floor(state.pack), ORE_GOAL - state.hidOre);
        state.pack -= n; state.hidOre += n;
        toast(`Minerai mis de côté : ${state.hidOre} / ${ORE_GOAL}.`);
        return;
    }
    if (m === "dynamite" && state.hidDynamite === 0) {
        if (state.dynamite < 1) { toast("Il vous faut une caisse de dynamite : le Parti en envoie à mesure des livraisons."); return; }
        state.dynamite--; state.hidDynamite = 1;
        toast("La caisse de dynamite est dans la planque.");
        return;
    }
    state.hideoutOpen = false;
}

/* le message part avec le convoi ; le minerai et la dynamite sont récupérés quand le convoi revient */
bus.on("TRIGGER_DISPATCH", () => { if (state.net.mission === "message") complete(); });
bus.on("CART_READY", () => {
    const m = state.net.mission;
    if (m === "minerai" && state.hidOre >= ORE_GOAL) { state.hidOre = 0; complete(); }
    else if (m === "dynamite" && state.hidDynamite > 0) { state.hidDynamite = 0; complete(); }
});
bus.on("RESET", () => { revengeT = -1; });

/** Le joueur arrache le double fond du wagon : la fuite de minerai s'arrête. */
export function repairWagon(): void {
    if (state.skim <= 0) return;
    state.skim = 0;
    toast("Vous arrachez le double fond : le minerai n'ira plus à l'opposition.");
}

/** Appelé à chaque image pendant la partie. */
export function updateOpposition(dt: number): void {
    if (state.ending) return;
    const net = state.net;
    // vengeance après une dénonciation
    if (revengeT > 0) { revengeT -= dt; if (revengeT <= 0) state.skim = 0.25; }
    if (net.status === "none") {
        if (state.playTime >= FIRST_CONTACT) { net.status = "open"; sendLetter(); }
        return;
    }
    if (net.status !== "open") return;
    if (net.mission === null) {
        net.nextLetter -= dt;
        if (net.nextLetter <= 0) sendLetter();
        return;
    }
    // missions où il faut tenir un certain temps avec quelqu'un dans la planque
    if (net.mission === "fugitif" || net.mission === "famille") {
        net.prog += dt;
        const goal = net.mission === "fugitif" ? FUGITIVE_TIME : FAMILY_TIME;
        if (net.prog >= goal) {
            state.hidFugitive = false;
            if (net.mission === "famille") { end("escape"); return; }
            toast("L'homme est reparti dans la nuit.");
            complete();
        }
    }
}
