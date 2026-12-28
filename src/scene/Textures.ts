import { Color3, DynamicTexture, StandardMaterial, Texture } from "@babylonjs/core";
import { scene } from "./MineScene.ts";

/* Textures procédurales sans coupure (tileables) : couleur + carte de relief. */
function hash(x: number, y: number, s: number): number {
    let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
}
function tnoise(x: number, y: number, P: number, s: number): number {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const xi0 = ((x0 % P) + P) % P, xi1 = (xi0 + 1) % P, yi0 = ((y0 % P) + P) % P, yi1 = (yi0 + 1) % P;
    const a = hash(xi0, yi0, s), b = hash(xi1, yi0, s), c = hash(xi0, yi1, s), d = hash(xi1, yi1, s);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function tfbm(u: number, v: number, P: number, oct: number, s: number): number {
    let val = 0, amp = 0.5, f = 1, sum = 0;
    for (let i = 0; i < oct; i++) { val += amp * tnoise(u * P * f, v * P * f, P * f, s + i * 7); sum += amp; amp *= 0.5; f *= 2; }
    return val / sum;
}
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

type Sample = { h: number; r: number; g: number; b: number };
function make(name: string, S: number, bump: number, fn: (u: number, v: number) => Sample): { albedo: DynamicTexture; normal: DynamicTexture } {
    const H = new Float32Array(S * S);
    const col = new Uint8ClampedArray(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const s = fn(x / S, y / S);
        const i = y * S + x;
        H[i] = s.h;
        col[i * 4] = s.r; col[i * 4 + 1] = s.g; col[i * 4 + 2] = s.b; col[i * 4 + 3] = 255;
    }
    const a = new DynamicTexture(name + ".a", { width: S, height: S }, scene, true);
    const n = new DynamicTexture(name + ".n", { width: S, height: S }, scene, true);
    const ca = a.getContext() as CanvasRenderingContext2D;
    const cn = n.getContext() as CanvasRenderingContext2D;
    const ia = ca.createImageData(S, S), inn = cn.createImageData(S, S);
    ia.data.set(col);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const l = H[y * S + (x + S - 1) % S], r = H[y * S + (x + 1) % S];
        const u = H[((y + S - 1) % S) * S + x], d = H[((y + 1) % S) * S + x];
        let nx = (l - r) * bump, ny = (u - d) * bump, nz = 1;
        const len = Math.hypot(nx, ny, nz);
        nx /= len; ny /= len; nz /= len;
        const i = (y * S + x) * 4;
        inn.data[i] = (nx * 0.5 + 0.5) * 255; inn.data[i + 1] = (ny * 0.5 + 0.5) * 255; inn.data[i + 2] = (nz * 0.5 + 0.5) * 255; inn.data[i + 3] = 255;
    }
    ca.putImageData(ia, 0, 0); cn.putImageData(inn, 0, 0);
    a.update(); n.update();
    for (const t of [a, n]) { t.wrapU = Texture.WRAP_ADDRESSMODE; t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 8; }
    return { albedo: a, normal: n };
}

const S = 384;

/** Roche : strates, fissures, minéraux. */
const rockT = make("rockN", 512, 4.2, (u, v) => {
    // déformation du domaine : supprime l'aspect « quadrillé » du bruit
    const wu = u + (tfbm(u, v, 3, 3, 71) - 0.5) * 0.3;
    const wv = v + (tfbm(u, v, 3, 3, 72) - 0.5) * 0.3;
    const big = tfbm(wu, wv, 3, 5, 1);
    const mid = tfbm(wu, wv, 9, 4, 5);
    const fine = tfbm(u, v, 64, 3, 9);
    // fissures rares et fines, concentrées par plaques
    const ridge = 1 - Math.abs(2 * tfbm(wu, wv, 4, 4, 20) - 1);
    const crack = ss(0.955, 0.99, ridge) * ss(0.4, 0.62, tfbm(u, v, 2, 2, 21));
    // lits de roche sédimentaire, discrets et irréguliers
    const bed = Math.sin((wv * 6 + tfbm(wu, wv, 4, 3, 33) * 1.6) * Math.PI * 2) * 0.5 + 0.5;
    const bedMask = ss(0.3, 0.7, tfbm(u, v, 2, 2, 34));
    const strata = bed * bedMask;
    const h = big * 0.5 + mid * 0.32 + fine * 0.18 - crack * 0.35 + strata * 0.1;
    const k = 0.35 + h * 0.75;
    // humidité : plaques sombres, un peu froides
    const wet = ss(0.58, 0.8, tfbm(wu, wv, 3, 4, 44));
    // veines de rouille et d'ocre
    const rust = ss(0.62, 0.85, tfbm(wu, wv, 6, 3, 55)) * (1 - wet);
    const dark = 1 - crack * 0.5 - wet * 0.3;
    let r = mix(54, 112, k) * (0.9 + 0.1 * strata) * dark;
    let g = mix(50, 104, k) * (0.9 + 0.1 * strata) * dark;
    let b = mix(46, 96, k) * (0.9 + 0.1 * strata) * dark;
    r += rust * 22 - wet * 6; g += rust * 8; b += -rust * 10 + wet * 8;
    const grit = (fine - 0.5) * 26;
    return { h, r: r + grit, g: g + grit, b: b + grit };
});

