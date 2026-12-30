import { Color3, Mesh, MeshBuilder, TransformNode, Vector3 } from "@babylonjs/core";
import { bus } from "../core/EventBus.ts";
import { state } from "../core/GameState.ts";
import { camera, scene } from "./MineScene.ts";
import {
    box, brassMat, darkIronMat, EXTR_CART_X, ironMat, leverPivot, ledMat, mat, miningBurst, oreMat, RAIL_Z, redMat,
    trackSlope, trackZ, woodDarkMat, woodMat, X_DARK, X_DOOR, X_LOAD,
} from "./EnvironmentBuilder.ts";
import { setAlert } from "./LightingFX.ts";
import { rockLump } from "./Cave.ts";

/* Le convoi : un wagon passager en tête (côté bureau), suivi de 1 à 5 wagons de minerai.
   Chaque achat « Wagon de minerai supplémentaire » accroche un wagon de plus à l'arrière.
   Toutes les voitures suivent le tracé de la voie : on ne stocke que l'abscisse de la tête (hx),
   la voiture n°i est à hx - i × SP, et sa position z / son orientation viennent de trackZ / trackSlope. */

/* ---------- porte de la mine (herse blindée) ---------- */
export const mineDoor = new TransformNode("mineDoor", scene);
mineDoor.position.set(X_DOOR - 0.12, 0, RAIL_Z);
{
    const w = 1.9, h = 2.3;
    box("doorPlate", 0.1, h, w, ironMat, 0, h / 2, 0, mineDoor);
    for (let i = -4; i <= 4; i++) box("doorBar", 0.16, h, 0.06, darkIronMat, 0, h / 2, i * 0.22, mineDoor);
    for (const y of [0.4, 1.15, 1.9]) box("doorRib", 0.18, 0.1, w, darkIronMat, 0, y, 0, mineDoor);
    box("doorSign", 0.14, 0.45, 0.45, redMat, 0, 1.15, 0, mineDoor);
}
let doorOpen = 0;       // 0 fermée, 1 ouverte
let doorTarget = 0;

/* ---------- voitures ---------- */
/** Minerai porté par un wagon : 10, plus 4 par niveau de rehausses en planches. */
export const orePerWagon = (): number => 10 + 4 * state.lv.planks;
export const MAX_ORE_WAGONS = 5;
const SP = 2.05;                      // distance entre deux voitures (centre à centre)
const HEAD_LOAD = X_LOAD + SP;        // à quai : le 1er wagon de minerai reste à X_LOAD, comme avant
const oreWagons = () => Math.min(MAX_ORE_WAGONS, 1 + state.lv.bin);

/* Les blocs de minerai dans les wagons prennent la couleur de ce que contient le convoi :
   orange (fer), vert lumineux (uranium), gris terne (minerai pauvre), dans les mêmes proportions (state.convoyMix). */
