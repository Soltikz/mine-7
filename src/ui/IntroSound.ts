/* Sons du jeu et de la cinématique, fabriqués dans le code avec la Web Audio API du navigateur (aucun fichier son).
   Principe : on part d'un bruit blanc (souffle) ou d'oscillateurs (notes pures), on les filtre pour leur donner
   un timbre, et on règle leur volume dans le temps (enveloppe) : attaque rapide puis extinction.
   Le navigateur n'autorise le son qu'après un geste du joueur : startAudio() est appelé au clic de l'écran de départ. */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let soundVol = 1;          // réglage du joueur (menu pause), de 0 à 1
let windNodes: { src: AudioBufferSourceNode; gain: GainNode; lfo: OscillatorNode } | null = null;

/** Crée le contexte audio (à appeler pendant un clic) et prépare 2 secondes de bruit blanc réutilisable. */
export function startAudio(): void {
    if (ctx) { void ctx.resume(); return; }
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.8 * soundVol;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

/** Volume général des sons (0 à 1), réglé dans le menu pause. */
/** Le contexte audio et le volume général, pour les modules qui fabriquent leurs propres sons (ui/RadioMusic.ts). */
export const audioOut = (): { ctx: AudioContext; master: GainNode } | null => (ctx && master ? { ctx, master } : null);
export function setSoundVolume(v: number): void { soundVol = v; if (master) master.gain.value = 0.8 * v; }

/** Source de bruit blanc qui commence à l'instant « at ». */
function noise(at: number, loop = false): AudioBufferSourceNode {
    const s = ctx!.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = loop;
    s.start(at, Math.random() * 1.5);
    return s;
}
/** Enveloppe de volume : montée en « a » secondes jusqu'à « peak », puis extinction exponentielle en « d » secondes. */
function env(at: number, peak: number, a: number, d: number): GainNode {
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + a);
    g.gain.exponentialRampToValueAtTime(0.0001, at + a + d);
    g.connect(master!);
    return g;
}
/** Filtre (passe-bas, passe-haut ou passe-bande) placé entre une source et une enveloppe. */
function filter(type: BiquadFilterType, freq: number, q = 1): BiquadFilterNode {
    const f = ctx!.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    return f;
}
const now = () => ctx!.currentTime;

/** Vent dans les galeries : bruit filtré en passe-bas dont la fréquence ondule lentement (souffle qui va et vient). */
export const windRunning = (): boolean => !!windNodes;
export function windStart(vol = 0.22): void {
    if (!ctx || windNodes) return;
    const src = noise(now(), true);
    const f = filter("lowpass", 380, 0.7);
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 0.12; depth.gain.value = 220;
    lfo.connect(depth).connect(f.frequency);
    lfo.start();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now());
    gain.gain.exponentialRampToValueAtTime(vol, now() + 2.5);
    src.connect(f).connect(gain).connect(master!);
    windNodes = { src, gain, lfo };
}
/** Coupe le vent en fondu. */
export function windStop(fade = 1.2): void {
    if (!ctx || !windNodes) return;
    const w = windNodes; windNodes = null;
    w.gain.gain.cancelScheduledValues(now());
    w.gain.gain.setValueAtTime(Math.max(0.0001, w.gain.gain.value), now());
    w.gain.gain.exponentialRampToValueAtTime(0.0001, now() + fade);
    w.src.stop(now() + fade + 0.05); w.lfo.stop(now() + fade + 0.05);
}

