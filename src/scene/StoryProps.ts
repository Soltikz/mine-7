import { Color3, DynamicTexture, MeshBuilder, StandardMaterial, TransformNode, Vector3, type Mesh } from "@babylonjs/core";
import { glow, scene } from "./MineScene.ts";
import { box, cyl, darkIronMat, mat, oreMat, redMat, woodDarkMat, woodMat, miningBurst } from "./EnvironmentBuilder.ts";
import { floorHeight, rockLump } from "./Cave.ts";
import { addPropSpot, movePropSpot } from "./Character.ts";
import { oreWagonRoot } from "./CartController.ts";
import { state } from "../core/GameState.ts";
import { PLAN_COUNT } from "../gameplay/Plan.ts";

/* Les objets de l'histoire, dans le décor :
   - l'affiche « ПЛАН » au mur : le quota en cours, ce qui est déjà livré et le temps qui reste ;
   - le poêle à côté du bureau : on y brûle les lettres du réseau d'opposition ;
   - la planque : un trou dans la roche fermé par des planches, où l'on cache l'opposant, le minerai détourné
     et la dynamite du réseau. Ouverte, l'inspecteur voit tout ce qu'elle contient ;
   - l'inspecteur du Parti, visiteur de passage pendant les inspections ;
   - le double fond posé par l'opposition trahie sous le premier wagon (il vole une partie du minerai). */

const at = (x: number, z: number) => floorHeight(x, z);

/* ---------- affiche du Plan ---------- */
/* Une affiche de propagande en papier jauni, punaisée à la roche : en haut le slogan « ПЛАН — ЗАКОН ! »
   (« le Plan, c'est la loi ») sous une étoile et des rayons, puis le Plan en cours, le minerai livré sur le quota,
   une jauge graduée et le délai qui reste. Le fond (papier, rayons, étoile) est dessiné une seule fois ;
   seuls les chiffres sont redessinés deux fois par seconde. */
const POSTER = { x: -3.3, z: -2.92 };      // assez en avant pour que les rochers de la paroi ne la cachent pas
const PW = 768, PH = 1024;                          // taille de l'image (en pixels) : assez pour un texte net
const posterTex = new DynamicTexture("planPoster", { width: PW, height: PH }, scene, true);
posterTex.hasAlpha = true;                           // bords déchirés transparents
posterTex.anisotropicFilteringLevel = 8;            // reste net quand on la regarde de biais
const posterMat = new StandardMaterial("planPosterMat", scene);
posterMat.diffuseTexture = posterTex;
posterMat.useAlphaFromDiffuseTexture = true;
posterMat.emissiveTexture = posterTex;               // un peu de lumière propre pour rester lisible dans la pénombre…
posterMat.emissiveColor = new Color3(0.3, 0.28, 0.25); // … mais sans éblouir
posterMat.specularColor = new Color3(0, 0, 0);
{
    const h = 1.73, w = h * PW / PH;
    const p = MeshBuilder.CreatePlane("planPoster", { width: w, height: h }, scene);
    p.material = posterMat;
    const y = at(POSTER.x, -2.8) + 2.45;              // au-dessus de la tête du mineur
    p.position.set(POSTER.x, y, POSTER.z);
    p.rotation.y = Math.PI;                          // la face imprimée regarde la galerie
    p.rotation.z = 0.02;                             // punaisée un peu de travers
    glow.addExcludedMesh(p);                         // pas de halo lumineux autour : elle doit rester lisible
    // quatre punaises en laiton aux coins
    const pin = mat("posterPin", "#c9a24a", { spec: 0.8 });
    for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
        const s = MeshBuilder.CreateSphere("posterPin", { diameter: 0.05, segments: 6 }, scene);
        s.material = pin;
        s.position.set(POSTER.x + sx * (w / 2 - 0.06), y + sy * (h / 2 - 0.06), POSTER.z + 0.02);
    }
}