export const wagonIron = mat("wagonIron", "#c8692a", { spec: 0.15, emissive: new Color3(0.12, 0.05, 0.01) });
export const wagonUranium = mat("wagonUranium", "#4ccf3c", { spec: 0.2, emissive: new Color3(0.05, 0.22, 0.04) });
export const wagonPoor = mat("wagonPoor", "#6d6a66", { spec: 0.05 });
/** Valeur fixe de 0 à 1 propre à chaque bloc : elle décide de sa sorte selon les proportions du convoi. */
const chunkDraw = (wagon: number, i: number): number => { const v = Math.sin(wagon * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };

interface Car { root: TransformNode; wheels: TransformNode[]; chunks: Mesh[]; shown: number; planks: TransformNode[] }
const cars: Car[] = [];

/** Essieux et roues communs aux deux types de voiture. */
function addWheels(root: TransformNode): TransformNode[] {
    const out: TransformNode[] = [];
    for (const sx of [-0.55, 0.55]) {
        const axle = MeshBuilder.CreateCylinder("axle", { diameter: 0.06, height: 0.95, tessellation: 8 }, scene);
        axle.material = darkIronMat; axle.parent = root; axle.rotation.x = Math.PI / 2; axle.position.set(sx, 0.2, 0);
        for (const sz of [-1, 1]) {
            const piv = new TransformNode("wheel", scene);
            piv.parent = root; piv.position.set(sx, 0.2, sz * 0.46);
            const wh = MeshBuilder.CreateCylinder("wh", { diameter: 0.4, height: 0.07, tessellation: 18 }, scene);
            wh.material = darkIronMat; wh.rotation.x = Math.PI / 2; wh.parent = piv;
            const hub = MeshBuilder.CreateCylinder("hub", { diameter: 0.13, height: 0.1, tessellation: 8 }, scene);
            hub.material = brassMat; hub.rotation.x = Math.PI / 2; hub.parent = piv;
            box("spoke", 0.34, 0.03, 0.03, ironMat, 0, 0, sz * 0.04, piv);
            out.push(piv);
        }
    }
    // attelage vers la voiture suivante
    box("coupler", 0.45, 0.07, 0.07, darkIronMat, -1.02, 0.42, 0, root);
    return out;
}

/** Wagon passager : plancher en bois, banquette à dossier, rambarde en laiton et petite lanterne. */
function buildPassenger(): Car {
    const root = new TransformNode("carPassenger", scene);
    const body = new TransformNode("pBody", scene);
    body.parent = root; body.position.y = 0.45;
    box("pFloor", 1.7, 0.08, 1.05, woodMat, 0, 0, 0, body);
    for (const s of [-1, 1]) {
        box("pSide", 1.7, 0.3, 0.06, ironMat, 0, 0.17, s * 0.52, body);
        box("pBand", 1.74, 0.08, 0.08, redMat, 0, 0.33, s * 0.53, body);
        box("pPost", 0.06, 0.55, 0.06, brassMat, 0.75, 0.6, s * 0.48, body);
    }
    box("pRail", 0.06, 0.06, 1.0, brassMat, 0.75, 0.88, 0, body);        // rambarde avant
    box("pSeat", 0.55, 0.1, 0.9, woodDarkMat, -0.25, 0.3, 0, body);      // banquette
    box("pBack", 0.1, 0.55, 0.9, woodDarkMat, -0.55, 0.55, 0, body);     // dossier
    const lamp = MeshBuilder.CreateCylinder("pLamp", { diameter: 0.14, height: 0.2, tessellation: 8 }, scene);
    lamp.material = mat("pLampGlass", "#ffcc88", { emissive: new Color3(1, 0.62, 0.28) });
    lamp.parent = body; lamp.position.set(0.86, 0.5, 0);
    const wheels = addWheels(root);
    for (const m of root.getChildMeshes()) m.metadata = { act: "seat" };
    return { root, wheels, chunks: [], shown: 0, planks: [] };
}

/* Emplacements des blocs de minerai dans une benne : 2 couches de base, puis une couche de plus par rehausse.
   Les couches alternent 4×3 et 3×2 blocs pour s'empiler en quinconce. */
export const MAX_PLANKS = 3;
const SLOTS: { x: number; y: number; z: number }[] = [];
const layerEnd: number[] = [];       // layerEnd[k] = nombre de blocs des couches 0..k
for (let layer = 0; layer < 2 + MAX_PLANKS; layer++) {
    const nx = layer % 2 ? 3 : 4, nz = layer % 2 ? 2 : 3;
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) SLOTS.push({ x: (i - (nx - 1) / 2) * 0.36, y: 0.62 + layer * 0.18, z: (k - (nz - 1) / 2) * 0.3 });
    layerEnd.push(SLOTS.length);
}
/** Hauteur (repère du wagon) du bas de la rehausse n°L (1 à 3), posée sur le bord de la benne. */
const plankY = (L: number) => 1.08 + (L - 1) * 0.19;
/** Wagon de minerai : benne en fer et blocs de minerai qui apparaissent à mesure qu'on le remplit. */
function buildOreWagon(idx: number): Car {
    const root = new TransformNode("carOre" + idx, scene);
    const body = new TransformNode("cartBody", scene);
    body.parent = root; body.position.y = 0.45;
    box("cFloor", 1.7, 0.08, 1.05, ironMat, 0, 0, 0, body);
    for (const s of [-1, 1]) {
        box("cSideZ", 1.7, 0.6, 0.07, ironMat, 0, 0.32, s * 0.52, body).rotation.x = -s * 0.12;
        box("cSideX", 0.07, 0.6, 1.05, ironMat, s * 0.85, 0.32, 0, body).rotation.z = s * 0.1;
        box("cBand", 1.78, 0.12, 0.09, redMat, 0, 0.55, s * 0.56, body);
        box("cCorner", 0.1, 0.7, 0.1, darkIronMat, s * 0.86, 0.35, s * 0.53, body);
        box("cCorner", 0.1, 0.7, 0.1, darkIronMat, -s * 0.86, 0.35, s * 0.53, body);
    }
    const wheels = addWheels(root);
    const chunks = SLOTS.map((s, i) => {
        const m = rockLump(0.17 + (i % 3) * 0.02, 2, 400 + idx * 50 + i, 0.75);
        m.material = oreMat;
        m.parent = root;
        m.position.set(s.x + ((i * 37) % 7 - 3) * 0.012, s.y, s.z + ((i * 53) % 5 - 2) * 0.012);
        m.rotation.set(i * 0.7, i * 1.3, i * 0.4);
        m.setEnabled(false);
        return m;
    });
    // rehausses en planches : un cadre de 4 planches par niveau, montré selon le niveau acheté
    const planks: TransformNode[] = [];
    for (let L = 1; L <= MAX_PLANKS; L++) {
        const lvl = new TransformNode("plankLv" + L, scene);
        lvl.parent = root;
        const y = plankY(L) + 0.08;
        for (const s of [-1, 1]) {
            box("plankZ", 1.82, 0.16, 0.06, L % 2 ? woodMat : woodDarkMat, 0, y, s * 0.58, lvl);
            box("plankX", 0.06, 0.16, 1.18, L % 2 ? woodDarkMat : woodMat, s * 0.91, y, 0, lvl);
            // montants qui tiennent les planches aux coins
            box("stake", 0.07, 0.24, 0.07, darkIronMat, s * 0.88, y, s * 0.55, lvl);
            box("stake", 0.07, 0.24, 0.07, darkIronMat, -s * 0.88, y, s * 0.55, lvl);
        }
        lvl.setEnabled(false);
        planks.push(lvl);
    }
    for (const m of root.getChildMeshes()) m.metadata = { act: "cart" };
    return { root, wheels, chunks, shown: 0, planks };
}
cars.push(buildPassenger());
for (let i = 0; i < MAX_ORE_WAGONS; i++) cars.push(buildOreWagon(i));
/** Nœud racine du i-ème wagon de minerai (0 = le premier derrière le wagon passager). */
export const oreWagonRoot = (i: number): TransformNode => cars[1 + i].root;

