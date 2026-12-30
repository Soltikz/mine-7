import { audioOut } from "./IntroSound.ts";

/* Le son du poste de radio, fabriqué à la volée avec Web Audio (aucun fichier de musique) :
   - « music » : trois airs populaires originaux (une valse, une marche, un chant de la steppe),
     joués à l'accordéon (deux dents de scie un peu désaccordées, avec vibrato) sur une basse « oum-pa-pa » ;
   - « gym »   : la marche jouée au piano (notes courtes qui s'éteignent vite), pour la culture physique ;
   - « foreign » : la station interdite, couverte par un brouillage qui siffle et ondule ;
   - « moscow » : seulement un léger souffle entre deux annonces.
   Tout passe par un filtre passe-bande (on n'entend ni les graves ni les aigus : c'est un vieux poste)
   et par un gain dont le volume baisse quand on s'éloigne du bureau (setRadioLevel). */

export type Bed = "moscow" | "music" | "gym" | "foreign";

/** Un air : tempo (temps par minute), temps par mesure, accords (un par mesure), mélodie [note MIDI, durée en temps] (0 = silence). */
interface Tune { bpm: number; beats: number; chords: string[]; melody: [number, number][] }

/* Accords : note de basse (MIDI) et les deux autres notes de l'accord. */
const CHORD: Record<string, [number, number, number]> = {
    Am: [45, 60, 64], Dm: [50, 62, 65], E: [40, 59, 64], Gm: [43, 62, 67], A: [45, 61, 64],
    Em: [40, 59, 67], D: [50, 62, 66], G: [43, 59, 62], C: [48, 60, 64], B: [47, 63, 66],
};

const TUNES: Tune[] = [
    // « Valse de l'Oural » (la mineur, à trois temps)
    { bpm: 150, beats: 3, chords: ["Am", "Am", "Dm", "Am", "E", "E", "Am", "Am", "Dm", "Dm", "Am", "Am", "E", "E", "Am", "Am"],
      melody: [[76, 2], [72, 1], [69, 2], [72, 1], [74, 2], [77, 1], [76, 3], [71, 2], [74, 1], [76, 2], [74, 1], [72, 2], [71, 1], [69, 3],
               [77, 2], [76, 1], [74, 2], [77, 1], [76, 2], [72, 1], [69, 3], [68, 2], [71, 1], [76, 2], [74, 1], [72, 1], [71, 1], [68, 1], [69, 3]] },
    // « Marche des brigades » (ré mineur, à quatre temps)
    { bpm: 112, beats: 4, chords: ["Dm", "Dm", "Gm", "A", "Dm", "Gm", "A", "Dm"],
      melody: [[74, 1], [74, 0.5], [76, 0.5], [77, 1], [74, 1], [81, 2], [77, 1], [74, 1], [79, 1], [82, 1], [81, 1], [79, 1], [76, 3], [69, 1],
               [74, 1], [77, 0.5], [81, 0.5], [86, 1], [84, 1], [82, 1], [81, 1], [79, 1], [77, 1], [76, 1], [79, 1], [77, 1], [76, 1], [74, 3], [0, 1]] },
    // « Chant de la steppe » (mi mineur, lent)
    { bpm: 84, beats: 4, chords: ["Em", "C", "D", "G", "C", "Am", "B", "Em"],
      melody: [[71, 2], [76, 1], [79, 1], [81, 2], [79, 1], [76, 1], [78, 2], [74, 1], [78, 1], [79, 4],
               [76, 2], [79, 1], [76, 1], [72, 2], [76, 1], [69, 1], [71, 1], [75, 1], [78, 1], [81, 1], [76, 4]] },
];

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

let bed: Bed | null = null;
let out: GainNode | null = null;          // volume du poste (distance au bureau)
let bus: AudioNode | null = null;         // entrée commune (avant le filtre « vieux poste »)
let hiss: AudioBufferSourceNode | null = null;
let jam: { src: AudioBufferSourceNode; lfo: OscillatorNode } | null = null;
let timer = 0;                            // minuterie qui programme les notes à l'avance
let tuneI = 0, playsLeft = 0, noteI = 0, nextAt = 0, bar = 0, barAt = 0;

/** Démarre le son d'une station (et coupe la précédente). */
export function startBed(b: Bed): void {
    stopBed();
    const a = audioOut();
    if (!a) return;
    const { ctx, master } = a;
    bed = b;
    out = ctx.createGain(); out.gain.value = 0;
    // le « vieux poste » : passe-bande et légère saturation
    const band = ctx.createBiquadFilter(); band.type = "bandpass"; band.frequency.value = 1100; band.Q.value = 0.6;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(2 * x); }
    shaper.curve = curve;
    band.connect(shaper).connect(out).connect(master);
    bus = band;
    // souffle permanent du poste (plus fort sur la station brouillée)
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.002 ? 1 : 0.25);   // quelques craquements
    hiss = ctx.createBufferSource(); hiss.buffer = buf; hiss.loop = true;
    const hg = ctx.createGain(); hg.gain.value = b === "foreign" ? 0.1 : 0.035;
    hiss.connect(hg).connect(bus); hiss.start();
    if (b === "foreign") {
        // brouillage : un sifflement dont la hauteur monte et descend sans cesse
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 8;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 3.2;
        const depth = ctx.createGain(); depth.gain.value = 500;
        lfo.connect(depth).connect(f.frequency);
        const g = ctx.createGain(); g.gain.value = 2.4;
        src.connect(f).connect(g).connect(bus); src.start(); lfo.start();
        jam = { src, lfo };
    }
    if (b === "music" || b === "gym") {
        tuneI = b === "gym" ? 1 : Math.floor(Math.random() * TUNES.length);
        playsLeft = 2; noteI = 0; bar = 0;
        nextAt = barAt = ctx.currentTime + 0.6;
        timer = window.setInterval(schedule, 150);
    }
}