/** Frappe de machine à écrire : claquement très court de bruit aigu. */
export function typeClick(): void {
    if (!ctx) return;
    const t = now();
    noise(t).connect(filter("highpass", 2500)).connect(env(t, 0.25 + Math.random() * 0.1, 0.002, 0.03));
}
/** Feuille de papier dépliée : souffle en passe-bande qui monte et redescend. */
export function paper(): void {
    if (!ctx) return;
    const t = now();
    noise(t).connect(filter("bandpass", 1800, 0.8)).connect(env(t, 0.18, 0.12, 0.35));
}
/** Coup de tampon : choc grave (note qui chute de 140 à 50 Hz) et petit bruit d'impact. */
export function stamp(): void {
    if (!ctx) return;
    const t = now();
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.15);
    o.connect(env(t, 0.6, 0.005, 0.2)); o.start(t); o.stop(t + 0.3);
    noise(t).connect(filter("lowpass", 900)).connect(env(t, 0.3, 0.003, 0.08));
}
/** Coup de pioche sur la roche : sons métalliques (fréquences non harmoniques) qui s'éteignent vite + éclat de roche. */
export function pickHit(): void {
    if (!ctx) return;
    const t = now();
    for (const [f, v] of [[1870, 0.12], [3110, 0.08], [4630, 0.05]] as [number, number][]) {
        const o = ctx.createOscillator();
        o.type = "triangle"; o.frequency.value = f * (0.97 + Math.random() * 0.06);
        o.connect(env(t, v, 0.002, 0.35)); o.start(t); o.stop(t + 0.45);
    }
    noise(t).connect(filter("bandpass", 1200, 0.6)).connect(env(t, 0.35, 0.002, 0.12));
}
/** Levier et attelages : choc métallique grave (« clonk »). */
export function clunk(): void {
    if (!ctx) return;
    const t = now();
    const o = ctx.createOscillator();
    o.type = "square"; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.2);
    o.connect(filter("lowpass", 600)).connect(env(t, 0.25, 0.004, 0.25)); o.start(t); o.stop(t + 0.35);
    noise(t).connect(filter("bandpass", 700, 1.5)).connect(env(t, 0.2, 0.003, 0.1));
}
/** Wagon qui déraille : un gros choc sourd, de la tôle qui se tord et qui racle, puis deux rebonds métalliques. */
export function crash(): void {
    if (!ctx) return;
    const t = now();
    // le choc : bruit grave et note très basse
    noise(t).connect(filter("lowpass", 420, 0.8)).connect(env(t, 0.9, 0.004, 0.7));
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.5);
    o.connect(env(t, 0.6, 0.004, 0.6)); o.start(t); o.stop(t + 0.8);
    // la tôle : notes métalliques désaccordées, à chaque rebond un peu moins fort
    for (const [d, v] of [[0, 0.22], [0.28, 0.13], [0.5, 0.07]]) {
        for (const f of [310, 467, 741, 1130]) {
            const m = ctx.createOscillator();
            m.type = "square"; m.frequency.value = f * (0.95 + Math.random() * 0.1);
            m.connect(filter("lowpass", 2200)).connect(env(t + d, v * 0.5, 0.002, 0.3)); m.start(t + d); m.stop(t + d + 0.45);
        }
        noise(t + d).connect(filter("bandpass", 1500, 0.8)).connect(env(t + d, v * 1.6, 0.002, 0.16));
    }
    // le raclement sur les traverses
    noise(t + 0.1).connect(filter("bandpass", 2600, 3)).connect(env(t + 0.1, 0.16, 0.05, 0.8));
}
/** Convoi qui roule : grondement grave pendant « dur » secondes, ponctué du « tac-tac » des jonctions de rail. */
export function rumble(dur = 3): void {
    if (!ctx) return;
    const t = now();
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.6);
    g.gain.setValueAtTime(0.3, t + dur - 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(master!);
    const src = noise(t, true);
    src.connect(filter("lowpass", 160, 0.8)).connect(g);
    src.stop(t + dur + 0.1);
    for (let k = 0.4; k < dur - 0.4; k += 0.42) {
        const c = noise(t + k);
        c.connect(filter("bandpass", 900, 2)).connect(env(t + k, 0.12, 0.003, 0.05));
        c.stop(t + k + 0.1);
    }
}
/** Explosion lointaine : bruit grave qui s'éteint lentement + note très basse (on la « sent » plus qu'on ne l'entend). */
export function boom(): void {
    if (!ctx) return;
    const t = now();
    noise(t).connect(filter("lowpass", 220, 0.7)).connect(env(t, 0.9, 0.01, 1.8));
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(60, t); o.frequency.exponentialRampToValueAtTime(30, t + 1.2);
    o.connect(env(t, 0.5, 0.01, 1.3)); o.start(t); o.stop(t + 1.5);
}
/** Accord solennel (ré mineur, comme des cuivres lointains) pour le titre : notes en dents de scie adoucies.
    « notes » permet un autre accord (ré majeur, plus glorieux, pour la fin du héros). */
export const MINOR = [146.8, 174.6, 220.0, 293.7];
export const MAJOR = [146.8, 185.0, 220.0, 293.7];
export function chord(dur = 4, notes = MINOR): void {
    if (!ctx) return;
    const t = now();
    for (const f of notes) {
        for (const det of [-3, 3]) {
            const o = ctx.createOscillator();
            o.type = "sawtooth"; o.frequency.value = f; o.detune.value = det;
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.035, t + 0.8);
            g.gain.setValueAtTime(0.035, t + dur - 1.5);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            o.connect(filter("lowpass", 900, 0.5)).connect(g).connect(master!);
            o.start(t); o.stop(t + dur + 0.1);
        }
    }
}
/** Coupe tout en fondu (quand on passe la cinématique). */
export function fadeAll(sec = 0.6): void {
    if (!ctx || !master) return;
    windStop(sec);
    master.gain.cancelScheduledValues(now());
    master.gain.setValueAtTime(master.gain.value, now());
    master.gain.linearRampToValueAtTime(0, now() + sec);
    // on remet le volume ensuite pour les prochaines fois (autres sons du jeu, nouvelle partie)
    master.gain.setValueAtTime(0.8, now() + sec + 1.5);
}