/* ---------- machine à états ---------- */
type S = "IDLE_LOADING" | "FETCHING" | "LOADING_EXTRACTOR" | "DRIVING" | "SHUTTLE_BACK" | "LEVER_PULLED" | "DOOR_OPENING" | "CART_DEPARTING" | "OFFSCREEN_UNLOADING" | "DOOR_REOPENING" | "CART_RETURNING" | "REARMING";
let st: S = "IDLE_LOADING";
let timer = 0;
let v = 0;
let hx = HEAD_LOAD;       // abscisse du wagon passager (tête du convoi)
let leverA = 0;           // 0 (armé) → 0.78 (tiré)
export const cartState = (): S => st;
const carX = (i: number) => hx - SP * i;
/** Abscisse du 1er wagon de minerai (là où le mineur vide son sac). */
export const cartX = (): number => carX(1);
/** Voitures visibles du convoi (position au sol et orientation), pour les collisions du mineur. */
export const convoyCars = (): { x: number; z: number; ry: number }[] =>
    cars.filter(c => c.root.isEnabled()).map(c => ({ x: c.root.position.x, z: c.root.position.z, ry: c.root.rotation.y }));
// le levier bascule vers le joueur (côté -x) : vers la porte, sa poignée rentrait dans le mur
const LEVER_PULLED = 0.78;

