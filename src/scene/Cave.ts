import { Mesh, MeshBuilder, TransformNode, Vector3, VertexData } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { MINE, RAIL_Z, trackZ } from "./Layout.ts";
import { caveGround, caveRock, caveRockDark } from "./Textures.ts";

/* ---------- bruit de valeur (non périodique) ---------- */
function h3(x: number, y: number, z: number): number {
    let h = (x * 374761393 + y * 668265263 + z * 1274126177) | 0;
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
}
function vn(x: number, y: number, z: number): number {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const fx = x - xi, fy = y - yi, fz = z - zi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
    const l = (a: number, b: number, t: number) => a + (b - a) * t;
    return l(
        l(l(h3(xi, yi, zi), h3(xi + 1, yi, zi), sx), l(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), sx), sy),
        l(l(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), sx), l(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), sx), sy), sz);
}
export function fbm(x: number, y: number, z: number, oct = 4): number {
    let v = 0, a = 0.5, f = 1, s = 0;
    for (let i = 0; i < oct; i++) { v += a * vn(x * f, y * f, z * f); s += a; a *= 0.5; f *= 2.03; }
    return v / s;
}
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------- tunnel secret ----------
   Près de la sortie, le vieux tunnel du réseau d'opposition part dans la paroi du fond (la planque, StoryProps.ts).
   Il est vraiment creusé dans la roche : la paroi est repoussée de TUN.d mètres sur la largeur d'une porte,
   et une tranchée au sol plat y mène (ailleurs, le sol remonte contre la paroi). */
export const TUN = { x: 1.0, z: 12.2, half: 0.85, h: 2.05, d: 2.8 };
/** 0 hors du tunnel, 1 dans l'ouverture (bords adoucis) : où la paroi du fond recule. */
const wallNotch = (x: number, y: number): number => ss(TUN.half + 0.35, TUN.half, Math.abs(x - TUN.x)) * ss(TUN.h + 0.35, TUN.h, y);

/* ---------- hauteurs ---------- */
export function floorHeight(x: number, z: number): number {
    const d = Math.min(x - MINE.x0, MINE.z1 - z, z - MINE.z0);
    // dans le tunnel et juste devant, le sol ne remonte pas contre la paroi
    const flat = ss(TUN.half + 1.3, TUN.half + 0.2, Math.abs(x - TUN.x)) * ss(5.3, 7.3, z);
    const rise = 1.25 * Math.pow(ss(4.2, -0.8, d), 1.6) * (0.5 + fbm(x * 0.3, 3, z * 0.3, 3) * 1.1) * (1 - flat);
    const off = ss(4.2, 6.8, Math.abs(z - RAIL_Z)) * ss(-8, -12.5, x);
    const undul = (fbm(x * 0.09, 1, z * 0.09, 3) - 0.5) * 0.7 * off;
    const micro = (fbm(x * 1.6, 7, z * 1.6, 2) - 0.5) * 0.07 * ss(1.8, 3.6, Math.abs(z - RAIL_Z));
    return rise + undul + micro;
}
export function ceilingHeight(x: number, z: number): number {
    const d = Math.min(x - MINE.x0, MINE.z1 - z, z - MINE.z0);
    const vault = 1.9 * ss(4.5, -1.5, d) * (0.6 + fbm(x * 0.2, 11, z * 0.2, 2) * 0.8);
    const pocket = Math.max(0, fbm(x * 0.16, 13, z * 0.16, 3) - 0.6) * 5;
    return 6.9 - fbm(x * 0.11, 5, z * 0.11, 4) * 2.6 - fbm(x * 0.5, 9, z * 0.5, 2) * 0.6 - vault + pocket;
}

/* ---------- maillages ---------- */
function grid(name: string, nu: number, nv: number, pos: (i: number, j: number) => [number, number, number], uv: (p: [number, number, number]) => [number, number], inwardHint: Vector3, mat: Mesh["material"]): Mesh {
    const P: number[] = [], UV: number[] = [], I: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const p = pos(i / nu, j / nv);
        P.push(...p);
        UV.push(...uv(p));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
        I.push(a, c, b, b, c, d);
    }
    const N: number[] = [];
    VertexData.ComputeNormals(P, I, N);
    // orientation : la normale doit regarder vers l'intérieur de la mine
    const k = Math.floor((nv / 2) * (nu + 1) + nu / 2) * 3;
    const to = inwardHint.subtract(new Vector3(P[k], P[k + 1], P[k + 2]));
    if (to.x * N[k] + to.y * N[k + 1] + to.z * N[k + 2] < 0) {
        for (let t = 0; t < I.length; t += 3) { const x = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = x; }
        VertexData.ComputeNormals(P, I, N);
    }
    const m = new Mesh(name, scene);
    const vd = new VertexData();
    vd.positions = P; vd.indices = I; vd.normals = N; vd.uvs = UV;
    vd.applyToMesh(m, true);
    m.material = mat;
    m.isPickable = name === "floor";
    return m;
}

