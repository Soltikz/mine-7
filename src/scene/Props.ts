import { Color3, DynamicTexture, Mesh, MeshBuilder, StandardMaterial, TransformNode, Vector3 } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { MINE, RAIL_Z, trackZ } from "./Layout.ts";
import { floorHeight, fbm, rockLump } from "./Cave.ts";
import { box, brassMat, darkIronMat, ironMat, mat, redMat, woodDarkMat, woodMat } from "./EnvironmentBuilder.ts";

/* ---------- textures utilitaires ---------- */
function radial(name: string, stops: [number, string][]): DynamicTexture {
    const t = new DynamicTexture(name, { width: 128, height: 128 }, scene, true);
    const c = t.getContext() as CanvasRenderingContext2D;
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [o, col] of stops) g.addColorStop(o, col);
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
    t.update(); t.hasAlpha = true;
    return t;
}
const glowTex = radial("glowTex", [[0, "rgba(255,200,120,1)"], [0.25, "rgba(255,150,60,0.55)"], [1, "rgba(255,120,40,0)"]]);
const shadowTex = radial("shadowTex", [[0, "rgba(0,0,0,0.75)"], [0.6, "rgba(0,0,0,0.35)"], [1, "rgba(0,0,0,0)"]]);
const poolTex = radial("poolTex", [[0, "rgba(255,170,100,0.5)"], [0.5, "rgba(255,140,70,0.18)"], [1, "rgba(255,120,50,0)"]]);

function addMat(name: string, tex: DynamicTexture, additive: boolean, alpha = 1): StandardMaterial {
    const m = new StandardMaterial(name, scene);
    tex.hasAlpha = true;
    m.opacityTexture = tex;
    (m.opacityTexture as DynamicTexture).getAlphaFromRGB = false;
    if (additive) m.emissiveTexture = tex;
    m.emissiveColor = additive ? new Color3(1, 0.8, 0.55) : new Color3(0, 0, 0);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.disableLighting = true;
    m.backFaceCulling = false;
    m.alpha = alpha;
    if (additive) m.alphaMode = 1;
    m.zOffset = -2;
    return m;
}
const glowMat = addMat("glowMat", glowTex, true, 0.55);
const poolMat = addMat("poolMat", poolTex, true, 0.2);
const poolWeak = addMat("poolWeak", poolTex, true, 0.28);
const shadowMat = addMat("shadowMat", shadowTex, false);
shadowMat.emissiveColor = Color3.Black();
shadowMat.alpha = 1;

/** Ombre douce posée au sol (fausse ombre de contact). */
export function blob(x: number, z: number, w: number, d = w, parent?: TransformNode): Mesh {
    const p = MeshBuilder.CreateGround("blob", { width: w, height: d }, scene);
    p.material = shadowMat;
    p.position.set(x, floorHeight(x, z) + 0.025, z);
    p.isPickable = false;
    if (parent) p.parent = parent;
    return p;
}
/** Flaque de lumière chaude au sol. */
export function softPool(size: number, parent: TransformNode, strength = 1): Mesh {
    const p = MeshBuilder.CreateGround("softPool", { width: size, height: size }, scene);
    p.material = strength < 1 ? poolWeak : poolMat;
    p.parent = parent;
    p.position.y = 0.045;
    p.isPickable = false;
    return p;
}
function pool(x: number, z: number, size: number): void {
    const p = MeshBuilder.CreateGround("pool", { width: size, height: size }, scene);
    p.material = poolMat;
    p.position.set(x, floorHeight(x, z) + 0.04, z);
    p.isPickable = false;
}
function halo(x: number, y: number, z: number, size: number): void {
    const b = MeshBuilder.CreatePlane("halo", { size }, scene);
    b.material = glowMat;
    b.billboardMode = Mesh.BILLBOARDMODE_ALL;
    b.position.set(x, y, z);
    b.isPickable = false;
}