/* ---------- sons du jeu (branchés sur les événements par GameAudio.ts) ---------- */
/** Minerai versé dans le wagon : une cascade de petits cailloux qui s'entrechoquent (un par unité, 12 au plus). */
export function oreDrop(n: number): void {
    if (!ctx) return;
    const t = now();
    const k = Math.min(12, Math.max(3, n));
    for (let i = 0; i < k; i++) {
        const at = t + i * 0.045 + Math.random() * 0.03;
        const c = noise(at);
        c.connect(filter("bandpass", 600 + Math.random() * 900, 3)).connect(env(at, 0.22, 0.002, 0.06 + Math.random() * 0.05));
        c.stop(at + 0.2);
    }
}
/** Paie reçue : deux notes claires de clochette (comme une caisse enregistreuse). */
export function coin(): void {
    if (!ctx) return;
    const t = now();
    for (const [f, d] of [[1320, 0], [1980, 0.09]] as [number, number][]) {
        const o = ctx.createOscillator();
        o.type = "sine"; o.frequency.value = f;
        o.connect(env(t + d, 0.16, 0.003, 0.5)); o.start(t + d); o.stop(t + d + 0.6);
    }
}
/** Pas sur le gravier : petit souffle grave très court. */
export function step(): void {
    if (!ctx) return;
    const t = now();
    const c = noise(t);
    c.connect(filter("lowpass", 420 + Math.random() * 200, 0.8)).connect(env(t, 0.09, 0.004, 0.07));
    c.stop(t + 0.15);
}
/** Goutte d'eau qui tombe dans une flaque : note pure qui monte très vite (« ploc »). */
export function drip(): void {
    if (!ctx) return;
    const t = now();
    const o = ctx.createOscillator();
    o.type = "sine";
    const f0 = 700 + Math.random() * 500;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 2.4, t + 0.06);
    o.connect(env(t, 0.07, 0.002, 0.12)); o.start(t); o.stop(t + 0.2);
}
/** Grincement d'un étai en bois : note grave en dents de scie qui hésite (vibrato lent), très filtrée. */
export function creak(): void {
    if (!ctx) return;
    const t = now();
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(70 + Math.random() * 40, t);
    o.frequency.linearRampToValueAtTime(95 + Math.random() * 50, t + 0.9);
    const lfo = ctx.createOscillator(), dep = ctx.createGain();
    lfo.frequency.value = 14; dep.gain.value = 9;
    lfo.connect(dep).connect(o.frequency);
    o.connect(filter("bandpass", 380, 4)).connect(env(t, 0.05, 0.25, 0.8));
    o.start(t); lfo.start(t); o.stop(t + 1.2); lfo.stop(t + 1.2);
}
/** Petit éboulement lointain : quelques cailloux qui roulent, très bas. */
export function pebbles(): void {
    if (!ctx) return;
    const t = now();
    for (let i = 0; i < 6; i++) {
        const at = t + i * (0.07 + Math.random() * 0.08);
        const c = noise(at);
        c.connect(filter("bandpass", 400 + Math.random() * 400, 2)).connect(env(at, 0.06, 0.002, 0.08));
        c.stop(at + 0.2);
    }
}

