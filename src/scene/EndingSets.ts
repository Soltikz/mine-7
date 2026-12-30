import { Color3, Color4, DynamicTexture, HemisphericLight, MeshBuilder, ParticleSystem, PointLight, TransformNode, Vector3, type Mesh } from "@babylonjs/core";
import { glow, scene } from "./MineScene.ts";
import { box, cyl, darkIronMat, dotTex, mat, woodDarkMat, woodMat } from "./EnvironmentBuilder.ts";
import { makeOfficial, makePrisoner, placePerson } from "./People.ts";

/* Décors de la fin « Goulag », construits loin de la mine (hors de vue) et allumés seulement pendant la cinématique :
   1. le tribunal (TRIAL) : une salle lambrissée, la grande bannière rouge « au nom du peuple », l'estrade et la table
      à nappe rouge des trois juges, le box de l'accusé avec sa barrière de bois, des bancs vides, deux lampes ;
   2. le camp (CAMP) : la neige, la clôture de barbelés, le portail « Le travail est une affaire d'honneur »,
      le mirador et son projecteur, les baraques au toit enneigé, des sapins dans le brouillard, la neige qui tombe,
      et une colonne de détenus (dont le contremaître) qui passe le portail avant qu'il se referme.
   Ending.ts place la caméra et le mineur ; ce fichier ne s'occupe que des décors et des figurants. */

/** Centre de chaque décor dans la scène (loin de la mine, qui va de x = -46 à x = 9). */
export const TRIAL = new Vector3(80, 0, 0);
export const CAMP = new Vector3(150, 0, 0);

/** Petite enseigne peinte (texture dessinée au canvas) ; bright : combien elle s'éclaire d'elle-même. */
export function painted(name: string, w: number, h: number, draw: (c: CanvasRenderingContext2D, W: number, H: number) => void, bright = 0.3): Mesh {
    const W = 512, H = Math.round(512 * h / w);
    const t = new DynamicTexture(name, { width: W, height: H }, scene, true);
    draw(t.getContext() as CanvasRenderingContext2D, W, H);
    t.update();
    const m = mat(name, "#ffffff", { spec: 0 });
    m.diffuseTexture = t; m.emissiveTexture = t; m.emissiveColor = new Color3(bright, bright, bright);
    const p = MeshBuilder.CreatePlane(name, { width: w, height: h }, scene);
    p.material = m;
    glow.addExcludedMesh(p);                 // (sans halo : le texte resterait illisible)
    return p;
}

/** Étoile d'or (la médaille de Héros du Travail socialiste) : un carré transparent où l'on dessine une étoile
    dorée à cinq branches, avec ses arêtes plus claires ; size : largeur en mètres. Le plan est vu de face côté -z. */
export function goldStar(name: string, size: number): Mesh {
    const S = 128, t = new DynamicTexture(name, { width: S, height: S }, scene, true);
    t.hasAlpha = true;
    const c = t.getContext() as CanvasRenderingContext2D;
    c.clearRect(0, 0, S, S);
    const pt = (i: number, r: number) => { const a = -Math.PI / 2 + i * Math.PI / 5; return [S / 2 + r * Math.cos(a), S / 2 + 6 + r * Math.sin(a)]; };
    // chaque branche en deux moitiés, l'une claire, l'autre foncée : l'étoile a l'air taillée
    for (let i = 0; i < 10; i += 2) for (const [j, col] of [[i - 1, "#a87818"], [i + 1, "#f6d266"]] as const) {
        const a = pt(i, 60), b = pt(j, 24);
        c.fillStyle = col; c.beginPath(); c.moveTo(S / 2, S / 2 + 6); c.lineTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.closePath(); c.fill();
    }
    t.update();
    const m = mat(name, "#ffffff", { spec: 0.6 });
    m.diffuseTexture = t; m.emissiveTexture = t; m.emissiveColor = new Color3(0.35, 0.3, 0.2);
    m.useAlphaFromDiffuseTexture = true; m.backFaceCulling = false;
    const p = MeshBuilder.CreatePlane(name, { size }, scene);
    p.material = m; p.isPickable = false;
    return p;
}