/** Fond de l'affiche, dessiné une fois sur une toile à part : papier jauni aux bords déchirés, taches, rayons et étoile. */
const bg = document.createElement("canvas");
bg.width = PW; bg.height = PH;
{
    const c = bg.getContext("2d")!;
    let sd = 4242;
    const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    // contour irrégulier (papier déchiré) : on suit les quatre bords avec de petits écarts au hasard
    c.beginPath();
    const M = 14;
    for (let x = M; x <= PW - M; x += 24) c.lineTo(x, M + rnd() * 10);
    for (let y = M; y <= PH - M; y += 24) c.lineTo(PW - M - rnd() * 10, y);
    for (let x = PW - M; x >= M; x -= 24) c.lineTo(x, PH - M - rnd() * 10);
    for (let y = PH - M; y >= M; y -= 24) c.lineTo(M + rnd() * 10, y);
    c.closePath();
    c.save();
    c.clip();
    // papier jauni, plus sombre sur les bords
    c.fillStyle = "#e6d5aa"; c.fillRect(0, 0, PW, PH);
    const v = c.createRadialGradient(PW / 2, PH / 2, PH * 0.3, PW / 2, PH / 2, PH * 0.75);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(90,60,20,0.45)");
    c.fillStyle = v; c.fillRect(0, 0, PW, PH);
    // bandeau rouge du haut avec des rayons qui partent d'en bas à gauche
    c.fillStyle = "#b3261b"; c.fillRect(0, 0, PW, 420);
    c.fillStyle = "#c8382a";
    for (let i = 0; i < 9; i++) {
        const a0 = -Math.PI / 2 + i * 0.2, a1 = a0 + 0.1;
        c.beginPath(); c.moveTo(60, 420);
        c.lineTo(60 + Math.cos(a0) * 1200, 420 + Math.sin(a0) * 1200);
        c.lineTo(60 + Math.cos(a1) * 1200, 420 + Math.sin(a1) * 1200);
        c.closePath(); c.fill();
    }
    // étoile à cinq branches
    c.fillStyle = "#f2d36b";
    c.beginPath();
    for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 34 : 82, a = -Math.PI / 2 + i * Math.PI / 5;
        c.lineTo(384 + Math.cos(a) * r, 115 + Math.sin(a) * r);
    }
    c.closePath(); c.fill();
    // slogan
    c.textAlign = "center";
    c.fillStyle = "#f4e6c0";
    c.font = "bold 120px Impact, 'Arial Black', sans-serif";
    c.fillText("ПЛАН —", 384, 305);
    c.font = "bold 92px Impact, 'Arial Black', sans-serif";
    c.fillText("ЗАКОН !", 384, 398);
    // trait noir sous le bandeau
    c.fillStyle = "#1e1611"; c.fillRect(0, 420, PW, 10);
    // taches d'humidité
    for (let i = 0; i < 7; i++) {
        const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, "rgba(110,80,30,0.18)"); g.addColorStop(1, "rgba(110,80,30,0)");
        c.save(); c.translate(rnd() * PW, 450 + rnd() * (PH - 450)); c.scale(40 + rnd() * 90, 30 + rnd() * 60);
        c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, Math.PI * 2); c.fill(); c.restore();
    }
    c.restore();
}

