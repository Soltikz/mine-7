import { INTRO_TEXTS } from "../ui/IntroTexts.ts";
import { CAMP_LINE, ESCAPE, GOULAG, HERO, TRIAL } from "../ui/EndingTexts.ts";
import letters from "./letters.json";
import { DEPART, NET_TEXTS, WARN } from "./LetterTexts.ts";
import { THOUGHTS } from "./Thoughts.ts";
import { KEEPSAKES, RADIO, RADIO_FOREIGN, RADIO_GYM, RADIO_MUSIC } from "./ExtraTexts.ts";

/* Les voix du jeu.
   Chaque texte lu à voix haute a son fichier son, public/voices/<clé>.mp3, fabriqué une seule fois
   par le script tools/voices.mjs (service fish.audio). La clé est calculée à partir de la voix et du texte :
   si on corrige un texte, il suffit de relancer le script, qui ne fabrique que les fichiers manquants.
   Ce fichier ne contient que des données (aucun son n'est joué ici) : il sert au jeu (ui/Voice.ts) et au script. */

/** Les personnages qui parlent. */
export type Who = "narr" | "party" | "agent" | "nadia" | "mother" | "macha" | "seriozha" | "volkov" | "radio" | "foreign";

/** Texte réellement prononcé : sans retours à la ligne, sans signature « — S. », sans « Sérioja : » devant la réplique. */
export function spoken(text: string): string {
    return text.replace(/^[^«:]{1,20}:\s*(?=«)/, "").replace(/—\s*S\.\s*$/, "").replace(/[«»]/g, "")
        .replace(/\s*\n+\s*/g, " ").replace(/\s{2,}/g, " ").trim();
}

/** Clé du fichier son : empreinte (FNV-1a, 32 bits, en hexadécimal) de « voix|texte prononcé ». */
export function voiceKey(who: Who, text: string): string {
    const s = who + "|" + spoken(text);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, "0");
}

/** Qui lit une lettre, d'après son expéditeur. */
export function letterVoice(from: string, kind: string): Who {
    if (kind === "secret") return "seriozha";
    if (/femme/i.test(from)) return "nadia";
    if (/mère/i.test(from)) return "mother";
    if (/fille/i.test(from)) return "macha";
    if (/sécurité/i.test(from)) return "agent";
    return "party";
}

/** Toutes les répliques du jeu, pour le script qui fabrique les voix. */
export function allLines(): { who: Who; text: string }[] {
    const out: { who: Who; text: string }[] = [];
    const add = (who: Who, ...t: string[]) => t.forEach(text => out.push({ who, text }));
    const T = INTRO_TEXTS;
    // cinématique d'introduction et tutoriel
    add("narr", ...T.opening, T.mine, T.convoy, T.upgrades, T.dynamite, T.stakes);
    add("party", T.partyLetter.text, ...T.tuto.steps, T.tuto.done);
    add("nadia", T.familyLetter.text);
    // lettres de la partie
    for (const l of letters as { from: string; kind: string; text: string }[]) add(letterVoice(l.from, l.kind), l.text);
    for (const [, text] of Object.values(NET_TEXTS)) add("seriozha", text);
    add("seriozha", DEPART.family[1], DEPART.refuse[1]);
    for (const w of Object.values(WARN)) add(letterVoice(w.from, "x"), w.text);
    // fins
    add("narr", ...HERO.radio, HERO.convoy, HERO.poster, HERO.hall, HERO.front, HERO.frontBitter, HERO.home, HERO.homeBitter, ...HERO.last, ...HERO.lastBitter);
    add("party", HERO.speech);                                         // le dignitaire, à la tribune
    add("seriozha", ESCAPE.seriozha, ESCAPE.guide);
    add("narr", ESCAPE.border, ESCAPE.last, ESCAPE.lastAlone);
    add("party", ...Object.values(TRIAL.charge), TRIAL.verdict);        // le président du tribunal
    add("narr", CAMP_LINE);
    add("agent", ESCAPE.alarm, GOULAG.order);
    add("narr", ...ESCAPE.family, ...ESCAPE.alone, GOULAG.alarm, GOULAG.last, ...Object.values(GOULAG.why).flat());
    // pensées du contremaître
    for (const list of Object.values(THOUGHTS)) add("volkov", ...list);
    // radio du bureau, et souvenirs réveillés par les objets trouvés dans les décombres
    add("radio", ...RADIO, ...RADIO_MUSIC, ...RADIO_GYM);
    add("foreign", ...RADIO_FOREIGN);
    for (const k of Object.values(KEEPSAKES)) if (k.memory) add("volkov", k.memory);
    return out;
}
