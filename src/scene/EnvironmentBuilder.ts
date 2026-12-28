import {
    Color3, DynamicTexture, Mesh, MeshBuilder, ParticleSystem, StandardMaterial, Texture, TransformNode, Vector3, Color4, type Material
} from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { MINE, RAIL_Z, TRACK_X0, TRACK_X1, trackSlope, trackZ } from "./Layout.ts";
import { oreRock, stoneBlocks, woodPlanks, woodPlanksDark } from "./Textures.ts";
export { MINE, RAIL_Z, trackZ, trackSlope };

export const X_LOAD = -5.2;
export const X_DOOR = 3.5;
export const X_DARK = 7.4;

/* ---------- matériaux procéduraux ---------- */
function noiseTex(name: string, base: [number, number, number], vary: number, blot: number, streak = 0): DynamicTexture {
    const S = 256;
    const t = new DynamicTexture(name, { width: S, height: S }, scene, true);
    const ctx = t.getContext() as CanvasRenderingContext2D;
    ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
    ctx.fillRect(0, 0, S, S);
    let seed = 7 + name.length * 13;
    const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < blot; i++) {
        const v = (r() - 0.5) * vary;
        const rad = 2 + r() * 14;
        const x = r() * S, y = r() * S;
        ctx.fillStyle = `rgba(${Math.max(0, base[0] + v) | 0},${Math.max(0, base[1] + v) | 0},${Math.max(0, base[2] + v) | 0},0.35)`;
        for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { ctx.beginPath(); ctx.arc(x + dx, y + dy, rad, 0, 6.3); ctx.fill(); }
    }
    for (let i = 0; i < streak; i++) {
        const y = r() * S;
        ctx.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.1})`;
        ctx.fillRect(0, y, S, 1 + r() * 3);
    }
    t.update();
    t.wrapU = Texture.WRAP_ADDRESSMODE; t.wrapV = Texture.WRAP_ADDRESSMODE;
    return t;
}

export function mat(name: string, hex: string, o: { tex?: DynamicTexture; spec?: number; emissive?: Color3; u?: number } = {}): StandardMaterial {
    const m = new StandardMaterial(name, scene);
    const c = Color3.FromHexString(hex);
    m.diffuseColor = o.tex ? Color3.White() : c;
    m.ambientColor = o.tex ? c : c;
    if (o.tex) { m.diffuseTexture = o.tex; (m.diffuseTexture as Texture).uScale = o.u ?? 1; (m.diffuseTexture as Texture).vScale = o.u ?? 1; m.ambientColor = new Color3(1, 1, 1); }
    m.specularColor = new Color3(o.spec ?? 0.05, o.spec ?? 0.05, o.spec ?? 0.05);
    if (o.emissive) m.emissiveColor = o.emissive;
    return m;
}

const rockTex = noiseTex("rockTex", [92, 78, 66], 60, 900, 40);
const ironTex = noiseTex("ironTex", [60, 58, 58], 40, 500, 0);
export const rockMat = mat("rock", "#8a7766", { tex: rockTex, u: 2.4 });
export const darkRockMat = mat("darkRock", "#5b4f45", { tex: rockTex, u: 3 });
export const woodMat = woodPlanks;
export const woodDarkMat = woodPlanksDark;
const blockWall = stoneBlocks;
(stoneBlocks.diffuseTexture as Texture).uScale = (stoneBlocks.bumpTexture as Texture).uScale = 5;
(stoneBlocks.diffuseTexture as Texture).vScale = (stoneBlocks.bumpTexture as Texture).vScale = 1.4;
export const ironMat = mat("iron", "#6a6866", { tex: ironTex, spec: 0.25 });
export const darkIronMat = mat("darkIron", "#2a2a2c", { spec: 0.3 });
/** Acier des rails : surface usée et brillante sur le dessus. */
const railSteelMat = mat("railSteel", "#5c5856", { tex: ironTex, spec: 0.7 });
railSteelMat.specularPower = 48;
export const redMat = mat("red", "#a8231a", { spec: 0.1 });
export const brassMat = mat("brass", "#b08a36", { spec: 0.6 });
export const paperMat = mat("paper", "#e6d8b0", { emissive: new Color3(0.12, 0.1, 0.07) });

export function box(name: string, w: number, h: number, d: number, m: Material, x: number, y: number, z: number, parent?: TransformNode | Mesh): Mesh {
    const b = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    b.material = m;
    b.position.set(x, y, z);
    if (parent) b.parent = parent;
    return b;
}
export function cyl(name: string, dia: number, h: number, m: Material, x: number, y: number, z: number, parent?: TransformNode | Mesh, tess = 14): Mesh {
    const c = MeshBuilder.CreateCylinder(name, { diameter: dia, height: h, tessellation: tess }, scene);
    c.material = m;
    c.position.set(x, y, z);
    if (parent) c.parent = parent;
    return c;
}

/* ---------- galerie ---------- */
/** Limites intérieures de la grande mine. */
export const EXTR_X = -28.6;        // la machine
export const EXTR_CART_X = -26.0;   // le wagon s'arrête sous la goulotte
const FD = 26.4, FCZ = -3.25;
box("exitFloor", 10, 0.5, FD, rockMat, 8, -0.25, FCZ);
{
    // cloison de la porte (plan x = X_DOOR) avec une ouverture sur la voie
    const gapW = 2.0, gapH = 2.3;
    const z0 = RAIL_Z - gapW / 2, z1 = RAIL_Z + gapW / 2;
    const zf = MINE.z0 - 0.6, zb = MINE.z1 + 0.6;
    box("doorWallFront", 0.7, 7, z0 - zf, blockWall, X_DOOR, 3.5, (z0 + zf) / 2);
    box("doorWallBack", 0.7, 7, zb - z1, blockWall, X_DOOR, 3.5, (z1 + zb) / 2);
    box("doorLintel", 0.7, 7 - gapH, gapW, blockWall, X_DOOR, gapH + (7 - gapH) / 2, RAIL_Z);
    for (const sd of [-1, 1]) box("doorPost", 0.3, gapH, 0.28, woodDarkMat, X_DOOR - 0.45, gapH / 2, RAIL_Z + sd * (gapW / 2 + 0.14));
    box("doorBeam", 0.3, 0.3, gapW + 0.7, woodDarkMat, X_DOOR - 0.45, gapH + 0.1, RAIL_Z);
    box("doorStripe", 0.05, 0.26, gapW + 0.5, redMat, X_DOOR - 0.62, gapH + 0.45, RAIL_Z);
}
// zone de sortie : rideau noir derrière la porte
{
    const dark = mat("black", "#050404", { spec: 0 });
    dark.emissiveColor = new Color3(0.01, 0.008, 0.008);
    box("exitCeil", 9, 0.5, 6.2, darkRockMat, X_DOOR + 4.6, 3.1, 0.2);
    box("exitCurtain", 0.3, 3, 3.4, dark, X_DARK, 1.5, RAIL_Z);
    box("exitFront", 9, 3, 0.4, dark, X_DOOR + 4.6, 1.5, RAIL_Z - 1.6);
}
// portiques de boisage le long de la voie
for (const x of [-4.5, -11, -17, -23]) {
    for (const z of [RAIL_Z - 1.5, RAIL_Z + 1.5]) box("beamP", 0.32, 3.6, 0.32, woodDarkMat, x, 1.8, z);
    box("beamTop", 0.34, 0.34, 3.7, woodDarkMat, x, 3.55, RAIL_Z);
    for (const sd of [-1, 1]) { const br = box("brace", 0.16, 0.9, 0.16, woodDarkMat, x, 3.1, RAIL_Z + sd * 1.25); br.rotation.x = sd * 0.75; }
}

/* ---------- rail ----------
   Construit par extrusion : on échantillonne le tracé (trackZ) pour obtenir un chemin 3D, puis on extrude
   un profil de rail le long de deux chemins décalés de ±0,38 m (écartement de la voie) et un profil de
   ballast le long du chemin central. firstNormal = vers le haut : le profil reste droit (x = hauteur, y = largeur). */
export const railRoot = new TransformNode("rail", scene);
{
    const UP = new Vector3(0, 1, 0);
    // chemin d'un fil décalé latéralement de « side » mètres, à la hauteur y
    const path = (side: number, y: number): Vector3[] => {
        const pts: Vector3[] = [];
        for (let x = TRACK_X0; x <= TRACK_X1 + 0.001; x += 0.25) {
            const k = trackSlope(x), n = Math.hypot(1, k);
            // normale horizontale au tracé : (-k, 1) / n
            pts.push(new Vector3(x - (k / n) * side, y, trackZ(x) + side / n));
        }
        return pts;
    };
    // profil d'un rail (champignon, âme, patin) : x = hauteur, y = demi-largeur
    const railShape = [
        new Vector3(0, -0.07, 0), new Vector3(0.02, -0.07, 0), new Vector3(0.025, -0.018, 0), new Vector3(0.1, -0.018, 0),
        new Vector3(0.105, -0.035, 0), new Vector3(0.14, -0.035, 0), new Vector3(0.14, 0.035, 0), new Vector3(0.105, 0.035, 0),
        new Vector3(0.1, 0.018, 0), new Vector3(0.025, 0.018, 0), new Vector3(0.02, 0.07, 0), new Vector3(0, 0.07, 0),
    ];
    for (const side of [-0.38, 0.38]) {
        const r = MeshBuilder.ExtrudeShape("railSteel", { shape: railShape, path: path(side, 0.08), closeShape: true, cap: Mesh.CAP_ALL, firstNormal: UP }, scene);
        r.material = railSteelMat; r.parent = railRoot; r.isPickable = false;
    }
    // ballast : trapèze de gravier sous la voie
    const ballastShape = [new Vector3(-0.05, -1.0, 0), new Vector3(0.06, -0.7, 0), new Vector3(0.06, 0.7, 0), new Vector3(-0.05, 1.0, 0)];
    const bl = MeshBuilder.ExtrudeShape("ballast", { shape: ballastShape, path: path(0, 0), cap: Mesh.CAP_ALL, firstNormal: UP }, scene);
    bl.material = darkRockMat; bl.parent = railRoot; bl.isPickable = false;
    // traverses : une instance tous les 0,55 m, tournée selon la pente du tracé
    const sl = MeshBuilder.CreateBox("sleeperModel", { width: 0.2, height: 0.08, depth: 1.5 }, scene);
    sl.material = woodDarkMat;
    sl.isVisible = false;
    for (let x = TRACK_X0; x <= TRACK_X1; x += 0.55) {
        const inst = sl.createInstance("sleeper");
        inst.position.set(x, 0.06, trackZ(x));
        inst.rotation.y = -Math.atan(trackSlope(x));
        inst.parent = railRoot;
        inst.isPickable = false;
    }
    box("stop", 0.2, 0.6, 1.2, redMat, TRACK_X0 - 0.1, 0.35, RAIL_Z, railRoot);
}
/** Minerai : texture de fer avec un léger éclat pour rester lisible dans l'ombre. */
export const oreMat = oreRock;
oreMat.emissiveColor = new Color3(0.08, 0.05, 0.035);

/* ---------- bureau ---------- */
export const deskRoot = new TransformNode("desk", scene);
deskRoot.position.set(0.6, 0, -2.7);
box("deskTop", 3.0, 0.12, 1.3, woodMat, 0, 1.0, 0, deskRoot);
for (const [x, z] of [[-1.35, -0.55], [1.35, -0.55], [-1.35, 0.55], [1.35, 0.55]]) box("deskLeg", 0.14, 1.0, 0.14, woodDarkMat, x, 0.5, z, deskRoot);
box("deskDrawer", 1.0, 0.6, 1.1, woodDarkMat, 1.0, 0.6, 0, deskRoot);
box("deskShelf", 2.7, 0.08, 1.1, woodDarkMat, 0, 0.3, 0, deskRoot);

// ampoule nue suspendue (là où se trouve la PointLight)
{
    cyl("cord", 0.02, 1.7, darkIronMat, 0.3, 3.55, 0.2, deskRoot, 5);
    const b = MeshBuilder.CreateSphere("bulbMesh", { diameter: 0.28, segments: 12 }, scene);
    const bm = mat("bulbMat", "#ffddaa", { emissive: new Color3(1, 0.72, 0.38) });
    bm.disableLighting = true;
    b.material = bm;
    b.parent = deskRoot;
    b.position.set(0.3, 2.65, 0.2);
    cyl("socket", 0.12, 0.14, darkIronMat, 0.3, 2.83, 0.2, deskRoot, 8);
}

// registre / bon de commande
export const bookMesh = box("book", 0.8, 0.12, 0.6, redMat, -0.9, 1.12, 0.05, deskRoot);
bookMesh.rotation.y = 0.2;
{
    const pages = box("pages", 0.74, 0.1, 0.54, paperMat, 0, 0.0, 0, bookMesh);
    pages.position.y = 0.0;
    pages.scaling.y = 0.9;
    const label = box("bookLabel", 0.3, 0.02, 0.18, brassMat, 0, 0.07, 0, bookMesh);
    label.position.y = 0.065;
    bookMesh.metadata = { act: "book" };
    for (const c of bookMesh.getChildMeshes()) c.metadata = { act: "book" };
}
// tampon, encrier, pioche accrochée
box("stamp", 0.2, 0.18, 0.2, woodDarkMat, -1.15, 1.15, -0.3, deskRoot);
cyl("ink", 0.14, 0.14, darkIronMat, -0.5, 1.13, -0.35, deskRoot, 10);
{
    const pk = new TransformNode("pickWall", scene);
    pk.position.set(-8.8, 2.2, 9.0);
    pk.rotation.z = 0.5;
    cyl("pickHandle", 0.1, 1.8, woodMat, 0, 0, 0, pk, 6);
    box("pickHead", 1.1, 0.14, 0.14, ironMat, 0, 0.85, 0, pk);
}

/* ---------- levier ---------- */
export const leverRoot = new TransformNode("lever", scene);
leverRoot.position.set(2.5, 0, -0.35);
export const leverPivot = new TransformNode("leverPivot", scene);
export const leverHit = new TransformNode("leverHit", scene);
export const ledMat = mat("led", "#22ff55", { emissive: new Color3(0.1, 1, 0.3) });
{
    box("leverBase", 0.9, 0.55, 0.6, darkIronMat, 0, 0.28, 0, leverRoot);
    box("leverPanel", 0.9, 0.8, 0.14, ironMat, 0, 0.95, 0.22, leverRoot);
    box("leverSlot", 0.12, 0.7, 0.04, darkIronMat, 0, 0.95, 0.14, leverRoot);
    const led = MeshBuilder.CreateSphere("led", { diameter: 0.12 }, scene);
    led.material = ledMat; led.parent = leverRoot; led.position.set(0.3, 1.25, 0.14);
    leverPivot.parent = leverRoot;
    leverPivot.position.set(0, 0.7, 0);
    leverPivot.rotation.z = 0;                   // armé : levier droit
    cyl("leverStem", 0.07, 1.1, steelStem(), 0, 0.55, 0, leverPivot, 8);
    const grip = MeshBuilder.CreateSphere("leverGrip", { diameter: 0.24 }, scene);
    grip.material = redMat; grip.parent = leverPivot; grip.position.y = 1.15;
    const hub = cyl("hub", 0.2, 0.16, brassMat, 0, 0, 0, leverRoot, 12);
    hub.rotation.x = Math.PI / 2; hub.position.y = 0.7; hub.position.z = -0.05;
    const hitBox = MeshBuilder.CreateBox("leverHitBox", { width: 1.8, height: 2.0, depth: 0.9 }, scene);
    hitBox.parent = leverRoot; hitBox.position.set(0, 0.9, 0);
    hitBox.visibility = 0.001;
    hitBox.metadata = { act: "lever" };
    hitBox.parent = leverHit;
    leverHit.parent = leverRoot;
}
function steelStem(): Material { return ironMat; }

/* ---------- courrier ---------- */
export const letterMesh = box("letter", 0.55, 0.03, 0.4, paperMat, 0.2, 1.08, 0.15, deskRoot);
letterMesh.rotation.y = -0.25;
letterMesh.metadata = { act: "letter" };
letterMesh.setEnabled(false);
{
    const seal = cyl("seal", 0.1, 0.02, redMat, 0, 0.025, 0, letterMesh, 10);
    seal.metadata = { act: "letter" };
    const env = box("letterBig", 0.7, 0.05, 0.5, paperMat, 0, -0.005, 0, letterMesh);
    env.metadata = { act: "letter" };
}

/* ---------- éclats de roche ---------- */
export const dotTex = (() => {
    const t = new DynamicTexture("dot", { width: 32, height: 32 }, scene, false);
    const c = t.getContext() as CanvasRenderingContext2D;
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, 32, 32);
    t.update();
    return t;
})();
function makeBurst(name: string, c1: Color4, c2: Color4, grav: number): ParticleSystem {
    const ps = new ParticleSystem(name, 400, scene);
    ps.particleTexture = dotTex;
    ps.emitter = Vector3.Zero();
    ps.minEmitBox = ps.maxEmitBox = Vector3.Zero();
    ps.color1 = c1; ps.color2 = c2; ps.colorDead = new Color4(0.3, 0.3, 0.3, 0);
    ps.minSize = 0.04; ps.maxSize = 0.16;
    ps.minLifeTime = 0.3; ps.maxLifeTime = 0.9;
    ps.emitRate = 0;
    ps.gravity = new Vector3(0, grav, 0);
    ps.direction1 = new Vector3(-1.5, 1, -2.5);
    ps.direction2 = new Vector3(1.5, 3.5, -0.5);
    ps.minEmitPower = 1.5; ps.maxEmitPower = 4;
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.start();
    return ps;
}
const chips = makeBurst("chips", new Color4(0.55, 0.45, 0.35, 1), new Color4(0.3, 0.26, 0.24, 1), -9);
const sparks = makeBurst("oreSparks", new Color4(1, 0.7, 0.3, 1), new Color4(1, 0.4, 0.1, 1), -7);
sparks.blendMode = ParticleSystem.BLENDMODE_ADD;
const dustPs = makeBurst("dustBurst", new Color4(0.7, 0.62, 0.5, 0.35), new Color4(0.5, 0.45, 0.4, 0.2), 0.2);
dustPs.minSize = 0.3; dustPs.maxSize = 0.7; dustPs.minLifeTime = 0.8; dustPs.maxLifeTime = 1.8; dustPs.minEmitPower = 0.3; dustPs.maxEmitPower = 1;

export function miningBurst(at: Vector3): void {
    for (const ps of [chips, sparks, dustPs]) ps.emitter = at.clone();
    chips.manualEmitCount = 14;
    sparks.manualEmitCount = 8;
    dustPs.manualEmitCount = 4;
}

/* poussière en suspension */
{
    const ps = new ParticleSystem("ambientDust", 300, scene);
    ps.particleTexture = dotTex;
    ps.emitter = new Vector3(-12, 2, 0);
    ps.minEmitBox = new Vector3(-30, 0, -14); ps.maxEmitBox = new Vector3(30, 3.5, 8);
    ps.color1 = new Color4(1, 0.85, 0.6, 0.25); ps.color2 = new Color4(0.7, 0.7, 0.8, 0.15); ps.colorDead = new Color4(0, 0, 0, 0);
    ps.minSize = 0.03; ps.maxSize = 0.08; ps.minLifeTime = 6; ps.maxLifeTime = 12; ps.emitRate = 30;
    ps.direction1 = new Vector3(-0.1, 0.03, -0.05); ps.direction2 = new Vector3(0.1, 0.1, 0.05);
    ps.minEmitPower = 0.1; ps.maxEmitPower = 0.3; ps.gravity = Vector3.Zero();
    ps.blendMode = ParticleSystem.BLENDMODE_ADD;
    ps.preWarmCycles = 80; ps.preWarmStepOffset = 5;
    ps.start();
}