/** Sol de terre battue avec cailloux. */
const groundT = make("groundN", 512, 2.4, (u, v) => {
    const wu = u + (tfbm(u, v, 3, 3, 81) - 0.5) * 0.25;
    const wv = v + (tfbm(u, v, 3, 3, 82) - 0.5) * 0.25;
    const big = tfbm(wu, wv, 4, 4, 3);
    const gr = tfbm(u, v, 72, 2, 8);
    const sand = tfbm(u, v, 128, 1, 9);
    const peb = ss(0.66, 0.82, tfbm(u, v, 20, 2, 14));
    const wet = ss(0.55, 0.78, tfbm(wu, wv, 3, 4, 91));
    const dust = ss(0.55, 0.8, tfbm(wu, wv, 5, 3, 92));
    const h = big * 0.3 + gr * 0.3 + sand * 0.15 + peb * 0.22;
    const t = 0.55 + big * 0.3 + dust * 0.12 - wet * 0.15;
    const k = 1.15 - wet * 0.2;
    const grit = (sand - 0.5) * 16;
    const r = mix(46, 108, t) * k * (0.93 + peb * 0.1) + grit, g = mix(38, 90, t) * k * (0.93 + peb * 0.08) + grit, b = mix(30, 72, t) * k * (0.93 + peb * 0.06) + grit * 0.8;
    return { h, r, g, b };
});

/** Pierre de taille (cloison de la porte). */
const brickT = make("brickN", S, 6, (u, v) => {
    const rows = 6, cols = 3;
    const ry = v * rows, row = Math.floor(ry);
    const cx = u * cols + (row % 2 ? 0.5 : 0);
    const col = Math.floor(cx);
    const fy = ry - row, fx = cx - col;
    const edge = Math.min(fx, 1 - fx, fy * 0.6, (1 - fy) * 0.6);
    const mortar = ss(0.05, 0.015, edge);
    const bv = hash(col, row, 7);
    const grain = tfbm(u, v, 30, 3, 12);
    const h = (1 - mortar) * (0.6 + grain * 0.4) - mortar * 0.3;
    const base = 0.55 + bv * 0.35 + grain * 0.2;
    const r = mix(68, 126, base) * (1 - mortar * 0.55), g = mix(60, 112, base) * (1 - mortar * 0.55), b = mix(54, 100, base) * (1 - mortar * 0.5);
    return { h, r, g, b };
});

/** Bois patiné. */
const woodT = make("woodN", S, 3.5, (u, v) => {
    const grain = tfbm(u, v * 0.12 + 0.2, 6, 4, 50);
    const lines = Math.sin((u * 26 + grain * 7) * Math.PI * 2) * 0.5 + 0.5;
    const knot = ss(0.78, 0.9, tfbm(u, v, 5, 2, 60));
    const h = lines * 0.4 + grain * 0.3 - knot * 0.2;
    const t = 0.4 + lines * 0.3 + grain * 0.3 - knot * 0.3;
    return { h, r: mix(40, 108, t), g: mix(26, 74, t), b: mix(14, 44, t) };
});

/** Minerai de fer de l'Oural : roche noire-bleutée, veines rouille (hématite) et paillettes métalliques. */
const oreT = make("oreN", 256, 5, (u, v) => {
    const wu = u + (tfbm(u, v, 3, 3, 101) - 0.5) * 0.3, wv = v + (tfbm(u, v, 3, 3, 102) - 0.5) * 0.3;
    const base = tfbm(wu, wv, 6, 4, 103);
    const vein = ss(0.86, 0.96, 1 - Math.abs(2 * tfbm(wu, wv, 4, 4, 104) - 1));
    const fleck = tfbm(u, v, 64, 1, 105) > 0.8 ? 1 : 0;
    const h = base * 0.7 + vein * 0.25 + fleck * 0.15;
    const k = 0.6 + base * 0.6;
    const r = 34 * k + vein * 95 + fleck * 80, g = 36 * k + vein * 40 + fleck * 78, b = 44 * k + vein * 18 + fleck * 74;
    return { h, r, g, b };
});

function pbr(name: string, t: { albedo: DynamicTexture; normal: DynamicTexture }, u: number, spec: number, tint?: Color3): StandardMaterial {
    const m = new StandardMaterial(name, scene);
    m.diffuseTexture = t.albedo;
    m.bumpTexture = t.normal;
    m.ambientColor = tint ?? new Color3(1, 1, 1);
    m.specularColor = new Color3(spec, spec, spec * 0.95);
    m.specularPower = 24;
    for (const tx of [t.albedo, t.normal]) { tx.uScale = u; tx.vScale = u; }
    m.useParallax = false;
    return m;
}

export const caveRock = pbr("caveRock", rockT, 1, 0.12);
export const caveRockDark = pbr("caveRockDark", rockT, 1.6, 0.08, new Color3(0.72, 0.68, 0.66));
export const caveGround = pbr("caveGround", groundT, 1, 0.06);
export const stoneBlocks = pbr("stoneBlocks", brickT, 1, 0.1);
export const oreRock = pbr("oreRock", oreT, 1, 0.9);
oreRock.specularPower = 64;
export const woodPlanks = pbr("woodPlanks", woodT, 1, 0.05);
export const woodPlanksDark = pbr("woodPlanksDark", woodT, 1, 0.05, new Color3(0.55, 0.5, 0.46));

/** Fixe la répétition de la texture selon la taille réelle de la surface (en mètres). */
export function tiled(m: StandardMaterial, uScale: number, vScale: number): StandardMaterial {
    const c = m.clone(m.name + ".t");
    const a = (m.diffuseTexture as Texture).clone();
    const n = (m.bumpTexture as Texture).clone();
    a.uScale = n.uScale = uScale; a.vScale = n.vScale = vScale;
    c.diffuseTexture = a; c.bumpTexture = n;
    return c;
}