/* ---------- monter / descendre (wagon passager) ---------- */
/** On ne monte ou ne descend que lorsque le convoi est arrêté : à quai, ou n'importe où pendant la conduite si on a freiné. */
export const trainStopped = (): boolean => st === "IDLE_LOADING" || (st === "DRIVING" && Math.abs(v) < 0.05);
export const seatX = (): number => carX(0);
export const nearSeat = (x: number, z: number): boolean => Math.hypot(x - carX(0), z - trackZ(carX(0))) < 2.4;
/** Position et orientation du siège, que le mineur recopie quand il est assis. */
export function seatPose(): { x: number; y: number; z: number; yaw: number } {
    const x = carX(0) - 0.25, rot = -Math.atan(trackSlope(x));
    return { x, y: -0.15, z: trackZ(x), yaw: Math.PI / 2 + rot };
}
/* ---------- conduite manuelle ---------- */
/** Le joueur vient de s'asseoir à quai : il conduit le convoi avec Z / S. */
export function startDrive(): void {
    if (st !== "IDLE_LOADING") return;
    st = "DRIVING"; v = 0; loadedHere = false;
    state.cartBusy = true;
}
/** Le joueur descend : au quai le convoi est de nouveau prêt, ailleurs il rentre seul au quai. */
export function endDrive(): void {
    if (st !== "DRIVING") return;
    v = 0;
    if (Math.abs(hx - HEAD_LOAD) < 0.1) { hx = HEAD_LOAD; st = "IDLE_LOADING"; bus.emit("CART_READY"); }
    else st = "SHUTTLE_BACK";
}
/** Vrai si le mineur est à côté de la voie au quai (pas en train de rouler loin). */
export const atDock = (): boolean => Math.abs(hx - HEAD_LOAD) < 0.1;
const keys = new Set<string>();
window.addEventListener("keydown", (e) => keys.add(e.code));
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => keys.clear());
/** Sens de « avancer », figé tant qu'une touche reste appuyée pour ne pas s'inverser si la caméra tourne. */
let fwdSign = 0;
let loadedHere = false;     // le chargement à l'extracteur n'a lieu qu'une fois par arrêt

/** Fins : le convoi est remis à quai, à l'arrêt, porte fermée (où qu'il soit au moment de la fin). */
export function cineDock(): void { hx = HEAD_LOAD; v = 0; st = "IDLE_LOADING"; timer = 0; doorOpen = 0; doorTarget = 0; leverA = 0; setAlert(false); }
/** Fin « l'opposition » : le convoi, remis à quai, part une dernière fois avec le mineur assis dedans. */
export function cineDepart(): void { hx = HEAD_LOAD; v = 0; st = "LEVER_PULLED"; timer = 0; setAlert(true); }
bus.on("TRIGGER_DISPATCH", () => { if (st === "IDLE_LOADING") { st = "LEVER_PULLED"; timer = 0; setAlert(true); } });
bus.on("TRIGGER_FETCH", () => { if (st === "IDLE_LOADING") { st = "FETCHING"; v = 0; } });
bus.on("RESET", () => { st = "IDLE_LOADING"; hx = HEAD_LOAD; doorOpen = 0; doorTarget = 0; leverA = 0; v = 0; setAlert(false); });

const vmax = () => 5.2 * state.cartSpeed;
const dust = new Vector3();
/** Avance la tête vers « dest » avec une accélération puis un freinage doux ; renvoie la distance restante. */
function approach(dest: number, dt: number): number {
    const left = Math.abs(dest - hx);
    const target = Math.min(vmax(), Math.sqrt(2 * 6 * left) + 0.2);
    v += (target - v) * Math.min(1, dt * 6);
    const dx = Math.min(v * dt, left) * Math.sign(dest - hx);
    hx += dx;
    return left - Math.abs(dx);
}

/* Porte tenue ouverte pour quelqu'un qui entre ou sort à pied (l'inspecteur) : sans cela il passerait à travers.
   Seulement quand le convoi est à quai ; le reste du temps, c'est le convoi qui commande la porte. */