/** Redessine l'affiche : le fond, puis le Plan en cours, le minerai livré, la jauge et le délai. */
function drawPoster(): void {
    const c = posterTex.getContext() as CanvasRenderingContext2D;
    const p = state.plan;
    c.clearRect(0, 0, PW, PH);
    c.drawImage(bg, 0, 0);
    c.textAlign = "center";
    // numéro du Plan sur un ruban
    c.fillStyle = "#1e1611"; c.fillRect(150, 462, 468, 62);
    c.fillStyle = "#f4e6c0"; c.font = "bold 40px Impact, 'Arial Black', sans-serif";
    c.fillText(p.dur ? `PLAN N°${p.n + 1} SUR ${PLAN_COUNT}` : "EN ATTENTE DES ORDRES", 384, 508);
    // minerai livré / quota
    const done = Math.min(p.done, p.goal);
    c.font = "bold 150px Impact, 'Arial Black', sans-serif";
    c.fillStyle = "#a3241a";
    c.textAlign = "right"; c.fillText(String(done), 400, 690);
    c.font = "bold 72px Impact, 'Arial Black', sans-serif";
    c.fillStyle = "#2a1d12";
    c.textAlign = "left"; c.fillText(`/ ${p.goal}`, 416, 690);
    c.textAlign = "center";
    c.font = "italic 30px Georgia, serif";
    c.fillText("unités de minerai livrées", 384, 735);
    // jauge graduée
    const k = p.goal ? Math.min(1, p.done / p.goal) : 0;
    const gx = 90, gy = 765, gw = 588, gh = 44;
    c.fillStyle = "#2a1d12"; c.fillRect(gx - 5, gy - 5, gw + 10, gh + 10);
    c.fillStyle = "#cdbb8f"; c.fillRect(gx, gy, gw, gh);
    c.fillStyle = "#b3261b"; c.fillRect(gx, gy, gw * k, gh);
    c.fillStyle = "#2a1d12";
    for (let i = 1; i < 4; i++) c.fillRect(gx + (gw * i) / 4 - 2, gy, 4, gh);
    // délai restant, dans un cartouche noir (rouge sur la dernière minute)
    const left = Math.max(0, Math.ceil(p.left));
    const urgent = p.dur > 0 && left <= 60;
    c.fillStyle = urgent ? "#a3241a" : "#1e1611"; c.fillRect(170, 845, 428, 120);
    c.fillStyle = "#f4e6c0";
    c.font = "bold 30px Georgia, serif";
    c.fillText("DÉLAI", 384, 885);
    c.font = "bold 64px Impact, 'Arial Black', sans-serif";
    c.fillText(`${Math.floor(left / 60)} min ${String(left % 60).padStart(2, "0")}`, 384, 950);
    posterTex.update();
}

/* ---------- poêle ---------- */
const STOVE = { x: -1.75, z: -2.95 };
export const stoveId = addPropSpot(STOVE.x, STOVE.z);
const fireMat = mat("stoveFire", "#ff8a30", { emissive: new Color3(1, 0.45, 0.12) });
fireMat.disableLighting = true;
{
    const g = new TransformNode("stove", scene);
    g.position.set(STOVE.x, at(STOVE.x, STOVE.z), STOVE.z);
    const body = cyl("barrel", 0.62, 0.85, darkIronMat, 0, 0.55, 0, g, 12);   // « barrel » : le mineur ne le traverse pas
    cyl("stoveTop", 0.7, 0.06, darkIronMat, 0, 1.0, 0, g, 12);
    cyl("stovePipe", 0.14, 2.6, darkIronMat, 0, 2.3, -0.12, g, 8);
    for (const s of [-1, 1]) cyl("stoveLeg", 0.06, 0.14, darkIronMat, s * 0.2, 0.07, 0.15, g, 6);
    const door = box("stoveDoor", 0.3, 0.22, 0.05, fireMat, 0, 0.5, 0.3, g);    // la porte rougeoie
    for (const m of [body, door, ...g.getChildMeshes()]) (m as Mesh).metadata = { act: "prop", id: stoveId };
}
/** Flammes quand on brûle une lettre. */
export function stoveBurn(): void { miningBurst(new Vector3(STOVE.x, at(STOVE.x, STOVE.z) + 0.8, STOVE.z + 0.25)); fireBoost = 1; }
let fireBoost = 0;

