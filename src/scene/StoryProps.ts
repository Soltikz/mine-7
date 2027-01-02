import { Color3, DynamicTexture, MeshBuilder, StandardMaterial, TransformNode, Vector3, type Mesh } from "@babylonjs/core";
import { glow, scene } from "./MineScene.ts";
import { box, cyl, darkIronMat, mat, oreMat, redMat, woodDarkMat, woodMat, miningBurst } from "./EnvironmentBuilder.ts";
import { floorHeight, rockLump } from "./Cave.ts";
import { caveRock } from "./Textures.ts";
import { addPropSpot, movePropSpot } from "./Character.ts";
import { oreWagonRoot } from "./CartController.ts";
import { state } from "../core/GameState.ts";
import { PLAN_COUNT } from "../gameplay/Plan.ts";
import { guardP, inspectorP, machaP, michaP, nadiaP, play, placePerson, seriozhaP, type Person } from "./People.ts";

/* Les objets de l'histoire, dans le décor :
   - l'affiche « ПЛАН » au mur : le quota en cours, ce qui est déjà livré et le temps qui reste ;
   - le poêle à côté du bureau : on y brûle les lettres du réseau d'opposition ;
   - la planque : l'entrée d'un tunnel secret fermée par des planches, où l'on cache l'opposant, le minerai détourné
     et la dynamite du réseau (ses gens viennent les chercher par le tunnel). Ouverte, l'inspecteur voit tout ce qu'elle contient ;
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
/* Le poêle : une « bourgeoise » en fonte, comme dans les baraques des mines.
   Caisse carrée rivetée sur quatre pieds, porte à barreaux derrière laquelle dansent des flammes,
   tuyau de fumée avec un coude qui rentre dans la roche, bouilloire sur le dessus, bûches et seau de charbon à côté.
   Quand le joueur a une lettre secrète sur lui, une petite plaque « BRÛLER ICI » s'allume au-dessus de la porte. */