/* ---------- 1. le tribunal ---------- */
const trial = new TransformNode("trialSet", scene);
trial.position.copyFrom(TRIAL);
const trialLights: PointLight[] = [];
{
    const plaster = mat("trialWall", "#6e624f", { spec: 0 });
    const parquet = mat("trialFloor", "#4a3322", { spec: 0.1 });
    box("tFloor", 10, 0.1, 9, parquet, 0, -0.05, 0, trial);
    box("tCeil", 10, 0.1, 9, woodDarkMat, 0, 4.6, 0, trial);
    box("tBack", 10, 4.6, 0.1, plaster, 0, 2.3, 4.5, trial);
    box("tFront", 10, 4.6, 0.1, plaster, 0, 2.3, -4.5, trial);
    for (const s of [-1, 1]) box("tSide", 0.1, 4.6, 9, plaster, s * 5, 2.3, 0, trial);
    // lambris sombre en bas des murs
    box("tPanel", 10, 1.2, 0.06, woodDarkMat, 0, 0.6, 4.42, trial);
    for (const s of [-1, 1]) box("tPanel", 0.06, 1.2, 9, woodDarkMat, s * 4.94, 0.6, 0, trial);
    // grande bannière rouge au mur du fond : étoile dorée, « СССР », « ИМЕНЕМ НАРОДА » (au nom du peuple)
    const banner = painted("trialBanner", 2.4, 3.2, (c, W, H) => {
        c.fillStyle = "#9e1b14"; c.fillRect(0, 0, W, H);
        c.fillStyle = "#e0b43a";
        c.beginPath();
        for (let i = 0; i < 10; i++) { const r = i % 2 ? 60 : 150, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(W / 2 + r * Math.cos(a), 230 + r * Math.sin(a)); }
        c.closePath(); c.fill();
        c.textAlign = "center"; c.font = "bold 92px Impact, 'Arial Black', sans-serif"; c.fillText("СССР", W / 2, 470);
        c.font = "bold 44px Georgia, serif"; c.fillText("ИМЕНЕМ", W / 2, 560); c.fillText("НАРОДА", W / 2, 615);
    }, 0.35);
    banner.parent = trial; banner.position.set(0, 2.75, 4.43);          // (un plan se voit de face côté -z : vers la salle)
    // deux drapeaux rouges sur hampes, de part et d'autre
    for (const s of [-1, 1]) {
        cyl("tPole", 0.06, 3.2, darkIronMat, s * 2.2, 1.6, 4.0, trial, 6);
        box("tFlag", 0.03, 1.0, 0.8, mat("tFlagMat", "#8a1a14", {}), s * 2.2, 2.6, 3.6, trial);
    }
    // estrade, table des juges à nappe rouge, trois chaises à haut dossier
    box("tDais", 6.4, 0.3, 2.4, woodDarkMat, 0, 0.15, 3.2, trial);
    box("tTable", 5.2, 0.9, 0.9, woodMat, 0, 0.75, 2.4, trial);
    const cloth = mat("tClothMat", "#6e1510", { spec: 0.05 });            // rouge sombre (le rouge vif du jeu éblouissait)
    box("tCloth", 5.25, 0.8, 0.03, cloth, 0, 0.75, 1.94, trial);
    for (const x of [-1.4, 0, 1.4]) box("tChair", 0.7, 1.6, 0.1, woodDarkMat, x, 1.1, 3.75, trial);
    // sur la table : un encrier, des dossiers, le marteau du juge
    box("tFile", 0.5, 0.06, 0.35, mat("tPaper", "#d8cfb4", {}), -0.6, 1.23, 2.35, trial);
    box("tFile", 0.45, 0.1, 0.32, mat("tFolder", "#8a6a3a", {}), 0.7, 1.25, 2.3, trial);
    cyl("tGavel", 0.08, 0.25, woodDarkMat, 0.25, 1.25, 2.2, trial, 8).rotation.z = Math.PI / 2;
    // le box de l'accusé : barrière de bois sur trois côtés
    for (const [x, z, w, d] of [[0, -0.95, 1.8, 0.08], [-0.9, -1.6, 0.08, 1.3], [0.9, -1.6, 0.08, 1.3]] as const) {
        box("tDock", w, 0.09, d, woodMat, x, 1.0, z, trial);
        box("tDockLow", w, 0.06, d, woodMat, x, 0.5, z, trial);
    }
    for (const [x, z] of [[-0.9, -0.95], [0.9, -0.95], [-0.9, -2.25], [0.9, -2.25]]) box("tDockPost", 0.1, 1.05, 0.1, woodDarkMat, x, 0.52, z, trial);
    // table du procureur, sur le côté
    box("tProsDesk", 1.4, 0.85, 0.7, woodMat, 3.2, 0.43, 0.6, trial);
    // bancs vides du public
    for (const z of [-3.0, -3.9]) for (const x of [-2.6, 2.6]) {
        box("tBench", 3.0, 0.08, 0.4, woodMat, x, 0.48, z, trial);
        box("tBenchBack", 3.0, 0.5, 0.06, woodMat, x, 0.8, z - 0.2, trial);
    }
    // fenêtres hautes, avec la lumière froide de l'hiver et des barreaux
    const cold = mat("tWindow", "#9fb4c8", { emissive: new Color3(0.45, 0.55, 0.65) });
    for (const z of [-2, 1.5]) {
        box("tWin", 0.04, 1.2, 1.0, cold, -4.93, 3.2, z, trial);
        for (let i = 0; i < 4; i++) box("tBar", 0.06, 1.2, 0.04, darkIronMat, -4.9, 3.2, z - 0.36 + i * 0.24, trial);
    }
    // deux lampes suspendues, et leurs lumières (renderPriority : elles passent avant celles de la mine)
    for (const [z, k] of [[1.6, 1.3], [-1.6, 0.8]] as const) {
        cyl("tCord", 0.02, 1.0, darkIronMat, 0, 4.1, z, trial, 4);
        cyl("tShade", 0.5, 0.22, mat("tShadeMat", "#2c3a2a", {}), 0, 3.5, z, trial, 12);
        cyl("tBulb", 0.14, 0.08, mat("tBulbMat", "#fff2c0", { emissive: new Color3(1, 0.9, 0.6) }), 0, 3.38, z, trial, 8);
        const l = new PointLight("trialLight", TRIAL.add(new Vector3(0, 3.3, z)), scene);
        l.diffuse = new Color3(1, 0.86, 0.62); l.intensity = k; l.range = 11; l.renderPriority = 10;
        l.setEnabled(false);
        trialLights.push(l);
    }
}
trial.getChildMeshes().forEach(m => (m.isPickable = false));
trial.setEnabled(false);
/** Les trois juges, en vareuse sombre (celui du milieu, le président, en noir). */
const judges = [makeOfficial("judgeL", "#3c3f46"), makeOfficial("judgeC", "#22242a", "#7a1a14"), makeOfficial("judgeR", "#3c3f46")];