let doorHold = false;
export function holdDoor(open: boolean): void {
    if (doorHold === open) return;
    doorHold = open;
    if (st === "IDLE_LOADING") doorTarget = open ? 1 : 0;
}
/** La porte est (presque) entièrement levée. */
export const doorIsOpen = (): boolean => doorOpen > 0.95;

export function updateCart(dt: number): void {
    if (doorHold && st === "IDLE_LOADING") doorTarget = 1;
    // porte
    doorOpen += Math.sign(doorTarget - doorOpen) * Math.min(Math.abs(doorTarget - doorOpen), dt / 0.8);
    mineDoor.position.y = doorOpen * 2.35;

    const n = oreWagons();
    const lastX = carX(n);
    const before = hx;

    switch (st) {
        case "IDLE_LOADING":
            leverA += (0 - leverA) * Math.min(1, dt * 8);
            break;
        case "FETCHING":
            // le convoi recule jusqu'à ce que le dernier wagon soit sous la goulotte de l'extracteur
            if (approach(EXTR_CART_X + SP * n, dt) < 0.03) { hx = EXTR_CART_X + SP * n; v = 0; st = "LOADING_EXTRACTOR"; timer = 0; bus.emit("EXTRACTOR_LOAD"); }
            break;
        case "LOADING_EXTRACTOR":
            timer += dt;
            if (timer >= 1.3) { st = "LEVER_PULLED"; timer = 0; setAlert(true); }
            break;
        case "DRIVING": {
            // Z / flèche haut : avancer dans le sens où regarde la caméra ; S / flèche bas : reculer
            const fw = keys.has("KeyW") || keys.has("KeyZ") || keys.has("ArrowUp");
            const bw = keys.has("KeyS") || keys.has("ArrowDown");
            if (!fw && !bw) fwdSign = 0;
            else if (fwdSign === 0) {
                const cx = -Math.cos(camera.alpha);          // composante x du regard de la caméra
                fwdSign = Math.abs(cx) > 0.2 ? Math.sign(cx) : -1;
            }
            const input = (fw ? 1 : 0) - (bw ? 1 : 0);
            const target = input * fwdSign * vmax() * 0.7;
            // accélération douce, freinage un peu plus fort quand on relâche
            v += (target - v) * Math.min(1, dt * (input ? 2.2 : 3.5));
            hx += v * dt;
            // butées : au quai d'un côté, dernier wagon sous la goulotte de l'extracteur de l'autre
            const hMin = EXTR_CART_X + SP * n;
            if (hx >= HEAD_LOAD) { hx = HEAD_LOAD; if (v > 0) v = 0; }
            if (hx <= hMin) { hx = hMin; if (v < 0) v = 0; }
            // arrêté sous la goulotte : l'extracteur vide sa trémie dans les wagons
            if (hx - hMin < 0.05 && Math.abs(v) < 0.05 && !loadedHere) { loadedHere = true; bus.emit("EXTRACTOR_LOAD"); }
            if (hx - hMin > 0.6) loadedHere = false;
            break;
        }
        case "SHUTTLE_BACK":
            if (approach(HEAD_LOAD, dt) < 0.02) { hx = HEAD_LOAD; v = 0; st = "IDLE_LOADING"; bus.emit("CART_READY"); }
            break;
        case "LEVER_PULLED":
            timer += dt;
            leverA = LEVER_PULLED * Math.min(1, timer / 0.3);
            if (timer >= 0.3) { st = "DOOR_OPENING"; timer = 0; doorTarget = 1; }
            break;
        case "DOOR_OPENING":
            if (doorOpen >= 0.99) { st = "CART_DEPARTING"; v = 0; }
            break;
        case "CART_DEPARTING":
            v = Math.min(vmax(), v + 7 * dt);
            hx += v * dt;
            // la herse ne retombe qu'une fois le dernier wagon passé
            if (lastX > X_DOOR + 1.6) { doorTarget = 0; setAlert(false); }
            if (lastX >= X_DARK + 0.9) { st = "OFFSCREEN_UNLOADING"; timer = 0; bus.emit("CART_PROCESS"); }
            break;
        case "OFFSCREEN_UNLOADING":
            timer += dt;
            if (timer >= 1.5 / state.cartSpeed && doorOpen <= 0.01) { st = "DOOR_REOPENING"; timer = 0; doorTarget = 1; setAlert(true); }
            break;
        case "DOOR_REOPENING":
            if (doorOpen >= 0.99) { hx = X_DARK + 0.9 + SP * n; v = vmax(); st = "CART_RETURNING"; }
            break;
        case "CART_RETURNING":
            // au retour, la tête (wagon passager) est la dernière voiture à repasser la porte
            if (hx < X_DOOR - 1.7) { doorTarget = 0; setAlert(false); }
            if (approach(HEAD_LOAD, dt) < 0.02) {
                hx = HEAD_LOAD; v = 0; st = "REARMING"; timer = 0;
                dust.set(cartX(), 0.5, trackZ(cartX()) - 0.6);
                miningBurst(dust);
            }
            break;
        case "REARMING":
            timer += dt;
            leverA = LEVER_PULLED * (1 - Math.min(1, timer / 0.45));
            if (timer >= 0.45) { st = "IDLE_LOADING"; leverA = 0; bus.emit("CART_READY"); }
            break;
    }

    // placement de chaque voiture sur le tracé ; on cache celles passées derrière le rideau noir de la sortie
    const moved = hx - before;
    cars.forEach((c, i) => {
        const used = i <= n;
        const x = carX(i);
        c.root.setEnabled(used && x < X_DARK + 0.9);
        if (!used) return;
        c.root.position.set(x, 0, trackZ(x));
        c.root.rotation.y = -Math.atan(trackSlope(x));
        for (const w of c.wheels) w.rotation.z -= moved / 0.2;
        // wagon déraillé (gameplay/Accidents.ts) : le dernier wagon a sauté hors des rails, penché sur le côté
        c.root.rotation.z = 0;
        if (i === n && i > 0 && state.wagonDerailed > 0 && st === "IDLE_LOADING") {
            c.root.rotation.z = 0.2;
            c.root.position.z += 0.35;
            c.root.position.y += 0.1;
        }
    });

    // chargement : les wagons se remplissent dans l'ordre, un bloc de plus par image jusqu'au bon nombre
    for (let i = 1; i <= MAX_ORE_WAGONS; i++) {
        const c = cars[i];
        const per = orePerWagon();
        const fill = i <= n ? Math.max(0, Math.min(per, state.currentOre - (i - 1) * per)) / per : 0;
        // seules les couches permises par les rehausses achetées se remplissent
        const want = Math.round(fill * layerEnd[1 + state.lv.planks]);
        c.planks.forEach((p, L) => p.setEnabled(L < state.lv.planks));
        if (c.shown < want) { c.chunks[c.shown].setEnabled(true); c.shown++; }
        else if (c.shown > want) { c.shown--; c.chunks[c.shown].setEnabled(false); }
        // couleur de chaque bloc visible : uranium, minerai pauvre ou fer, selon la part de chacun dans le convoi
        const m = state.convoyMix, tot = m.poor + m.iron + m.uran;
        const uS = tot > 0.01 ? m.uran / tot : 0, pS = tot > 0.01 ? m.poor / tot : 0;
        for (let j = 0; j < c.shown; j++) {
            const h = chunkDraw(i, j);
            c.chunks[j].material = h < uS ? wagonUranium : h < uS + pS ? wagonPoor : wagonIron;
        }
    }

    leverPivot.rotation.z = leverA;
    // témoin du levier : vert quand armé et prêt, rouge sinon
    const ready = st === "IDLE_LOADING" && state.currentOre >= 1 && !state.riding;
    const col = st !== "IDLE_LOADING" ? new Color3(1, 0.15, 0.08) : ready ? new Color3(0.1, 1, 0.3) : new Color3(1, 0.65, 0.1);
    ledMat.emissiveColor = col;
}