/* ---------- planque ---------- */
const HIDE = { x: -5.4, z: -2.45 };    // en avant de la paroi (qui fait une bosse à cet endroit)
export const hideoutId = addPropSpot(HIDE.x, HIDE.z);
const hideRoot = new TransformNode("hideout", scene);
hideRoot.position.set(HIDE.x, at(HIDE.x, HIDE.z), HIDE.z);
const darkMat = mat("hideHole", "#050404", {});
darkMat.disableLighting = true;
{
    // le trou dans la roche (une plaque noire contre la paroi)
    const hole = MeshBuilder.CreatePlane("hideHole", { width: 1.5, height: 1.8 }, scene);
    hole.material = darkMat; hole.parent = hideRoot;
    hole.position.set(0, 0.92, -0.32); hole.rotation.y = Math.PI;
    hole.metadata = { act: "prop", id: hideoutId };
    // encadrement en rondins
    box("hideBeam", 0.14, 1.95, 0.14, woodDarkMat, -0.82, 0.97, -0.2, hideRoot);
    box("hideBeam", 0.14, 1.95, 0.14, woodDarkMat, 0.82, 0.97, -0.2, hideRoot);
    box("hideBeam", 1.8, 0.14, 0.16, woodDarkMat, 0, 1.95, -0.2, hideRoot);
}
// les planches qui ferment la planque (elles glissent sur le côté à l'ouverture)
const planks = new TransformNode("hidePlanks", scene);
planks.parent = hideRoot;
for (let i = 0; i < 4; i++) {
    const b = box("hidePlank", 0.36, 1.78 - (i % 2) * 0.08, 0.05, i % 2 ? woodMat : woodDarkMat, -0.56 + i * 0.375, 0.92, 0, planks);
    b.rotation.z = (i - 1.5) * 0.025;
    b.metadata = { act: "prop", id: hideoutId };
}
box("hideBar", 1.6, 0.1, 0.06, woodDarkMat, 0, 1.3, 0.04, planks).metadata = { act: "prop", id: hideoutId };
// ce que contient la planque
const fugitive = new TransformNode("fugitive", scene);
fugitive.parent = hideRoot; fugitive.position.set(-0.25, 0, -0.18);
{
    const coat = mat("fugitiveCoat", "#2c2a26", {});
    const body = MeshBuilder.CreateCylinder("fugBody", { diameterTop: 0.34, diameterBottom: 0.5, height: 0.75, tessellation: 10 }, scene);
    body.material = coat; body.parent = fugitive; body.position.y = 0.45; body.rotation.x = 0.25;
    const head = MeshBuilder.CreateSphere("fugHead", { diameter: 0.24, segments: 8 }, scene);
    head.material = mat("fugitiveSkin", "#b08a70", {}); head.parent = fugitive; head.position.set(0, 0.92, 0.1);
    const cap = MeshBuilder.CreateCylinder("fugCap", { diameter: 0.27, height: 0.09, tessellation: 10 }, scene);
    cap.material = coat; cap.parent = fugitive; cap.position.set(0, 1.03, 0.1);
}
const orePile: Mesh[] = [];
for (let i = 0; i < 8; i++) {
    const l = rockLump(0.16, 2, 900 + i, 0.75);
    l.material = oreMat; l.parent = hideRoot;
    l.position.set(0.2 + (i % 4) * 0.14, 0.12 + Math.floor(i / 4) * 0.12, -0.15 + ((i * 7) % 3) * 0.05);
    l.isPickable = false;
    orePile.push(l);
}
const dynCrate = box("dynCrate", 0.45, 0.3, 0.32, redMat, 0.35, 0.16, -0.12, hideRoot);
box("dynLabel", 0.2, 0.12, 0.01, mat("dynLabel", "#e8d8a8", {}), 0, 0.02, 0.165, dynCrate);
let openK = 0;                               // ouverture des planches animée (0 fermé, 1 ouvert)

