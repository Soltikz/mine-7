import letters from "../data/letters.json";
import { bus } from "../core/EventBus.ts";
import { applyEffects, state, type Effects } from "../core/GameState.ts";

/* Le courrier posé sur le bureau : lettres de la famille, ordres du Parti, messages du réseau d'opposition.
   Il n'y a plus de jours : une lettre de la famille arrive à intervalle régulier (LETTER_EVERY) ;
   le Parti et le réseau ajoutent les leurs quand il se passe quelque chose (Plan, inspection, mission…).
   Une lettre « de la famille » laissée sans réponse quand la suivante arrive pèse sur le moral. */

export interface LetterOption {
    label: string; effects: Effects;
    /** Action en plus des effets (missions du réseau, dénonciation…). */
    act?: () => void;
    /** Option grisée tant que cette condition est fausse. */
    can?: () => boolean;
}
export interface Letter {
    /** kind : family (famille), directive (Parti) ou secret (réseau d'opposition, à brûler après lecture). */
    id: string; kind: string; from: string; title: string; text: string;
    /** Temps de jeu minimum avant que la lettre puisse arriver (en minutes). */
    minMin?: number;
    options: LetterOption[];
}

const queue: Letter[] = [];
export const currentLetter = (): Letter | undefined => queue[0];
export const pendingCount = (): number => queue.length;

/** Pose une lettre sur le bureau (elle sera lue après celles déjà en attente). */
export function pushLetter(l: Letter): void { queue.push(l); bus.emit("LETTER_CHANGED"); }

const LETTER_EVERY = 180;     // une lettre de la famille toutes les 3 minutes
let letterT = 150;            // la première arrive après 2 min 30 (le temps de gagner un peu d'argent)
let decayT = 0;               // usure de la famille (froid, faim…) : -1 santé et -1 moral par minute

bus.on("RESET", () => { queue.length = 0; letterT = 150; decayT = 0; bus.emit("LETTER_CHANGED"); });

/** Tire une lettre de la famille qui n'a pas encore été envoyée. */
function familyLetter(): void {
    // une lettre de la famille restée sans réponse : la famille se sent abandonnée
    const ignored = queue.filter(l => l.kind === "family").length;
    if (ignored > 0) applyEffects({ morale: -4 * ignored });
    const min = state.playTime / 60;
    const pool = (letters as Letter[]).filter(l => !state.usedLetters.includes(l.id) && (l.minMin ?? 0) <= min);
    if (pool.length === 0) return;
    const l = pool[Math.floor(Math.random() * pool.length)];
    state.usedLetters.push(l.id);
    pushLetter(l);
}

/** Lettres d'alerte, chacune envoyée une seule fois. */
function warnings(): void {
    const once = (id: string, l: Letter) => {
        if (state.warned.includes(id)) return;
        state.warned.push(id);
        pushLetter(l);
    };
    if (state.stateSuspicion > 60) once("purge", {
        id: "purge", kind: "directive", from: "Comité de sécurité de l'État", title: "Avertissement",
        text: "Votre dossier est examiné. Votre loyauté est mise en doute. Le prochain écart sera le dernier.",
        options: [{ label: "Je suis fidèle au Parti", effects: { suspicion: 4, morale: -3 } }],
    });
    // la famille vous en veut : Micha, chez les Pionniers, pourrait répéter ce qu'il entend à la maison
    if (state.familyMorale < 25) once("micha", {
        id: "micha", kind: "family", from: "Ta femme, Nadejda", title: "Micha a parlé",
        text: "Micha a raconté à son maître d'école que tu ne crois plus au Plan. Il dit qu'un bon Pionnier doit tout dire.\n\nJe ne le reconnais plus. Nous ne te reconnaissons plus.",
        options: [
            { label: "Envoyer 60 ₽ et une longue lettre", effects: { roubles: -60, morale: 18 } },
            { label: "Lui faire peur pour qu'il se taise", effects: { morale: -8, suspicion: 6 } },
        ],
    });
    if (state.familyHealth < 25) once("sante", {
        id: "sante", kind: "family", from: "Ta mère", title: "Ils ont froid",
        text: "Le petit ne se lève plus. Nadia donne sa part de pain aux enfants. S'il te plaît, mon fils.",
        options: [
            { label: "Envoyer 70 ₽ tout de suite", effects: { roubles: -70, health: 25 } },
            { label: "Je ne peux rien envoyer", effects: { health: -5, morale: -6 } },
        ],
    });
}

/** Appelé à chaque image pendant la partie. */
export function updateNarrative(dt: number): void {
    if (state.ending) return;
    letterT -= dt;
    if (letterT <= 0) { letterT = LETTER_EVERY; familyLetter(); }
    decayT += dt;
    if (decayT >= 60) { decayT = 0; applyEffects({ health: -1, morale: -1 }); }
    warnings();
}

export function resolveLetter(i: number): void {
    const l = queue[0];
    if (!l) return;
    const opt = l.options[i];
    if (!opt) return;
    if (opt.effects.roubles && state.roubles + opt.effects.roubles < 0) return;
    if (opt.can && !opt.can()) return;
    queue.shift();
    applyEffects(opt.effects);
    opt.act?.();
    // une lettre annonçant une inspection : l'inspecteur arrive bientôt (voir Inspection.ts)
    if (l.id === "inspecteur") bus.emit("INSPECTION_SOON");
    bus.emit("LETTER_CHANGED");
}