/** Coupe le son du poste. */
export function stopBed(): void {
    if (timer) { clearInterval(timer); timer = 0; }
    try { hiss?.stop(); jam?.src.stop(); jam?.lfo.stop(); } catch { /* déjà arrêté */ }
    hiss = null; jam = null;
    out?.disconnect(); out = null; bus = null; bed = null;
}

/** Volume du poste, de 0 à 1 (appelé à chaque image : distance au bureau, voix qui parle par-dessus…). */
export function setRadioLevel(v: number): void {
    const a = audioOut();
    if (!out || !a) return;
    out.gain.setTargetAtTime(v * 0.5, a.ctx.currentTime, 0.15);
}

/** Programme les notes de la seconde à venir (appelé toutes les 150 ms). */
function schedule(): void {
    const a = audioOut();
    if (!a || !bus || !bed) return;
    const { ctx } = a;
    const piano = bed === "gym";
    const tune = TUNES[tuneI];
    const beat = 60 / tune.bpm * (piano ? 1.15 : 1);
    while (nextAt < ctx.currentTime + 1) {
        // accompagnement : une mesure entière programmée dès qu'on y entre
        while (barAt <= nextAt && bar < tune.chords.length) {
            const [root, n1, n2] = CHORD[tune.chords[bar]];
            for (let k = 0; k < tune.beats; k++) {
                const at = barAt + k * beat;
                if (k === 0 || (tune.beats === 4 && k === 2)) bass(at, hz(k === 0 ? root : root + 7), beat * 0.9);
                else { note(at, hz(n1), beat * 0.45, 0.05, piano); note(at, hz(n2), beat * 0.45, 0.05, piano); }
            }
            bar++; barAt += tune.beats * beat;
        }
        if (noteI >= tune.melody.length) {
            // air fini : on le rejoue une fois, puis on passe au suivant après un petit silence
            playsLeft--;
            if (playsLeft <= 0 && !piano) { tuneI = (tuneI + 1) % TUNES.length; playsLeft = 2; }
            const t2 = TUNES[tuneI];
            noteI = 0; bar = 0;
            nextAt = barAt = Math.max(nextAt, barAt) + (playsLeft === 2 ? 2.5 : 0);
            if (t2 !== tune) return;           // nouveau tempo : on reprendra au prochain appel
            continue;
        }
        const [m, len] = tune.melody[noteI++];
        if (m > 0) note(nextAt, hz(m), len * beat * 0.95, 0.16, piano, true);
        nextAt += len * beat;
    }
}

/** Une note : accordéon (deux dents de scie désaccordées, vibrato, son tenu) ou piano (attaque franche, s'éteint vite). */
function note(at: number, f: number, dur: number, vol: number, piano: boolean, lead = false): void {
    const a = audioOut();
    if (!a || !bus) return;
    const { ctx } = a;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    if (piano) {
        g.gain.exponentialRampToValueAtTime(vol * 1.3, at + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, at + Math.min(1.4, dur + 0.6));
    } else {
        g.gain.exponentialRampToValueAtTime(vol, at + 0.04);
        g.gain.setValueAtTime(vol, at + Math.max(0.05, dur - 0.06));
        g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    }
    g.connect(bus);
    const types: OscillatorType[] = piano ? ["triangle", "sine"] : ["sawtooth", "sawtooth"];
    const detune = piano ? [0, 1200] : [-7, 7];
    const end = at + (piano ? Math.min(1.5, dur + 0.7) : dur + 0.05);
    for (let i = 0; i < 2; i++) {
        const o = ctx.createOscillator();
        o.type = types[i]; o.frequency.value = f; o.detune.value = detune[i];
        if (lead && !piano) {
            // vibrato de l'accordéon
            const lfo = ctx.createOscillator(); lfo.frequency.value = 5.5;
            const dg = ctx.createGain(); dg.gain.value = 6;
            lfo.connect(dg).connect(o.detune); lfo.start(at); lfo.stop(end);
        }
        const og = ctx.createGain(); og.gain.value = i === 0 ? 1 : 0.35;
        o.connect(og).connect(g); o.start(at); o.stop(end);
    }
}

/** Une note de basse (triangle, un peu plus forte). */
function bass(at: number, f: number, dur: number): void {
    const a = audioOut();
    if (!a || !bus) return;
    const { ctx } = a;
    const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = f * 2;   // une octave plus haut : le vieux poste n'a pas de graves
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.22, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(bus); o.start(at); o.stop(at + dur + 0.05);
}