/** Sirène d'alerte (inspection) : note qui monte et descend pendant « dur » secondes. */
export function siren(dur = 3): void {
    if (!ctx) return;
    const t = now();
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    for (let k = 0; k < dur; k += 1.2) {
        o.frequency.setValueAtTime(420, t + k);
        o.frequency.linearRampToValueAtTime(760, t + k + 0.6);
        o.frequency.linearRampToValueAtTime(420, t + k + 1.2);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.3);
    g.gain.setValueAtTime(0.07, t + dur - 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(filter("lowpass", 1400, 0.7)).connect(g).connect(master!);
    o.start(t); o.stop(t + dur + 0.05);
}

/* ---------- sons des cinématiques de fin ---------- */
/** Grésillement d'un vieux poste de radio : bruit filtré en passe-bande qui ondule, pendant « dur » secondes. */
export function radio(dur = 3): void {
    if (!ctx) return;
    const t = now();
    const c = noise(t, true);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.3);
    g.gain.setValueAtTime(0.09, t + dur - 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    c.connect(filter("bandpass", 1800, 0.6)).connect(g).connect(master!);
    c.stop(t + dur + 0.1);
}
/** Signal de Spoutnik : des « bip » secs et réguliers (note pure aiguë hachée), « n » fois. */
export function sputnik(n = 8): void {
    if (!ctx) return;
    const t = now();
    for (let i = 0; i < n; i++) {
        const at = t + i * 0.62;
        const o = ctx.createOscillator();
        o.type = "square"; o.frequency.value = 880;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(0.05, at + 0.01);
        g.gain.setValueAtTime(0.05, at + 0.28);
        g.gain.linearRampToValueAtTime(0.0001, at + 0.3);
        o.connect(filter("lowpass", 2400, 0.7)).connect(g).connect(master!);
        o.start(at); o.stop(at + 0.32);
    }
}
/** Porte de fer qu'on claque : choc grave (note qui chute) et cliquetis métallique bref. */
export function doorSlam(): void {
    if (!ctx) return;
    const t = now();
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.5);
    o.connect(env(t, 0.6, 0.005, 0.7)); o.start(t); o.stop(t + 0.8);
    const c = noise(t);
    c.connect(filter("bandpass", 2600, 5)).connect(env(t, 0.18, 0.002, 0.35));
    c.stop(t + 0.5);
}
/** Verre qui se brise : un craquement aigu puis des éclats qui tintent en retombant. */
export function glassBreak(): void {
    if (!ctx) return;
    const t = now();
    const c = noise(t);
    c.connect(filter("highpass", 3000, 0.7)).connect(env(t, 0.3, 0.002, 0.25));
    c.stop(t + 0.4);
    for (let i = 0; i < 9; i++) {
        const at = t + 0.05 + Math.random() * 0.5;
        const o = ctx.createOscillator();
        o.type = "sine"; o.frequency.value = 2500 + Math.random() * 3500;
        o.connect(env(at, 0.05, 0.001, 0.12 + Math.random() * 0.15)); o.start(at); o.stop(at + 0.35);
    }
}

/** Couinement de rat : deux ou trois petits cris très aigus (note qui glisse vers le haut puis retombe). vol : 0 à 1 (distance). */
export function squeak(vol = 1): void {
    if (!ctx || vol <= 0.02) return;
    const t0 = now();
    const n = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
        const t = t0 + i * 0.13;
        const o = ctx.createOscillator();
        o.type = "triangle";
        o.frequency.setValueAtTime(2600, t);
        o.frequency.exponentialRampToValueAtTime(4200, t + 0.04);
        o.frequency.exponentialRampToValueAtTime(3000, t + 0.09);
        o.connect(env(t, 0.06 * vol, 0.005, 0.08));
        o.start(t); o.stop(t + 0.12);
    }
}

/** Applaudissements d'une salle : des centaines de petits claquements (bruit filtré très court), au hasard,
    qui montent, durent « dur » secondes puis s'éteignent. */
export function applause(dur = 5, vol = 0.5): void {
    if (!ctx) return;
    const t0 = now();
    const n = Math.round(dur * 90);
    for (let i = 0; i < n; i++) {
        const at = t0 + Math.random() * dur;
        const k = Math.min(1, (at - t0) / 0.6, (t0 + dur - at) / 1.2);     // montée et extinction
        const src = noise(at);
        src.connect(filter("bandpass", 900 + Math.random() * 1800, 1.6)).connect(env(at, Math.max(0.002, vol * 0.12 * k * (0.5 + Math.random() * 0.5)), 0.003, 0.05));
        src.stop(at + 0.08);
    }
}
/** Flash d'un photographe (ampoule au magnésium) : petit « pop » sec puis un sifflement aigu. */
export function flash(): void {
    if (!ctx) return;
    const t = now(), src = noise(t);
    src.connect(filter("highpass", 2500, 0.8)).connect(env(t, 0.12, 0.002, 0.12));
    src.stop(t + 0.2);
    const o = ctx.createOscillator();
    o.type = "sine"; o.frequency.setValueAtTime(7200, t); o.frequency.exponentialRampToValueAtTime(5200, t + 0.6);
    o.connect(env(t, 0.01, 0.02, 0.6)); o.start(t); o.stop(t + 0.7);
}
/** Pluie contre une vitre : bruit filtré continu, plus quelques gouttes ; s'arrête avec windStop (même canal que le vent). */
export function rain(vol = 0.25): void {
    windStart(vol);
    if (!ctx) return;
    const t0 = now();
    for (let i = 0; i < 160; i++) {
        const at = t0 + Math.random() * 18, src = noise(at);
        src.connect(filter("bandpass", 3000 + Math.random() * 3000, 3)).connect(env(at, 0.02 + Math.random() * 0.03, 0.002, 0.03));
        src.stop(at + 0.05);
    }
}