const flames: Mesh[] = [];
let burnSign: Mesh;
const burnMat = mat("stoveSign", "#000000", { spec: 0 });
{
    const g = new TransformNode("stove", scene);
    g.position.set(STOVE.x, at(STOVE.x, STOVE.z), STOVE.z);
    g.rotation.y = 0.15;
    const iron = mat("stoveIron", "#2b2725", { spec: 0.35 });
    const soot = mat("stoveSoot", "#151312", { spec: 0.1 });
    // collision ronde (cylindre invisible nommé « barrel », voir Colliders.ts)
    const col = cyl("barrel", 0.75, 1.0, iron, 0, 0.5, 0, g, 10); col.visibility = 0;
    // pieds, caisse, dessus débordant, rivets
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl("stoveLeg", 0.07, 0.18, soot, sx * 0.24, 0.09, sz * 0.2, g, 6);
    box("stoveBody", 0.62, 0.62, 0.52, iron, 0, 0.49, 0, g);
    box("stoveTop", 0.7, 0.05, 0.6, soot, 0, 0.82, 0, g);
    box("stoveBase", 0.68, 0.05, 0.58, soot, 0, 0.19, 0, g);
    for (const sx of [-1, 1]) for (const sy of [0.28, 0.7]) cyl("stoveRivet", 0.025, 0.015, darkIronMat, sx * 0.27, sy, 0.265, g, 6).rotation.x = Math.PI / 2;
    // foyer : fond rougeoyant, flammes, porte à barreaux
    box("stoveFirebox", 0.36, 0.26, 0.02, fireMat, 0, 0.46, 0.255, g);
    for (let i = 0; i < 4; i++) {
        const f = MeshBuilder.CreateCylinder("stoveFlame", { diameterTop: 0, diameterBottom: 0.09, height: 0.18, tessellation: 5 }, scene);
        f.material = fireMat; f.parent = g; f.position.set(-0.12 + i * 0.08, 0.42, 0.268);
        flames.push(f);
    }
    box("stoveDoorFrame", 0.42, 0.04, 0.03, soot, 0, 0.6, 0.275, g);
    box("stoveDoorFrame", 0.42, 0.04, 0.03, soot, 0, 0.32, 0.275, g);
    for (let i = 0; i < 5; i++) box("stoveBar", 0.022, 0.28, 0.025, soot, -0.18 + i * 0.09, 0.46, 0.28, g);
    cyl("stoveHandle", 0.035, 0.08, brassMatLocal(), 0.23, 0.46, 0.3, g, 8).rotation.x = Math.PI / 2;
    // cendrier en bas
    box("stoveAsh", 0.3, 0.06, 0.02, soot, 0, 0.25, 0.265, g);
    // tuyau : monte, puis coude vers la paroi
    cyl("stovePipe", 0.15, 1.5, soot, 0, 1.6, -0.1, g, 10);
    const elbow = cyl("stovePipe", 0.15, 0.6, soot, 0, 2.38, -0.36, g, 10);
    elbow.rotation.x = Math.PI / 2;
    cyl("stovePipeRing", 0.18, 0.04, darkIronMat, 0, 1.2, -0.1, g, 10);
    // bouilloire sur le dessus
    cyl("kettle", 0.2, 0.15, mat("kettle", "#6a7a70", { spec: 0.5 }), 0.14, 0.92, 0.05, g, 12);
    const spout = cyl("kettleSpout", 0.03, 0.12, darkIronMat, 0.26, 0.95, 0.05, g, 6); spout.rotation.z = -1;
    // bûches et seau de charbon, posés à côté
    for (let i = 0; i < 3; i++) {
        const log = cyl("log", 0.1, 0.45, woodMat, -0.52, 0.06 + (i === 2 ? 0.09 : 0), -0.05 + (i === 2 ? 0 : (i - 0.5) * 0.11), g, 7);
        log.rotation.x = Math.PI / 2;
    }
    cyl("coalBucket", 0.24, 0.24, darkIronMat, 0.5, 0.12, 0.12, g, 10);
    const coal = rockLump(0.09, 1, 1700, 0.7); coal.material = soot; coal.parent = g; coal.position.set(0.5, 0.25, 0.12);
    // plaque « BRÛLER ICI » (allumée seulement quand on a une lettre secrète à faire disparaître)
    const tex = new DynamicTexture("stoveSign", { width: 256, height: 64 }, scene, true);
    const c = tex.getContext() as CanvasRenderingContext2D;
    c.fillStyle = "#b3261e"; c.fillRect(0, 0, 256, 64);
    c.fillStyle = "#f4e6c0"; c.font = "bold 36px Impact, 'Arial Black', sans-serif"; c.textAlign = "center"; c.fillText("🔥 BRÛLER ICI", 128, 46);
    tex.update();
    burnMat.emissiveTexture = tex; burnMat.emissiveColor = new Color3(1, 1, 1); burnMat.disableLighting = true;
    burnSign = MeshBuilder.CreatePlane("stoveSign", { width: 0.8, height: 0.2 }, scene);
    burnSign.material = burnMat; burnSign.parent = g; burnSign.position.set(0, 1.35, -0.01); burnSign.rotation.y = Math.PI;   // accrochée au tuyau, bien visible
    glow.addExcludedMesh(burnSign);
    burnSign.setEnabled(false);
    for (const m of g.getChildMeshes()) (m as Mesh).metadata = { act: "prop", id: stoveId };
}
function brassMatLocal() { return mat("stoveBrass", "#b08a3a", { spec: 0.6 }); }
/** Flammes quand on brûle une lettre. */
export function stoveBurn(): void { miningBurst(new Vector3(STOVE.x, at(STOVE.x, STOVE.z) + 0.8, STOVE.z + 0.25)); fireBoost = 1; }
let fireBoost = 0;

/* ---------- planque : l'entrée du tunnel secret ----------
   Dans le coin nord-est de la galerie principale, près de la sortie, un vieux tunnel abandonné part dans la roche :
   c'est par là que passent les gens du réseau d'opposition. C'est pour cela qu'on y dépose le minerai détourné,
   la dynamite, et qu'on y cache l'homme recherché : ils viennent les chercher par le tunnel.
   - un éperon de roche (blocs empilés) avance contre la paroi ; au milieu, l'entrée du tunnel, boisée de rondins ;
   - derrière les planches, le tunnel s'enfonce sur 2,4 m : sol de planches, cadres de bois, lanterne au fond,
     puis le noir ; un petit chariot à bras reçoit le minerai, la caisse de dynamite est posée à côté ;
   - les planches glissent sur le côté à l'ouverture (clic ou E).
   Avant, la planque était un simple cadre planté au bord du quai, coincé entre un poteau et la voie.
   Repère local : l'entrée regarde vers -z (la galerie), le tunnel s'enfonce vers +z local… retourné de 180° (rotation.y = π)
   pour que le tunnel parte vers le nord, dans la roche. */