/* ---------- inspecteur ---------- */
const inspector = new TransformNode("inspector", scene);
const inspBody: TransformNode[] = [];
{
    const coat = mat("inspCoat", "#3c4250", { spec: 0.1 });
    const legs = new TransformNode("inspLegs", scene); legs.parent = inspector;
    for (const s of [-1, 1]) {
        const leg = new TransformNode("inspLeg", scene); leg.parent = legs; leg.position.set(s * 0.12, 0.85, 0);
        const boot = MeshBuilder.CreateCylinder("inspBoot", { diameter: 0.15, height: 0.85, tessellation: 8 }, scene);
        boot.material = mat("inspBoots", "#141210", { spec: 0.4 }); boot.parent = leg; boot.position.y = -0.42;
        inspBody.push(leg);
    }
    const body = MeshBuilder.CreateCylinder("inspCoat", { diameterTop: 0.42, diameterBottom: 0.62, height: 1.05, tessellation: 12 }, scene);
    body.material = coat; body.parent = inspector; body.position.y = 1.25;
    box("inspBelt", 0.5, 0.07, 0.4, mat("inspBelt", "#3a2a1a", {}), 0, 1.25, 0, inspector);
    const head = MeshBuilder.CreateSphere("inspHead", { diameter: 0.27, segments: 10 }, scene);
    head.material = mat("inspSkin", "#c49a80", {}); head.parent = inspector; head.position.y = 1.92;
    // casquette du Comité : calot bleu à bandeau rouge, visière noire
    const capTop = MeshBuilder.CreateCylinder("inspCap", { diameterTop: 0.36, diameterBottom: 0.27, height: 0.1, tessellation: 12 }, scene);
    capTop.material = mat("inspCapBlue", "#1f3a7a", {}); capTop.parent = inspector; capTop.position.y = 2.1;
    const band = MeshBuilder.CreateCylinder("inspBand", { diameter: 0.28, height: 0.05, tessellation: 12 }, scene);
    band.material = redMat; band.parent = inspector; band.position.y = 2.03;
    box("inspVisor", 0.2, 0.02, 0.12, darkIronMat, 0, 2.02, 0.17, inspector);
    box("inspFolder", 0.05, 0.3, 0.22, mat("inspFolder", "#8a6a3a", {}), 0.3, 1.25, 0.05, inspector);
}
inspector.setEnabled(false);

/* ---------- second agent du Comité (fin « Goulag ») : une copie de l'inspecteur, sans dossier ---------- */
const guard = inspector.instantiateHierarchy(null, { doNotInstantiate: true }, (_src, clone) => { clone.name += "G"; })!;
const guardLegs = guard.getChildTransformNodes(false).filter(n => n.name === "inspLegG");
for (const m of guard.getChildMeshes()) if (m.name.startsWith("inspFolder")) m.setEnabled(false);
guard.setEnabled(false);
/** Place le second agent, comme placeInspector. */
export function placeGuard(on: boolean, x = 0, z = 0, ry = 0, walk = 0): void {
    guard.setEnabled(on);
    if (!on) return;
    guard.position.set(x, at(x, z), z);
    guard.rotation.y = ry;
    guardLegs.forEach((leg, i) => { leg.rotation.x = Math.sin(walk * 7 + i * Math.PI) * 0.45; });
}

/* ---------- drapeau rouge planté sur le premier wagon (fin « le Parti vous adore ») ---------- */
const flag = new TransformNode("flag", scene);
{
    flag.parent = oreWagonRoot(0);
    flag.position.set(-0.35, 0.5, 0.25);
    cyl("flagPole", 0.04, 2.0, darkIronMat, 0, 1.0, 0, flag, 6);
    const tex = new DynamicTexture("flagTex", { width: 192, height: 128 }, scene, true);
    const c = tex.getContext() as CanvasRenderingContext2D;
    c.fillStyle = "#b3261e"; c.fillRect(0, 0, 192, 128);
    // petite étoile jaune dans le coin, comme sur le drapeau soviétique
    c.fillStyle = "#f2c230"; c.beginPath();
    for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 7 : 17, a = -Math.PI / 2 + i * Math.PI / 5;
        c.lineTo(34 + Math.cos(a) * r, 30 + Math.sin(a) * r);
    }
    c.fill(); tex.update();
    const fm = new StandardMaterial("flagMat", scene);
    fm.diffuseTexture = tex; fm.emissiveTexture = tex; fm.emissiveColor = new Color3(0.35, 0.35, 0.35);
    fm.backFaceCulling = false;
    const cloth = MeshBuilder.CreatePlane("flagCloth", { width: 0.9, height: 0.6 }, scene);
    cloth.material = fm; cloth.parent = flag;
    cloth.position.set(0.47, 1.68, 0);
    glow.addExcludedMesh(cloth);
}
flag.setEnabled(false);
/** Montre (ou cache) le drapeau ; « t » le fait onduler. */
export function setFlag(on: boolean, t = 0): void {
    flag.setEnabled(on);
    if (on) flag.rotation.y = Math.sin(t * 1.3) * 0.15;
}
/* ---------- personnages de la fin « l'opposition » ---------- */
/* Des silhouettes simples, comme l'inspecteur : deux jambes qui pivotent à la hanche, un manteau (cône), une tête,
   et un couvre-chef. « s » est l'échelle (1 = adulte, plus petit pour les enfants). */