const GX0 = MINE.x0 - 3, GX1 = 12, GZ0 = MINE.z0 - 3, GZ1 = MINE.z1 + 3;
const groundMat = caveGround, wallMat = caveRock, roofMat = caveRockDark;
const center = new Vector3(-15, 2.5, -3);

// sol
grid("floor", Math.round((GX1 - GX0) / 0.5), Math.round((GZ1 - GZ0) / 0.5),
    (u, v) => { const x = GX0 + (GX1 - GX0) * u, z = GZ0 + (GZ1 - GZ0) * v; return [x, floorHeight(x, z) - (x > MINE.x1 + 0.4 ? 0.0 : 0), z]; },
    p => [p[0] / 4, p[2] / 4], new Vector3(center.x, 6, center.z), groundMat);

// parois (déplacées vers l'extérieur par du bruit : parois irrégulières et bosselées)
const wallDisp = (a: number, y: number, s: number) =>
    0.3 + fbm(a * 0.12, y * 0.22, s, 4) * 3.0 - Math.max(0, fbm(a * 0.55, y * 0.7, s + 5, 3) - 0.52) * 2.6 + (fbm(a * 1.3, y * 1.6, s + 9, 3) - 0.5) * 0.7;
const WH0 = -0.8, WH1 = 8.5;
const lean = (y: number) => 1.6 * ss(2.2, 7, y);
// fond (z = z1)
// (maillage deux fois plus fin que les autres parois, pour que l'ouverture du tunnel ait des bords nets)
grid("wallBack", 240, 54, (u, v) => { const x = GX0 + (GX1 - GX0) * u, y = WH0 + (WH1 - WH0) * v; return [x, y, MINE.z1 + wallDisp(x, y, 1) - lean(y) + TUN.d * wallNotch(x, y)]; },
    p => [p[0] / 5, p[1] / 5], center, wallMat);
// avant (z = z0)
grid("wallFront", 120, 36, (u, v) => { const x = GX0 + (GX1 - GX0) * u, y = WH0 + (WH1 - WH0) * v; return [x, y, MINE.z0 - wallDisp(x, y, 2) + lean(y)]; },
    p => [p[0] / 5, p[1] / 5], center, wallMat);
// gauche (x = x0)
grid("wallLeft", 90, 36, (u, v) => { const z = GZ0 + (GZ1 - GZ0) * u, y = WH0 + (WH1 - WH0) * v; return [MINE.x0 - wallDisp(z, y, 3) + lean(y), y, z]; },
    p => [p[2] / 5, p[1] / 5], center, wallMat);
// plafond
grid("ceiling", 120, 60, (u, v) => { const x = GX0 + (MINE.x1 + 1 - GX0) * u, z = GZ0 + (GZ1 - GZ0) * v; return [x, ceilingHeight(x, z), z]; },
    p => [p[0] / 5, p[2] / 5], center, roofMat);

/* ---------- stalactites, stalagmites, éboulis ---------- */
const rockDarkMat = caveRockDark;
const deco = new TransformNode("caveDeco", scene);
let seed = 4242;
const rr = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function spike(down: boolean, x: number, z: number, len0: number, w: number): void {
    const len = down ? Math.max(0.3, Math.min(len0, ceilingHeight(x, z) - 4.1 + 0.25)) : len0;
    const c = MeshBuilder.CreateCylinder("spike", { diameter: 1, height: len, tessellation: 14, subdivisions: 8 }, scene);
    const P = c.getVerticesData("position")!;
    const sd = x * 3.1 + z * 1.7;
    const bend = (rr() - 0.5) * 0.5;
    for (let i = 0; i < P.length; i += 3) {
        const f = down ? (len / 2 - P[i + 1]) / len : (P[i + 1] + len / 2) / len; // 0 à la base, 1 à la pointe
        const r0 = Math.hypot(P[i], P[i + 2]);
        const dx = r0 > 1e-4 ? P[i] / r0 : 0, dz = r0 > 1e-4 ? P[i + 2] / r0 : 0;
        const nz = fbm(dx * 2 + sd, P[i + 1] * 3, dz * 2 + sd * 0.7, 3);
        const rad = (w / 2) * (Math.pow(1 - f, 1.25) * (1 + Math.pow(1 - f, 6) * 1.2) + 0.03) * (0.65 + nz * 0.7);
        const off = bend * f * f * len * 0.25;
        P[i] = dx * rad * (r0 > 1e-4 ? 1 : 0) + off;
        P[i + 2] = dz * rad * (r0 > 1e-4 ? 1 : 0);
    }
    c.updateVerticesData("position", P);
    const N: number[] = [];
    VertexData.ComputeNormals(P, c.getIndices()!, N);
    c.updateVerticesData("normal", N);
    c.material = rockDarkMat;
    c.parent = deco;
    c.position.set(x, down ? ceilingHeight(x, z) - len / 2 + 0.25 : floorHeight(x, z) + len / 2 - 0.15, z);
    c.rotation.set(0, rr() * 6, 0);
    c.isPickable = false;
}
for (let i = 0; i < 70; i++) {
    const x = MINE.x0 + 1 + rr() * (MINE.x1 - MINE.x0 - 2), z = MINE.z0 + 1 + rr() * (MINE.z1 - MINE.z0 - 2);
    spike(true, x, z, 0.6 + rr() * 2.0, 0.14 + rr() * 0.3);
}
for (let i = 0; i < 34; i++) {
    const side = rr();
    const x = side < 0.35 ? MINE.x0 + 0.5 + rr() * 2.5 : MINE.x0 + 1 + rr() * (MINE.x1 - MINE.x0 - 4);
    const z = side < 0.35 ? MINE.z0 + rr() * (MINE.z1 - MINE.z0) : (rr() < 0.5 ? MINE.z0 + 0.5 + rr() * 2 : MINE.z1 - 0.5 - rr() * 2);
    spike(false, x, z, 0.5 + rr() * 1.4, 0.18 + rr() * 0.32);
}