/* ---------- 2. le camp ---------- */
const camp = new TransformNode("campSet", scene);
camp.position.copyFrom(CAMP);
const gateL = new TransformNode("gateL", scene), gateR = new TransformNode("gateR", scene);
let beam: Mesh;
{
    const snow = mat("campSnow", "#d6dce2", { spec: 0.05 });
    const ground = MeshBuilder.CreateGround("campGround", { width: 160, height: 160 }, scene);
    ground.material = snow; ground.parent = camp;
    const post = mat("campPost", "#3a2e24", {});
    const wire = mat("campWire", "#2a2a2a", { spec: 0.4 });
    // clôture de barbelés : poteaux tous les 3 m, quatre fils, bras penché vers l'extérieur avec deux fils
    for (let x = -30; x <= 30; x += 3) {
        if (Math.abs(x) < 2.5) continue;
        cyl("cPost", 0.16, 3.0, post, x, 1.5, 0, camp, 6);
        const arm = box("cArm", 0.08, 0.8, 0.08, post, x, 3.25, -0.25, camp); arm.rotation.x = -0.6;
    }
    for (const s of [-1, 1]) {
        const x0 = s * 2.4, x1 = s * 30, len = Math.abs(x1 - x0), mid = (x0 + x1) / 2;
        for (const y of [0.5, 1.1, 1.7, 2.3, 2.9]) cyl("cWire", 0.025, len, wire, mid, y, 0, camp, 4).rotation.z = Math.PI / 2;
        for (const [y, z] of [[3.3, -0.3], [3.55, -0.5]]) cyl("cWire", 0.025, len, wire, mid, y, z, camp, 4).rotation.z = Math.PI / 2;
    }
    // portail : deux grands poteaux, le linteau et l'enseigne « Le travail est une affaire d'honneur »
    for (const s of [-1, 1]) cyl("cGatePost", 0.3, 4.6, post, s * 2.5, 2.3, 0, camp, 8);
    box("cLintel", 5.6, 0.3, 0.3, post, 0, 4.5, 0, camp);
    const sign = painted("campSign", 4.4, 0.8, (c, W, H) => {
        c.fillStyle = "#8a1a14"; c.fillRect(0, 0, W, H);
        c.fillStyle = "#f0e6cc"; c.textAlign = "center"; c.font = "bold 58px Impact, 'Arial Black', sans-serif";
        c.fillText("ТРУД — ДЕЛО ЧЕСТИ", W / 2, H / 2 + 20);
    }, 0.25);
    sign.parent = camp; sign.position.set(0, 3.95, -0.18);
    // les deux battants du portail (cadre de bois, croix, barbelés), qui pivotent sur leurs gonds
    for (const [g, s] of [[gateL, -1], [gateR, 1]] as const) {
        g.parent = camp; g.position.set(s * 2.3, 0, 0);
        const w = 2.2, cx = -s * w / 2;
        box("cLeaf", w, 0.12, 0.1, post, cx, 0.4, 0, g);
        box("cLeaf", w, 0.12, 0.1, post, cx, 2.6, 0, g);
        box("cLeaf", 0.12, 2.4, 0.1, post, cx - s * (w / 2 - 0.06) * -1, 1.5, 0, g);
        const d = box("cLeafX", 0.1, 3.0, 0.08, post, cx, 1.5, 0, g); d.rotation.z = s * 0.75;
        for (const y of [1.0, 1.5, 2.0]) cyl("cWire", 0.02, w, wire, cx, y, 0, g, 4).rotation.z = Math.PI / 2;
    }
    // mirador : quatre pieds, plate-forme, garde-corps, toit pointu enneigé, projecteur et son faisceau
    const tower = new TransformNode("cTower", scene); tower.parent = camp; tower.position.set(6, 0, 1.2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const leg = box("cTowerLeg", 0.2, 6.4, 0.2, post, sx * 1.1, 3.1, sz * 1.1, tower); leg.rotation.z = -sx * 0.04; leg.rotation.x = sz * 0.04;
    }
    box("cTowerDeck", 3.0, 0.15, 3.0, post, 0, 6.2, 0, tower);
    for (const s of [-1, 1]) { box("cTowerRail", 3.0, 0.9, 0.08, post, 0, 6.7, s * 1.45, tower); box("cTowerRail", 0.08, 0.9, 3.0, post, s * 1.45, 6.7, 0, tower); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box("cTowerPost", 0.1, 1.4, 0.1, post, sx * 1.4, 7.4, sz * 1.4, tower);
    const roof = MeshBuilder.CreateCylinder("cTowerRoof", { diameterTop: 0, diameterBottom: 4.4, height: 1.3, tessellation: 4 }, scene);
    roof.material = snow; roof.parent = tower; roof.position.y = 8.7; roof.rotation.y = Math.PI / 4;
    cyl("cLamp", 0.45, 0.5, darkIronMat, -1.2, 7.1, -1.2, tower, 10).rotation.x = 1.0;
    const beamMat = mat("cBeam", "#fff6d8", { emissive: new Color3(1, 0.96, 0.8) });
    beamMat.alpha = 0.06; beamMat.disableLighting = true;
    beam = MeshBuilder.CreateCylinder("cBeam", { diameterTop: 0.4, diameterBottom: 4, height: 14, tessellation: 16 }, scene);
    beam.material = beamMat; beam.parent = tower; beam.position.set(-1.2, 7.1, -1.2);
    beam.setPivotPoint(new Vector3(0, 7, 0));
    glow.addExcludedMesh(beam);                          // (sans halo : il éblouissait tout le plan)
    // baraques : longues cabanes de bois, toit enneigé, petites fenêtres éclairées
    const hutWood = mat("campHut", "#3b3026", {});
    const lit = mat("campWindow", "#ffcf7a", { emissive: new Color3(0.9, 0.65, 0.3) });
    for (const [x, z, r] of [[-9, 11, 0.05], [2, 13, -0.03], [12, 10, 0.08], [-18, 16, 0], [20, 17, 0.1]]) {
        const h = new TransformNode("cHut", scene); h.parent = camp; h.position.set(x, 0, z); h.rotation.y = r;
        box("cHutBody", 9, 2.6, 4.2, hutWood, 0, 1.3, 0, h);
        for (const s of [-1, 1]) { const rf = box("cHutRoof", 9.4, 0.25, 2.6, snow, 0, 3.15, s * 1.05, h); rf.rotation.x = s * 0.5; }
        for (let i = -3; i <= 3; i += 2) box("cHutWin", 0.6, 0.5, 0.05, lit, i * 1.1, 1.6, -2.12, h);
    }
    // sapins sombres dans le brouillard, tout autour
    const pine = mat("campPine", "#1e2a22", {});
    for (let i = 0; i < 40; i++) {
        const a = i * 2.4, r = 28 + (i * 37) % 25;
        const x = Math.cos(a) * r, z = Math.abs(Math.sin(a)) * r + 8;
        const tr = MeshBuilder.CreateCylinder("cPine", { diameterTop: 0, diameterBottom: 2.4 + (i % 3) * 0.6, height: 6 + (i % 4), tessellation: 7 }, scene);
        tr.material = pine; tr.parent = camp; tr.position.set(x, 3 + (i % 4) / 2, z);
    }
}
camp.getChildMeshes().forEach(m => (m.isPickable = false));
camp.setEnabled(false);
gateL.setEnabled(false); gateR.setEnabled(false);
/** Lumière du ciel d'hiver (seulement pendant le plan du camp). */
const sky = new HemisphericLight("campSky", new Vector3(0.2, 1, -0.3), scene);
sky.diffuse = new Color3(0.72, 0.78, 0.9); sky.groundColor = new Color3(0.28, 0.3, 0.36); sky.intensity = 0.8; sky.renderPriority = 10;
sky.setEnabled(false);
/** Neige qui tombe devant la caméra. */
const snowPs = new ParticleSystem("campSnowfall", 2500, scene);
snowPs.particleTexture = dotTex;
snowPs.emitter = CAMP.add(new Vector3(0, 9, -6));
snowPs.minEmitBox = new Vector3(-18, 0, -14); snowPs.maxEmitBox = new Vector3(18, 2, 14);
snowPs.color1 = new Color4(1, 1, 1, 0.9); snowPs.color2 = new Color4(0.85, 0.9, 1, 0.7); snowPs.colorDead = new Color4(1, 1, 1, 0);
snowPs.minSize = 0.04; snowPs.maxSize = 0.11; snowPs.minLifeTime = 4; snowPs.maxLifeTime = 7;
snowPs.emitRate = 500; snowPs.gravity = new Vector3(0.4, -1.6, 0);
snowPs.direction1 = new Vector3(-0.3, -1, -0.2); snowPs.direction2 = new Vector3(0.5, -1, 0.3);
snowPs.minEmitPower = 0.2; snowPs.maxEmitPower = 0.6;
/** Les détenus de la colonne, et le garde du camp. */
const prisoners = [0, 1, 2, 3].map(makePrisoner);
const campGuard = makeOfficial("campGuard", "#4a5238", "#22345e", true);

/* ---------- ambiance (ciel, brouillard, lumière ambiante) ---------- */
let saved: { clear: Color4; fog: Color3; dens: number; amb: Color3 } | null = null;
/** Change l'ambiance de la scène pour un décor (ciel, brouillard, lumière ambiante) ; null : on retrouve celle de la mine.
    (Partagé par tous les décors de fin : camp, cérémonie, frontière, chambre.) */
export function setMood(m: { clear: [number, number, number]; fog: [number, number, number]; dens: number; amb: [number, number, number] } | null): void {
    if (m) {
        saved ??= { clear: scene.clearColor.clone(), fog: scene.fogColor.clone(), dens: scene.fogDensity, amb: scene.ambientColor.clone() };
        scene.clearColor = new Color4(...m.clear, 1); scene.fogColor = new Color3(...m.fog); scene.fogDensity = m.dens;
        scene.ambientColor = new Color3(...m.amb);
    } else if (saved) {
        scene.clearColor = saved.clear; scene.fogColor = saved.fog; scene.fogDensity = saved.dens; scene.ambientColor = saved.amb; saved = null;
    }
}

/* ---------- allumer / éteindre les décors ---------- */
/** Allume le décor demandé (null : tout éteint, on retrouve l'ambiance de la mine). */
export function showSet(which: "trial" | "camp" | null): void {
    trial.setEnabled(which === "trial");
    trialLights.forEach(l => l.setEnabled(which === "trial"));
    for (const j of judges) placePerson(j, false);
    const c = which === "camp";
    camp.setEnabled(c); gateL.setEnabled(c); gateR.setEnabled(c); sky.setEnabled(c);
    for (const p of [...prisoners, campGuard]) placePerson(p, false);
    if (c) {
        // ciel blanc-gris, brouillard de neige, lumière ambiante froide
        setMood({ clear: [0.55, 0.6, 0.66], fog: [0.55, 0.6, 0.66], dens: 0.028, amb: [0.5, 0.55, 0.66] });
        snowPs.start();
    } else {
        snowPs.stop(); snowPs.reset();
        setMood(null);
    }
}

/** Tribunal : les trois juges debout derrière leur table (u : secondes depuis le début du plan). */
export function updateTrial(): void {
    judges.forEach((j, i) => placePerson(j, true, TRIAL.x + (i - 1) * 1.4, 0.3, TRIAL.z + 3.0, Math.PI, false));
}

/** Où se trouve, à l'instant u (secondes depuis l'arrivée au camp), le détenu n° i de la colonne (0 = le contremaître). */
export function columnAt(i: number, u: number): Vector3 {
    const z = -9 + 1.4 * u - i * 1.1;                    // départ à 9 m du portail, 1,1 m entre deux détenus
    return CAMP.add(new Vector3(Math.sin(i * 1.7) * 0.35, 0, Math.min(z, 6 - i * 0.9)));
}
/** Camp : la colonne avance vers le portail ; le garde marche à côté ; le faisceau du mirador balaie la neige ;
    à partir de « closeAt », les battants du portail se referment (k : 0 ouvert → 1 fermé). */
export function updateCamp(u: number, closeAt: number): void {
    prisoners.forEach((p, i) => {
        const a = columnAt(i + 1, u), b = columnAt(i + 1, u + 0.1);
        placePerson(p, true, a.x, 0, a.z, 0, b.z > a.z + 0.001);
    });
    const g = columnAt(2, u).add(new Vector3(1.6, 0, 0)), gb = columnAt(2, u + 0.1);
    placePerson(campGuard, true, g.x, 0, g.z, 0, gb.z > g.z - 1.6 + 0.001 && gb.z < 5);
    beam.rotation.set(0.75 + 0.15 * Math.sin(u * 0.5), 0.6 * Math.sin(u * 0.35), 0);
    const k = Math.min(1, Math.max(0, (u - closeAt) / 2.2));
    const open = 1 - k * k * (3 - 2 * k);
    gateL.rotation.y = -open * 1.45; gateR.rotation.y = open * 1.45;
}