let seed = 31337;
const rr = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/* ---------- lanternes suspendues le long du rail ---------- */
const lampGlass = mat("lampGlass", "#ffcc88", { emissive: new Color3(1, 0.62, 0.28) });
lampGlass.disableLighting = true;
for (const x of [-4.5, -11, -17, -23]) {
    const g = new TransformNode("lantern", scene);
    g.position.set(x, 3.15, RAIL_Z);
    const chain = MeshBuilder.CreateCylinder("chain", { diameter: 0.025, height: 0.4, tessellation: 5 }, scene);
    chain.material = darkIronMat; chain.parent = g; chain.position.y = 0.3;
    const cap = MeshBuilder.CreateCylinder("cap", { diameterTop: 0.06, diameterBottom: 0.32, height: 0.1, tessellation: 8 }, scene);
    cap.material = darkIronMat; cap.parent = g; cap.position.y = 0.08;
    const glass = MeshBuilder.CreateCylinder("glass", { diameter: 0.22, height: 0.3, tessellation: 8 }, scene);
    glass.material = lampGlass; glass.parent = g; glass.position.y = -0.12;
    const base = MeshBuilder.CreateCylinder("base", { diameter: 0.26, height: 0.05, tessellation: 8 }, scene);
    base.material = darkIronMat; base.parent = g; base.position.y = -0.3;
    halo(x, 3.0, RAIL_Z, 1.6);
    pool(x, RAIL_Z, 6.5);
}

/* ---------- lampadaires de fond de mine ---------- */
export function standLamp(x: number, z: number): TransformNode {
    const g = new TransformNode("standLamp", scene);
    g.position.set(x, floorHeight(x, z), z);
    const pole = MeshBuilder.CreateCylinder("pole", { diameter: 0.1, height: 2.6, tessellation: 7 }, scene);
    pole.material = woodDarkMat; pole.parent = g; pole.position.y = 1.3; pole.isPickable = false;
    const arm = box("arm", 0.7, 0.07, 0.07, woodDarkMat, 0.3, 2.55, 0, g); arm.isPickable = false;
    const glass = MeshBuilder.CreateCylinder("glass", { diameter: 0.22, height: 0.3, tessellation: 8 }, scene);
    glass.material = lampGlass; glass.parent = g; glass.position.set(0.62, 2.35, 0); glass.isPickable = false;
    halo(x + 0.62, g.position.y + 2.35, z, 1.5);
    const sp = softPool(9, g);
    sp.position.x = 0.4;
    return g;
}
for (const [x, z] of [[-12.5, 6], [-21, 6.5], [-29.5, 6.8], [-8, 7.5]] as [number, number][]) standLamp(x, z);

/* ---------- caisses, tonneaux, outils ---------- */
function crateStack(x: number, z: number, ry: number): void {
    const g = new TransformNode("crates", scene);
    g.position.set(x, floorHeight(x, z), z);
    g.rotation.y = ry;
    box("crate", 1.0, 0.8, 1.0, woodMat, 0, 0.4, 0, g);
    box("crate", 0.9, 0.7, 0.9, woodDarkMat, 1.05, 0.35, 0.15, g).rotation.y = 0.25;
    box("crate", 0.8, 0.6, 0.8, woodMat, 0.2, 1.1, 0.05, g).rotation.y = -0.3;
    for (const c of g.getChildMeshes()) c.isPickable = false;
    blob(x + 0.4, z, 3.2, 2.4);
}
function barrels(x: number, z: number): void {
    for (const [dx, dz] of [[0, 0], [0.75, 0.2], [0.3, -0.7]]) {
        const b = MeshBuilder.CreateCylinder("barrel", { diameter: 0.7, height: 0.95, tessellation: 14 }, scene);
        b.material = redMat; b.position.set(x + dx, floorHeight(x, z) + 0.475, z + dz); b.isPickable = false;
        for (const y of [0.2, 0.75]) {
            const ring = MeshBuilder.CreateCylinder("ring", { diameter: 0.74, height: 0.05, tessellation: 14 }, scene);
            ring.material = darkIronMat; ring.position.set(b.position.x, floorHeight(x, z) + y, b.position.z); ring.isPickable = false;
        }
    }
    blob(x + 0.4, z, 2.8, 2.4);
}
crateStack(-8.5, -4.6, 0.3);
crateStack(-2.8, -7.5, -0.4);
crateStack(-19.5, -9.5, 0.7);
crateStack(-23, 7.2, 0.2);
barrels(-6.2, -5.4);
barrels(-14.5, 6.6);
barrels(-27, -8.5);

// wagonnet cassé abandonné
{
    const g = new TransformNode("wreck", scene);
    g.position.set(-16.5, floorHeight(-16.5, -6.4), -6.4);
    g.rotation.set(0.0, 0.7, 0.25);
    box("w", 1.7, 0.08, 1.05, ironMat, 0, 0.35, 0, g);
    box("w", 1.7, 0.55, 0.07, ironMat, 0, 0.65, 0.52, g).rotation.x = 0.4;
    box("w", 0.07, 0.55, 1.05, ironMat, 0.85, 0.65, 0, g);
    for (const sx of [-0.5, 0.5]) { const w = MeshBuilder.CreateCylinder("ww", { diameter: 0.4, height: 0.07, tessellation: 14 }, scene); w.material = darkIronMat; w.parent = g; w.rotation.x = Math.PI / 2; w.position.set(sx, 0.2, -0.6); }
    for (const c of g.getChildMeshes()) c.isPickable = false;
    blob(-16.5, -6.4, 3, 2.4);
}