/** Bloc de roche irrégulier (icosphère bosselée par du bruit). */
export function rockLump(rad: number, sub = 3, sd = 1, squash = 0.8): Mesh {
    const m = MeshBuilder.CreateIcoSphere("lump", { radius: rad, subdivisions: sub, flat: false }, scene);
    const P = m.getVerticesData("position")!;
    for (let i = 0; i < P.length; i += 3) {
        const n = fbm(P[i] * 2.2 / rad + sd * 11, P[i + 1] * 2.2 / rad, P[i + 2] * 2.2 / rad + sd * 5, 3);
        const f = 0.62 + n * 0.8;
        P[i] *= f; P[i + 1] *= f * squash; P[i + 2] *= f;
    }
    m.updateVerticesData("position", P);
    const N: number[] = [];
    VertexData.ComputeNormals(P, m.getIndices()!, N);
    m.updateVerticesData("normal", N);
    m.material = rockDarkMat;
    return m;
}

// éboulis le long des parois, hors du couloir de travail
for (let i = 0; i < 52; i++) {
    const side = Math.floor(rr() * 3);
    const x = side === 0 ? MINE.x0 + 0.4 + rr() * 3 : MINE.x0 + 2 + rr() * (MINE.x1 - MINE.x0 - 5);
    const z = side === 0 ? MINE.z0 + rr() * (MINE.z1 - MINE.z0) : side === 1 ? MINE.z0 + 0.4 + rr() * 2.4 : MINE.z1 - 0.4 - rr() * 2.4;
    if (Math.abs(z - trackZ(x)) < 3 && x > -30) continue;
    const sc = 0.4 + rr() * rr() * 1.5;
    const b = rockLump(sc, 2, i, 0.7);
    b.parent = deco;
    b.position.set(x, floorHeight(x, z) + sc * 0.15, z);
    b.rotation.y = rr() * 6;
    b.scaling.set(1 + rr() * 0.4, 1, 1 + rr() * 0.4);
    b.isPickable = false;
    // rien devant le tunnel secret (on retire le bloc après coup, pour ne pas changer le tirage des suivants)
    if (z > 5 && Math.abs(x - TUN.x) < TUN.half + 0.5 + sc) b.dispose();
}

/** Colonne naturelle : sol et plafond se rejoignent, large aux deux extrémités et fine au milieu. */
function column(x: number, z: number, w: number): void {
    const y0 = floorHeight(x, z) - 0.2, y1 = ceilingHeight(x, z) + 0.3, len = y1 - y0;
    const m = MeshBuilder.CreateCylinder("column", { diameter: 1, height: len, tessellation: 20, subdivisions: 14 }, scene);
    const P = m.getVerticesData("position")!;
    for (let i = 0; i < P.length; i += 3) {
        const f = (P[i + 1] + len / 2) / len;
        const r0 = Math.hypot(P[i], P[i + 2]);
        if (r0 < 1e-4) continue;
        const dx = P[i] / r0, dz = P[i + 2] / r0;
        const flare = 1 + Math.pow(Math.abs(f - 0.5) * 2, 3) * 1.1;
        const nz = fbm(dx * 1.6 + x, P[i + 1] * 1.2, dz * 1.6 + z, 4);
        const rad = (w / 2) * flare * (0.6 + nz * 0.9);
        P[i] = dx * rad + Math.sin(f * 3 + x) * 0.12; P[i + 2] = dz * rad;
    }
    m.updateVerticesData("position", P);
    const N: number[] = [];
    VertexData.ComputeNormals(P, m.getIndices()!, N);
    m.updateVerticesData("normal", N);
    m.material = caveRock;
    m.parent = deco;
    m.position.set(x, y0 + len / 2, z);
    m.isPickable = false;
}
for (const [x, z, w] of [[-30.4, -14.6, 1.5], [-22.5, -15.4, 1.3], [-12.8, -15.2, 1.6], [-30.6, 2.5, 1.4], [-27.5, 8.9, 1.5], [-17.5, 9.2, 1.3], [-8.5, 9.0, 1.4]] as [number, number, number][]) column(x, z, w);