export interface Figure { root: TransformNode; legs: TransformNode[] }
function makeFigure(name: string, coatHex: string, s: number, hat: "cap" | "scarf"): Figure {
    const root = new TransformNode(name, scene);
    const coat = mat(name + "Coat", coatHex, { spec: 0.05 });
    const legs: TransformNode[] = [];
    for (const side of [-1, 1]) {
        const leg = new TransformNode(name + "Leg", scene); leg.parent = root; leg.position.set(side * 0.11 * s, 0.85 * s, 0);
        const boot = MeshBuilder.CreateCylinder(name + "Boot", { diameter: 0.14 * s, height: 0.85 * s, tessellation: 8 }, scene);
        boot.material = darkIronMat; boot.parent = leg; boot.position.y = -0.42 * s;
        legs.push(leg);
    }
    const body = MeshBuilder.CreateCylinder(name + "Body", { diameterTop: 0.36 * s, diameterBottom: 0.58 * s, height: 1.0 * s, tessellation: 12 }, scene);
    body.material = coat; body.parent = root; body.position.y = 1.25 * s;
    const head = MeshBuilder.CreateSphere(name + "Head", { diameter: 0.26 * s, segments: 10 }, scene);
    head.material = mat(name + "Skin", "#c49a80", {}); head.parent = root; head.position.y = 1.9 * s;
    if (hat === "cap") {           // casquette d'ouvrier
        const cap = MeshBuilder.CreateCylinder(name + "Cap", { diameterTop: 0.3 * s, diameterBottom: 0.27 * s, height: 0.09 * s, tessellation: 12 }, scene);
        cap.material = darkIronMat; cap.parent = root; cap.position.y = 2.03 * s;
        box(name + "Visor", 0.18 * s, 0.02, 0.1 * s, darkIronMat, 0, 1.99 * s, 0.15 * s, root);
    } else {                       // fichu noué : une demi-sphère un peu plus grande que la tête
        const sc = MeshBuilder.CreateSphere(name + "Scarf", { diameter: 0.3 * s, segments: 10, slice: 0.55 }, scene);
        sc.material = mat(name + "ScarfMat", "#8a2a22", {}); sc.parent = root; sc.position.y = 1.9 * s;
    }
    for (const m of root.getChildMeshes()) m.isPickable = false;
    root.setEnabled(false);
    return { root, legs };
}
/** Sérioja, l'homme du réseau ; Nadia et les deux enfants. */
export const seriozha = makeFigure("seriozha", "#2c2a26", 1, "cap");
export const nadia = makeFigure("nadia", "#4a3a5a", 0.92, "scarf");
export const macha = makeFigure("macha", "#5a4630", 0.66, "scarf");
export const micha = makeFigure("micha", "#3a4a3a", 0.56, "cap");
/** Place un personnage en (x, z), tourné vers ry ; « walk » anime ses jambes (0 = immobile). */
export function placeFigure(f: Figure, on: boolean, x = 0, z = 0, ry = 0, walk = 0): void {
    f.root.setEnabled(on);
    if (!on) return;
    f.root.position.set(x, at(x, z), z);
    f.root.rotation.y = ry;
    f.legs.forEach((leg, i) => { leg.rotation.x = walk ? Math.sin(walk * 8 + i * Math.PI) * 0.5 : 0; });
}
/** Bâche tirée sur le premier wagon : la famille est cachée dessous. */
const tarp = new TransformNode("tarp", scene);
{
    tarp.parent = oreWagonRoot(0);
    const canvas = mat("tarpMat", "#5a5a3a", { spec: 0.05 });
    const t = box("tarpTop", 1.9, 0.1, 1.2, canvas, 0, 1.2, 0, tarp);
    t.rotation.z = 0.03;
    // la bâche fait des bosses : les silhouettes cachées dessous
    for (const [x, d] of [[-0.45, 0.5], [0.15, 0.4], [0.55, 0.34]] as [number, number][]) {
        const b = MeshBuilder.CreateSphere("tarpBump", { diameter: d, segments: 8, slice: 0.5 }, scene);
        b.material = canvas; b.parent = tarp; b.position.set(x, 1.22, 0);
    }
    for (const m of tarp.getChildMeshes()) m.isPickable = false;
}
tarp.setEnabled(false);
export const setTarp = (on: boolean): void => tarp.setEnabled(on);
/** Centre de l'affiche du Plan (pour cadrer la caméra des cinématiques). */
export const posterPoint = (): Vector3 => new Vector3(POSTER.x, at(POSTER.x, -2.8) + 2.45, POSTER.z);
/** Place l'inspecteur en (x, z), tourné vers l'angle ry ; « walk » anime ses jambes. */
export function placeInspector(on: boolean, x = 0, z = 0, ry = 0, walk = 0): void {
    inspector.setEnabled(on);
    if (!on) return;
    inspector.position.set(x, at(x, z), z);
    inspector.rotation.y = ry;
    inspBody.forEach((leg, i) => { leg.rotation.x = Math.sin(walk * 7 + i * Math.PI) * 0.45; });
}