// échelle appuyée contre la paroi du fond
{
    const g = new TransformNode("ladder", scene);
    g.position.set(-13, 0, MINE.z1 - 0.7);
    g.rotation.x = -0.12;
    for (const sd of [-0.28, 0.28]) box("rail", 0.07, 4.2, 0.07, woodMat, sd, 2.1, 0, g);
    for (let i = 0; i < 9; i++) box("rung", 0.56, 0.05, 0.05, woodDarkMat, 0, 0.4 + i * 0.45, 0, g);
    for (const c of g.getChildMeshes()) c.isPickable = false;
}

// conduites et câbles le long de la paroi du fond
{
    const p = MeshBuilder.CreateCylinder("pipe", { diameter: 0.26, height: MINE.x1 - MINE.x0 - 4, tessellation: 12 }, scene);
    p.material = ironMat; p.rotation.z = Math.PI / 2; p.position.set((MINE.x0 + MINE.x1) / 2 + 1, 3.3, MINE.z1 - 0.35);
    p.isPickable = false;
    for (let x = MINE.x0 + 3; x < MINE.x1 - 1; x += 4) {
        const c = box("pipeClamp", 0.12, 0.4, 0.14, darkIronMat, x, 3.3, MINE.z1 - 0.38);
        c.isPickable = false;
    }
    for (let i = 0; i < 3; i++) {
        const cable = MeshBuilder.CreateTube("cable", { path: Array.from({ length: 24 }, (_, k) => { const t = k / 23; return new Vector3(MINE.x0 + 3 + t * 30, 4.1 - Math.sin(t * Math.PI * 4) * 0.12 - i * 0.12, MINE.z1 - 0.45); }), radius: 0.025, tessellation: 5 }, scene);
        cable.material = darkIronMat; cable.isPickable = false;
    }
}

// poutres de soutènement contre les parois latérales
for (let i = 0; i < 6; i++) {
    const z = MINE.z0 + 3 + i * 4.3;
    const x = MINE.x0 + 0.2;
    box("sidePost", 0.4, 4.6, 0.4, woodMat, x + 0.3, 2.3, z).isPickable = false;
    const b = box("sideBeam", 0.4, 0.35, 2.2, woodDarkMat, x + 0.5, 4.4, z);
    b.rotation.y = 0.0; b.isPickable = false;
}

/* ---------- flaques ---------- */
const puddleMat = new StandardMaterial("puddle", scene);
puddleMat.diffuseColor = new Color3(0.02, 0.025, 0.03);
puddleMat.specularColor = new Color3(0.9, 0.85, 0.8);
puddleMat.specularPower = 90;
puddleMat.alpha = 0.55;
for (let i = 0; i < 9; i++) {
    const x = MINE.x0 + 4 + rr() * (MINE.x1 - MINE.x0 - 10), z = MINE.z0 + 2 + rr() * (MINE.z1 - MINE.z0 - 4);
    if (Math.abs(z - trackZ(x)) < 2.8 || floorHeight(x, z) > 0.12) continue;
    const p = MeshBuilder.CreateDisc("puddle", { radius: 0.6 + rr() * 0.9, tessellation: 20 }, scene);
    p.material = puddleMat;
    p.rotation.x = Math.PI / 2;
    p.position.set(x, floorHeight(x, z) + 0.03, z);
    p.scaling.set(1 + rr() * 0.8, 1 + rr() * 0.7, 1);
    p.isPickable = false;
}

/* ---------- cailloux ---------- */
{
    const base = rockLump(0.12, 1, 77, 0.6);
    base.isVisible = false;
    for (let i = 0; i < 260; i++) {
        const x = MINE.x0 + 1 + rr() * (MINE.x1 - MINE.x0 - 2), z = MINE.z0 + 1 + rr() * (MINE.z1 - MINE.z0 - 2);
        if (Math.abs(z - trackZ(x)) < 1.1 && x > -28) continue;
        const inst = base.createInstance("pebble" + i);
        const s = 0.5 + rr() * 1.4;
        inst.position.set(x, floorHeight(x, z) + 0.03, z);
        inst.scaling.set(s * (0.8 + rr() * 0.6), s, s * (0.8 + rr() * 0.6));
        inst.rotation.y = rr() * 6;
        inst.isPickable = false;
    }
}

void fbm; void brassMat;