export const HIDE = { x: 1.0, z: 7.5 };
export const hideoutId = addPropSpot(HIDE.x, HIDE.z - 0.5);
const hideRoot = new TransformNode("hideout", scene);
hideRoot.position.set(HIDE.x, at(HIDE.x, HIDE.z), HIDE.z);
hideRoot.rotation.y = Math.PI;                       // (local -z = vers le nord : le tunnel part dans la roche)
const darkMat = mat("hideHole", "#050404", {});
darkMat.disableLighting = true;
const tunnelRock = mat("tunnelRock", "#2a2420", { spec: 0 });
const DEPTH = 2.4;                                   // profondeur visible du tunnel
{
    // le fond : le noir, là où le tunnel continue
    const hole = MeshBuilder.CreatePlane("hideHole", { width: 1.5, height: 1.9 }, scene);
    hole.material = darkMat; hole.parent = hideRoot;
    hole.position.set(0, 0.95, -DEPTH); hole.rotation.y = Math.PI;
    hole.metadata = { act: "prop", id: hideoutId };
    // parois, plafond et sol du tunnel (de plus en plus sombres vers le fond grâce à la lumière de la mine)
    for (const sx of [-1, 1]) box("tunnelWall", 0.12, 1.95, DEPTH, tunnelRock, sx * 0.78, 0.97, -DEPTH / 2, hideRoot);
    box("tunnelRoof", 1.7, 0.12, DEPTH, tunnelRock, 0, 1.96, -DEPTH / 2, hideRoot);
    box("tunnelFloor", 1.5, 0.04, DEPTH, woodDarkMat, 0, 0.02, -DEPTH / 2, hideRoot);
    // cadres de bois tous les 0,8 m (le premier fait l'encadrement de l'entrée)
    for (let k = 0; k < 3; k++) {
        const z = -0.2 - k * 0.8;
        box("hideBeam", 0.14, 1.95, 0.14, woodDarkMat, -0.7, 0.97, z, hideRoot);
        box("hideBeam", 0.14, 1.95, 0.14, woodDarkMat, 0.7, 0.97, z, hideRoot);
        box("hideBeam", 1.6, 0.14, 0.16, woodDarkMat, 0, 1.88, z, hideRoot);
    }
    // petite lanterne pendue au fond : on devine que le tunnel continue loin
    const lamp = MeshBuilder.CreateSphere("tunnelLamp", { diameter: 0.1, segments: 8 }, scene);
    lamp.material = mat("tunnelLamp", "#ffb050", { emissive: new Color3(1, 0.6, 0.25) });
    lamp.parent = hideRoot; lamp.position.set(0.45, 1.55, -DEPTH + 0.3);
    // l'éperon de roche autour de l'entrée : des blocs empilés sur les côtés et au-dessus
    for (let i = 0; i < 14; i++) {
        const side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
        const l = rockLump(0.55 + (i % 3) * 0.12, 2, 700 + i, 0.85);
        l.material = caveRock; l.parent = hideRoot;                    // (même roche texturée que les parois)
        l.position.set(side * (1.25 + (i % 3) * 0.15), 0.3 + (row % 4) * 0.55, -0.5 - Math.floor(row / 4) * 1.1);
        l.isPickable = false;
    }
    for (let i = 0; i < 4; i++) {
        const l = rockLump(0.6, 2, 730 + i, 0.8);
        l.material = caveRock; l.parent = hideRoot;                    // (même roche texturée que les parois)
        l.position.set(-0.9 + i * 0.6, 2.35, -0.6 - (i % 2) * 0.7);
        l.isPickable = false;
    }
    hideRoot.getChildMeshes().forEach(m => { if (!m.metadata) m.isPickable = false; });
}
// les planches qui ferment l'entrée (elles glissent sur le côté à l'ouverture)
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
fugitive.parent = hideRoot; fugitive.position.set(-0.3, 0, -0.5);
{
    const coat = mat("fugitiveCoat", "#2c2a26", {});
    const body = MeshBuilder.CreateCylinder("fugBody", { diameterTop: 0.34, diameterBottom: 0.5, height: 0.75, tessellation: 10 }, scene);
    body.material = coat; body.parent = fugitive; body.position.y = 0.45; body.rotation.x = 0.25;
    const head = MeshBuilder.CreateSphere("fugHead", { diameter: 0.24, segments: 8 }, scene);
    head.material = mat("fugitiveSkin", "#b08a70", {}); head.parent = fugitive; head.position.set(0, 0.92, 0.1);
    const cap = MeshBuilder.CreateCylinder("fugCap", { diameter: 0.27, height: 0.09, tessellation: 10 }, scene);
    cap.material = coat; cap.parent = fugitive; cap.position.set(0, 1.03, 0.1);
}
// le chariot à bras du réseau : le minerai mis de côté s'y entasse
const barrow = new TransformNode("hideBarrow", scene);
barrow.parent = hideRoot; barrow.position.set(0.32, 0, -0.9);
{
    box("barrowBox", 0.55, 0.3, 0.75, woodMat, 0, 0.35, 0, barrow);
    box("barrowRim", 0.6, 0.05, 0.8, woodDarkMat, 0, 0.51, 0, barrow);
    for (const sx of [-1, 1]) {
        const w = cyl("barrowWheel", 0.3, 0.05, darkIronMat, sx * 0.3, 0.15, 0.2, barrow, 12);
        w.rotation.z = Math.PI / 2;
        box("barrowHandle", 0.04, 0.04, 0.5, woodDarkMat, sx * 0.22, 0.45, 0.55, barrow);
    }
    barrow.getChildMeshes().forEach(m => (m.isPickable = false));
}
const orePile: Mesh[] = [];
for (let i = 0; i < 8; i++) {
    const l = rockLump(0.13, 2, 900 + i, 0.75);
    l.material = oreMat; l.parent = barrow;
    l.position.set(-0.13 + (i % 2) * 0.26, 0.5 + Math.floor(i / 4) * 0.1, -0.24 + ((i >> 1) % 2) * 0.24 + Math.floor(i / 4) * 0.12);
    l.isPickable = false;
    orePile.push(l);
}
const dynCrate = box("dynCrate", 0.45, 0.3, 0.26, redMat, 0.35, 0.19, -1.7, hideRoot);
box("dynLabel", 0.2, 0.12, 0.01, mat("dynLabel", "#e8d8a8", {}), 0, 0.02, 0.135, dynCrate);
let openK = 0;                               // ouverture des planches animée (0 fermé, 1 ouvert)