/* ---------- double fond du wagon (vengeance de l'opposition) ---------- */
export const trapId = addPropSpot(0, 0);
const trap = new TransformNode("wagonTrap", scene);
{
    trap.parent = oreWagonRoot(0);
    // une planche mal fixée et un trou sombre sur le flanc du premier wagon, côté quai
    const hole = box("trapHole", 0.5, 0.2, 0.02, darkMat, 0.3, 0.42, -0.6, trap);
    const board = box("trapBoard", 0.6, 0.08, 0.03, woodMat, 0.25, 0.56, -0.62, trap);
    board.rotation.z = 0.35;
    for (const m of [hole, board]) m.metadata = { act: "prop", id: trapId };
}
trap.setEnabled(false);

/* ---------- mise à jour ---------- */
let posterT = 0;
/** Appelé à chaque image pendant la partie. */
export function updateStoryProps(dt: number, t: number): void {
    posterT -= dt;
    if (posterT <= 0) { posterT = 0.5; drawPoster(); }
    // planches : glissent vers la gauche à l'ouverture
    openK += ((state.hideoutOpen ? 1 : 0) - openK) * Math.min(1, dt * 6);
    planks.position.x = -1.55 * openK;
    fugitive.setEnabled(state.hidFugitive);
    const ore = Math.ceil(Math.min(1, state.hidOre / 40) * orePile.length);
    orePile.forEach((l, i) => l.setEnabled(i < ore));
    dynCrate.setEnabled(state.hidDynamite > 0);
    // le feu du poêle danse, et s'emballe un instant quand on y brûle une lettre
    fireBoost = Math.max(0, fireBoost - dt * 0.6);
    const f = 0.75 + 0.15 * Math.sin(t * 11) + 0.1 * Math.sin(t * 23.3) + fireBoost * 0.8;
    fireMat.emissiveColor.set(1 * f, 0.45 * f, 0.12 * f);
    // le double fond n'apparaît que si l'opposition a trafiqué le wagon ; on suit le wagon pour pouvoir cliquer dessus
    trap.setEnabled(state.skim > 0);
    if (state.skim > 0) {
        const p = oreWagonRoot(0).getAbsolutePosition();
        movePropSpot(trapId, p.x, p.z - 0.6);
    }
}