/* ---------- inspecteur et second agent du Comité ----------
   Ce sont des personnages animés (People.ts) : manteau gris et casquette du KGB. */
/** Place le second agent (fin « Goulag »), comme placeInspector. */
export function placeGuard(on: boolean, x = 0, z = 0, ry = 0, walk = 0): void {
    placePerson(guardP, on, x, at(x, z), z, ry, walk !== 0);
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
/* ---------- personnages de la fin « l'opposition » ----------
   Sérioja, Nadia et les deux enfants : des personnages animés (People.ts). */
export type Figure = Person;
export const seriozha = seriozhaP, nadia = nadiaP, macha = machaP, micha = michaP;
/** Place un personnage en (x, z), tourné vers ry ; « walk » différent de 0 : il marche. */
export function placeFigure(f: Figure, on: boolean, x = 0, z = 0, ry = 0, walk = 0): void {
    placePerson(f, on, x, at(x, z), z, ry, walk !== 0);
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
/** Place l'inspecteur en (x, z), tourné vers l'angle ry ; « walk » différent de 0 : il marche (run : il court). */
export function placeInspector(on: boolean, x = 0, z = 0, ry = 0, walk = 0, run = false): void {
    placePerson(inspectorP, on, x, at(x, z), z, ry, walk !== 0);
    if (on && run && walk !== 0) play(inspectorP, "Run", 1);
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
    // les flammes dansent derrière les barreaux ; la plaque « BRÛLER ICI » s'allume si on a une lettre secrète
    flames.forEach((fl, i) => { fl.scaling.y = 0.7 + 0.35 * Math.sin(t * (9 + i * 2.3) + i) + fireBoost * 0.8; fl.scaling.x = fl.scaling.z = 0.9 + 0.15 * Math.sin(t * 7 + i * 3); });
    burnSign.setEnabled(state.secretNote && !state.ending);
    if (state.secretNote) burnMat.emissiveColor.setAll(0.35 + 0.1 * Math.sin(t * 5));
    // le double fond n'apparaît que si l'opposition a trafiqué le wagon ; on suit le wagon pour pouvoir cliquer dessus
    trap.setEnabled(state.skim > 0);
    if (state.skim > 0) {
        const p = oreWagonRoot(0).getAbsolutePosition();
        movePropSpot(trapId, p.x, p.z - 0.6);
    }
}
