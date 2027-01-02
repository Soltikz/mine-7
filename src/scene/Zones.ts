import { Color3, DynamicTexture, Mesh, MeshBuilder, ParticleSystem, TransformNode, Vector3, Color4 } from "@babylonjs/core";
import { glow, highlight, scene } from "./MineScene.ts";
import { MINE } from "./Layout.ts";
import { ceilingHeight, floorHeight, rockLump, TUN } from "./Cave.ts";
import { caveRockDark } from "./Textures.ts";
import { standLamp } from "./Props.ts";
import { box, mat, redMat, woodDarkMat } from "./EnvironmentBuilder.ts";
import { bus } from "../core/EventBus.ts";
import { state, toast, useDynamite } from "../core/GameState.ts";

/* La mine est découpée en zones. Au départ seule la galerie principale est ouverte ; les autres sont
   fermées par des cloisons de roche percées de passages bouchés par des éboulis. Le Parti envoie de la
   dynamite à mesure que la production avance : on fait sauter un éboulis pour ouvrir la zone suivante. */
export interface Rect { x0: number; x1: number; z0: number; z1: number }
interface Plug { x: number; z: number; axis: "x" | "z"; stand: [number, number]; back: [number, number] }
export interface ZoneDef { id: number; name: string; rect: Rect; nodes: Rect; nodeCount: number; plug?: Plug; needs?: number; lamps: [number, number][] }

const SZ = -4.6; // ligne de cloison entre la galerie principale et les galeries sud
const WX = -33;  // ligne de cloison entre la galerie principale et le fond ouest

export const ZONES: ZoneDef[] = [
    { id: 0, name: "Galerie principale", rect: { x0: WX, x1: MINE.x1, z0: SZ, z1: MINE.z1 }, nodes: { x0: -31, x1: -7, z0: -2.4, z1: 8.2 }, nodeCount: 9, lamps: [] },
    { id: 1, name: "Galerie sud-est", rect: { x0: -17, x1: MINE.x1, z0: MINE.z0, z1: SZ }, nodes: { x0: -15, x1: 0.5, z0: -14.2, z1: -6.8 }, nodeCount: 8, lamps: [[-12, -9.5], [-3, -10.5]],
        plug: { x: -8, z: SZ, axis: "x", stand: [-8, -2.7], back: [-8, -0.2] } },
    { id: 2, name: "Galerie sud-ouest", rect: { x0: WX, x1: -17, z0: MINE.z0, z1: SZ }, nodes: { x0: -31, x1: -19, z0: -14.2, z1: -6.8 }, nodeCount: 7, lamps: [[-26, -9], [-21, -13.5]],
        plug: { x: -25, z: SZ, axis: "x", stand: [-25, -2.7], back: [-25, -0.2] } },
    { id: 3, name: "Fond ouest", rect: { x0: MINE.x0, x1: WX, z0: SZ, z1: MINE.z1 }, nodes: { x0: -43.8, x1: -35.2, z0: -2.4, z1: 7.8 }, nodeCount: 8, lamps: [[-40, 5.5], [-38, -1.2]],
        plug: { x: WX, z: 2.5, axis: "z", stand: [-31.1, 2.5], back: [-31.1, 5.2] } },
    { id: 4, name: "L'abîme du fond", rect: { x0: MINE.x0, x1: WX, z0: MINE.z0, z1: SZ }, nodes: { x0: -43.8, x1: -35.2, z0: -14.2, z1: -6.8 }, nodeCount: 8, lamps: [[-40, -10]], needs: 2,
        plug: { x: WX, z: -10, axis: "z", stand: [-31.1, -10], back: [-29.2, -10] } },
];

export const zoneOpen = (id: number): boolean => id === 0 || state.zones.includes(id);
export const canBlast = (id: number): boolean => !zoneOpen(id) && zoneOpen(ZONES[id].needs ?? 0);
export const plugSpot = (id: number): { stand: [number, number]; look: [number, number] } => {
    const p = ZONES[id].plug!;
    return { stand: p.stand, look: [p.x, p.z] };
};
export const retreatSpot = (id: number): [number, number] => ZONES[id].plug!.back;

/* ---------- zones accessibles au mineur ---------- */
/** Marge le long d'une cloison (ses blocs débordent d'environ 1,3 m) ou d'une paroi naturelle. */
const shrink = (r: Rect, part = 1.55, wall = 0.8): Rect => ({
    x0: r.x0 + (r.x0 <= MINE.x0 + 0.01 ? wall : part), x1: r.x1 - (r.x1 >= MINE.x1 - 0.01 ? 0.2 : part),
    z0: r.z0 + (r.z0 <= MINE.z0 + 0.01 ? wall : part), z1: r.z1 - (r.z1 >= MINE.z1 - 0.01 ? wall : part),
});
function connector(p: Plug, across: number, along: number): Rect {
    return p.axis === "x"
        ? { x0: p.x - along, x1: p.x + along, z0: p.z - across, z1: p.z + across }
        : { x0: p.x - across, x1: p.x + across, z0: p.z - along, z1: p.z + along };
}
function walkRects(loose: boolean): Rect[] {
    const out: Rect[] = [];
    // la tranchée qui mène au tunnel secret (creusée dans la paroi du fond, Cave.ts)
    const w = loose ? 0.9 : 0.5;
    out.push({ x0: TUN.x - w, x1: TUN.x + w, z0: 6, z1: TUN.z - (loose ? 0.2 : 0.6) });
    for (const z of ZONES) {
        if (!zoneOpen(z.id)) continue;
        out.push(shrink(z.rect, loose ? 1.0 : 1.55, loose ? 0.3 : 0.8));
        if (z.plug && z.id !== 0) out.push(loose ? connector(z.plug, 2.1, 2.4) : connector(z.plug, 1.8, 2.0));
    }
    return out;
}
/** Ramène un point dans la partie ouverte de la mine (point le plus proche). */
export function clampWalk(x: number, z: number): [number, number] {
    let best: [number, number] = [x, z], bd = Infinity;
    for (const r of walkRects(false)) {
        const cx = Math.max(r.x0, Math.min(r.x1, x)), cz = Math.max(r.z0, Math.min(r.z1, z));
        const d = (cx - x) ** 2 + (cz - z) ** 2;
        if (d < bd) { bd = d; best = [cx, cz]; }
        if (d === 0) break;
    }
    return best;
}
/** Vrai si le point est dans une partie ouverte (sert à garder la caméra dans la galerie). */
export function openInside(x: number, z: number): boolean {
    return walkRects(true).some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
}

/* ---------- cloisons de roche ---------- */
let sd = 900;
const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
const wallRoot = new TransformNode("partitions", scene);

/** Mur de blocs empilés du sol au plafond, fusionné en un seul maillage. */
function lumpWall(parent: TransformNode, axis: "x" | "z", line: number, a: number, b: number, fat = 1): void {
    const lumps: Mesh[] = [];
    for (let t = a; t <= b + 0.01; t += 1.2) {
        const px = axis === "x" ? t : line, pz = axis === "x" ? line : t;
        const fl = floorHeight(px, pz), ch = ceilingHeight(px, pz);
        for (let y = fl - 0.3; y < ch + 1; y += 1.3) {
            const l = rockLump(0.95 + rnd() * 0.4, 2, Math.floor(rnd() * 999), 0.9);
            l.position.set(px + (rnd() - 0.5) * 0.4, y, pz + (rnd() - 0.5) * 0.4);
            l.rotation.y = rnd() * 6;
            l.scaling.set(1.15 * (axis === "z" ? fat : 1), 1, 1.15 * (axis === "x" ? fat : 1));
            lumps.push(l);
        }
    }
    const len = b - a, mid = (a + b) / 2;
    const back = box("partBack", axis === "x" ? len : 1.0 * fat, 11, axis === "x" ? 1.0 * fat : len, caveRockDark, axis === "x" ? mid : line, 4, axis === "x" ? line : mid, parent);
    back.isPickable = false;
    const merged = Mesh.MergeMeshes(lumps, true, true);
    if (merged) { merged.parent = parent; merged.isPickable = false; }
}
function segs(axis: "x" | "z", line: number, a: number, b: number, holes: [number, number][]): void {
    let cur = a;
    for (const [h0, h1] of holes) { if (h0 > cur) lumpWall(wallRoot, axis, line, cur, h0); cur = h1; }
    if (b > cur) lumpWall(wallRoot, axis, line, cur, b);
}
segs("x", SZ, WX - 0.7, MINE.x1 + 0.4, [[-28.6, -21.4], [-11.6, -4.4]]);
segs("x", SZ, MINE.x0 - 0.5, WX + 0.7, []);
segs("z", -17, MINE.z0 - 0.5, SZ + 0.7, []);
segs("z", WX, MINE.z0 - 0.5, SZ + 0.7, [[-13.6, -6.4]]);
segs("z", WX, SZ - 0.7, MINE.z1 + 0.5, [[-1.1, 6.1]]);

/* ---------- éboulis à dynamiter ---------- */
const markMat = mat("plugBoard", "#2a211a", { spec: 0 });
/* Panneau de dynamitage : chaque éboulis a le sien, et il dit au joueur, en gros et en français, ce qu'il peut faire :
   - « prêt »      (vert) : vous avez de la dynamite → « Faites sauter ici », avec le dessin d'une caisse et « Cliquez ici » ;
   - « sans »   (orange) : pas de dynamite → « Il faut de la dynamite », et comment en obtenir ;
   - « bloqué »  (gris) : la galerie d'avant n'est pas encore ouverte → « Ouvrez d'abord la galerie voisine ».
   Le panneau ignore la lumière de la mine (disableLighting) : avant, la lampe le rendait tout blanc et illisible. */
type SignState = "ready" | "need" | "locked";
/** Dessine le panneau dans l'état demandé (n = nombre de caisses de dynamite en stock). */
function drawSign(t: DynamicTexture, st: SignState, n: number): void {
    const c = t.getContext() as CanvasRenderingContext2D;
    const col = st === "ready" ? "#2f8a3a" : st === "need" ? "#d07a18" : "#6a6660";
    c.fillStyle = "#e6d9b4"; c.fillRect(0, 0, 256, 330);                    // tôle peinte en crème
    // bandeau de rayures (jaune et noir) en haut, couleur de l'état en bas
    c.fillStyle = "#e0b020"; c.fillRect(0, 0, 256, 26);
    c.fillStyle = "#1a1714";
    for (let x = -40; x < 256; x += 34) { c.beginPath(); c.moveTo(x, 26); c.lineTo(x + 16, 26); c.lineTo(x + 36, 0); c.lineTo(x + 20, 0); c.fill(); }
    c.fillStyle = col; c.fillRect(0, 270, 256, 60);
    c.strokeStyle = col; c.lineWidth = 8; c.strokeRect(4, 4, 248, 322);
    c.textAlign = "center";
    c.fillStyle = "#b3261e"; c.font = "bold 26px Impact, 'Arial Black', sans-serif"; c.fillText("ÉBOULIS · ВЗРЫВ", 128, 56);
    // dessin : trois bâtons de dynamite rouges attachés, avec la mèche (barré quand on ne peut pas)
    c.save(); c.translate(128, 128);
    c.fillStyle = "#b3261e";
    for (const x of [-34, 0, 34]) { c.fillRect(x - 15, -40, 30, 80); c.fillStyle = "#8a1a14"; c.fillRect(x - 15, -40, 6, 80); c.fillStyle = "#b3261e"; }
    c.fillStyle = "#1a1714"; c.fillRect(-52, -8, 104, 12);                  // ruban noir
    c.strokeStyle = "#1a1714"; c.lineWidth = 4; c.beginPath(); c.moveTo(0, -40); c.quadraticCurveTo(20, -62, 44, -56); c.stroke();
    c.fillStyle = "#ffb020"; c.beginPath(); c.arc(46, -56, 7, 0, Math.PI * 2); c.fill();   // étincelle
    if (st !== "ready") { c.strokeStyle = col; c.lineWidth = 12; c.beginPath(); c.moveTo(-60, -60); c.lineTo(60, 60); c.stroke(); }
    c.restore();
    // le message, en deux lignes, puis l'action dans le bandeau du bas
    const L = st === "ready" ? ["FAITES SAUTER", "L'ÉBOULIS ICI"] : st === "need" ? ["IL FAUT DE", "LA DYNAMITE"] : ["PASSAGE", "INACCESSIBLE"];
    c.fillStyle = "#1a1714"; c.font = "bold 30px Impact, 'Arial Black', sans-serif";
    c.fillText(L[0], 128, 214); c.fillText(L[1], 128, 248);
    c.fillStyle = "#ffffff"; c.font = "bold 19px Arial, sans-serif";
    const B = st === "ready" ? ["▶ CLIQUEZ ICI", `(${n} caisse${n > 1 ? "s" : ""} en stock)`]
        : st === "need" ? ["Livrez du minerai :", "le Parti en enverra"] : ["Ouvrez d'abord", "la galerie voisine"];
    c.fillText(B[0], 128, 294); c.font = "bold 16px Arial, sans-serif"; c.fillText(B[1], 128, 316);
    t.update();
}
/** Caisse de dynamite qui flotte et tourne au-dessus du panneau quand on peut faire sauter l'éboulis. */
const stickMat = mat("dynStick", "#c0281c", { emissive: new Color3(0.25, 0.03, 0.02) });
const tapeMat = mat("dynTape", "#1a1714", {});
function dynamiteIcon(parent: TransformNode): TransformNode {
    const n = new TransformNode("dynIcon", scene);
    n.parent = parent;
    for (const x of [-0.09, 0, 0.09]) {
        const c = MeshBuilder.CreateCylinder("dynStick", { diameter: 0.085, height: 0.42, tessellation: 10 }, scene);
        c.material = stickMat; c.parent = n; c.position.x = x; c.isPickable = false;
    }
    const tape = box("dynTape", 0.29, 0.05, 0.1, tapeMat, 0, 0, 0, n); tape.isPickable = false;
    const fuse = MeshBuilder.CreateCylinder("dynFuse", { diameter: 0.012, height: 0.18, tessellation: 5 }, scene);
    fuse.material = tapeMat; fuse.parent = n; fuse.position.set(0.03, 0.29, 0); fuse.rotation.z = -0.5; fuse.isPickable = false;
    n.scaling.setAll(0.65);                              // (petite : elle ne doit pas cacher la vue)
    n.getChildMeshes().forEach(m => glow.addExcludedMesh(m as Mesh));
    return n;
}
/* Colonne de lumière au-dessus de l'éboulis qu'on peut faire sauter : on la voit de loin dans la mine. */
const beamMat = mat("blastBeam", "#ff5030", { emissive: new Color3(1, 0.3, 0.15) });
beamMat.alpha = 0.34; beamMat.disableLighting = true;
beamMat.backFaceCulling = true;      // vue de l'intérieur (caméra dedans), la colonne devient invisible au lieu de tout teinter
// le cœur de la colonne : plus fin et plus vif, pour qu'on la repère du bout de la galerie
const coreMat = mat("blastCore", "#ffb060", { emissive: new Color3(1, 0.55, 0.2) });
coreMat.alpha = 0.6; coreMat.disableLighting = true; coreMat.backFaceCulling = true;
interface PlugObj { root: TransformNode; marks: Mesh[]; lit: boolean; fuse: number; charge: TransformNode | null; spark: Vector3; beam: Mesh;
    tex: DynamicTexture; shown: string; icon: TransformNode; iconY: number }
const plugs = new Map<number, PlugObj>();

function buildPlug(z: ZoneDef): void {
    const p = z.plug!;
    const root = new TransformNode("plug." + z.id, scene);
    const fl = floorHeight(p.x, p.z);
    const span = 5;
    const a = (p.axis === "x" ? p.x : p.z) - span / 2, b = a + span;
    lumpWall(root, p.axis, p.axis === "x" ? p.z : p.x, a, b, 1.5);
    // planche de repérage avec le panneau de dynamitage, côté galerie ouverte
    const toward = p.axis === "x" ? [0, Math.sign(p.stand[1] - p.z)] : [Math.sign(p.stand[0] - p.x), 0];
    // 2,8 m devant l'éboulis (ses blocs avancent jusqu'à 2,3-2,7 m) et 1,7 m sur le côté : bien visible en arrivant.
    // La planche est appuyée contre les blocs de l'éboulis et tenue par deux piquets plantés dans le sol :
    // avant, son bas restait à 50 cm du sol sans rien pour la tenir, elle avait l'air de flotter.
    const side = p.axis === "x" ? [1, 0] : [0, 1];
    const bx = p.x + toward[0] * 2.8 + side[0] * 1.7, bz = p.z + toward[1] * 2.8 + side[1] * 1.7;
    const board = new TransformNode("plugMark", scene);
    board.parent = root;
    board.position.set(bx, floorHeight(bx, bz) + 1.15, bz);            // assez bas pour passer sous les stalactites
    board.rotation.y = p.axis === "x" ? 0 : Math.PI / 2;
    const bd = box("board", 1.0, 1.3, 0.07, markMat, 0, 0, 0, board); bd.isPickable = false;
    const front = toward[0] + toward[1];                 // +1 ou -1 : de quel côté de la planche est la galerie
    board.rotation.x = -front * 0.2;                     // le haut penche vers l'éboulis : la planche s'y appuie
    // deux piquets de bois, du bas de la planche jusque dans le sol
    for (const sx of [-0.38, 0.38]) {
        const stake = box("boardStake", 0.08, 0.75, 0.08, woodDarkMat, sx, -0.95, -0.06 * front, board);
        stake.isPickable = false;
    }
    // le panneau peint, sur la face de la planche tournée vers la galerie
    const sign = MeshBuilder.CreatePlane("blastSign", { width: 0.94, height: 1.21 }, scene);
    const tex = new DynamicTexture("blastSign" + z.id, { width: 256, height: 330 }, scene, true);
    const sm = mat("plugSign" + z.id, "#000000", { spec: 0 });
    sm.emissiveTexture = tex; sm.emissiveColor = new Color3(0.32, 0.32, 0.32); sm.disableLighting = true;   // (exposition forte de la scène : plus haut, tout devient blanc)
    sign.material = sm;
    sign.parent = board; sign.isPickable = false;
    glow.addExcludedMesh(sign);                          // (sans halo : le texte reste lisible)
    sign.position.z = 0.045 * front;
    sign.rotation.y = front > 0 ? Math.PI : 0;           // un plan se voit de face côté -z : on le retourne si besoin
    const marks: Mesh[] = [sign];
    // caisse de dynamite flottante, un peu au-dessus de la planche
    const icon = dynamiteIcon(root);
    icon.position.set(bx, floorHeight(bx, bz) + 2.1, bz);
    icon.setEnabled(false);
    const beam = MeshBuilder.CreateCylinder("blastBeam", { diameterTop: 1.4, diameterBottom: 0.8, height: 6, tessellation: 16 }, scene);
    beam.material = beamMat; beam.parent = root; beam.isPickable = false;
    beam.position.set(p.x + toward[0] * 2.5, fl + 3, p.z + toward[1] * 2.5);   // juste devant les blocs (avant, ils la cachaient à moitié)
    const core = MeshBuilder.CreateCylinder("blastCore", { diameterTop: 0.34, diameterBottom: 0.2, height: 6, tessellation: 10 }, scene);
    core.material = coreMat; core.parent = beam; core.isPickable = false;
    beam.setEnabled(false);
    // pierres posées contre l'éboulis pour le rendre lisible
    const hit = MeshBuilder.CreateBox("plugHit", { width: p.axis === "x" ? span : 2.8, height: 4.2, depth: p.axis === "x" ? 2.8 : span }, scene);
    hit.position.set(p.x, fl + 2, p.z);
    hit.parent = root;
    hit.visibility = 0.001;
    hit.metadata = { act: "plug", id: z.id };
    plugs.set(z.id, { root, marks, lit: false, fuse: -1, charge: null, spark: new Vector3(p.x + toward[0] * 1.6, fl + 0.7, p.z + toward[1] * 1.6), beam,
        tex, shown: "", icon, iconY: floorHeight(bx, bz) + 2.1 });
}
for (const z of ZONES) {
    if (z.plug && !zoneOpen(z.id)) buildPlug(z);
    for (const [x, zz] of z.lamps) standLamp(x, zz);
}

/* ---------- explosion ---------- */
const dotTex = (() => {
    const t = new DynamicTexture("boomDot", { width: 64, height: 64 }, scene, false);
    const c = t.getContext() as CanvasRenderingContext2D;
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.5, "rgba(255,255,255,0.45)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    t.update();
    return t;
})();
function burst(name: string, cap: number, blend: number, c1: Color4, c2: Color4, size: [number, number], life: [number, number], power: [number, number], grav: number): ParticleSystem {
    const ps = new ParticleSystem(name, cap, scene);
    ps.particleTexture = dotTex;
    ps.emitter = new Vector3(0, 0, 0);
    ps.minEmitBox = new Vector3(-1.2, -0.3, -1.2); ps.maxEmitBox = new Vector3(1.2, 1.8, 1.2);
    ps.color1 = c1; ps.color2 = c2; ps.colorDead = new Color4(0, 0, 0, 0);
    ps.minSize = size[0]; ps.maxSize = size[1]; ps.minLifeTime = life[0]; ps.maxLifeTime = life[1];
    ps.minEmitPower = power[0]; ps.maxEmitPower = power[1];
    ps.direction1 = new Vector3(-1, 0.4, -1); ps.direction2 = new Vector3(1, 1.4, 1);
    ps.gravity = new Vector3(0, grav, 0);
    ps.blendMode = blend; ps.emitRate = 0;
    ps.start();
    return ps;
}
const boomFire = burst("boomFire", 200, ParticleSystem.BLENDMODE_ADD, new Color4(1, 0.7, 0.25, 1), new Color4(1, 0.35, 0.08, 0.8), [0.6, 1.5], [0.2, 0.5], [3, 8], 0);
const boomDust = burst("boomDust", 300, ParticleSystem.BLENDMODE_STANDARD, new Color4(0.45, 0.4, 0.35, 0.55), new Color4(0.3, 0.27, 0.24, 0.4), [0.8, 2.2], [1.4, 3], [1.5, 4.5], 0.15);
const boomDebris = burst("boomDebris", 160, ParticleSystem.BLENDMODE_STANDARD, new Color4(0.22, 0.19, 0.17, 1), new Color4(0.12, 0.1, 0.09, 1), [0.08, 0.24], [0.9, 1.7], [5, 11], -9.8);
const sparkPs = burst("fuseSparks", 60, ParticleSystem.BLENDMODE_ADD, new Color4(1, 0.85, 0.4, 1), new Color4(1, 0.5, 0.1, 0.8), [0.03, 0.08], [0.15, 0.4], [0.6, 2], -2);
sparkPs.minEmitBox = new Vector3(0, 0, 0); sparkPs.maxEmitBox = new Vector3(0, 0, 0);

/** Pose la charge sur l'éboulis ; la mèche brûle puis la zone s'ouvre. */
export function placeCharge(id: number): boolean {
    const z = ZONES[id];
    if (!z.plug || zoneOpen(id)) return false;
    if (!canBlast(id)) { toast("Ce passage n'est pas accessible : ouvrez d'abord la galerie voisine."); return false; }
    const po = plugs.get(id);
    if (!po || po.fuse >= 0) return false;
    if (!useDynamite()) { toast("Pas de dynamite : le Parti en enverra à mesure que vous livrerez du minerai."); return false; }
    const g = new TransformNode("charge", scene);
    g.parent = po.root;
    g.position.copyFrom(po.spark);
    for (let i = 0; i < 3; i++) {
        const s = MeshBuilder.CreateCylinder("stick", { diameter: 0.11, height: 0.5, tessellation: 8 }, scene);
        s.material = redMat; s.parent = g; s.position.set((i - 1) * 0.12, 0.2, 0); s.isPickable = false;
    }
    const fuse = MeshBuilder.CreateCylinder("fuse", { diameter: 0.015, height: 0.5, tessellation: 4 }, scene);
    fuse.material = woodDarkMat; fuse.parent = g; fuse.position.set(0, 0.55, 0); fuse.isPickable = false;
    po.charge = g;
    po.fuse = 3;
    toast("Mèche allumée : reculez !");
    return true;
}

function explode(id: number): void {
    const z = ZONES[id], po = plugs.get(id)!, p = z.plug!;
    const at = new Vector3(p.x, floorHeight(p.x, p.z) + 0.6, p.z);
    for (const ps of [boomFire, boomDust, boomDebris]) ps.emitter = at.clone();
    boomFire.manualEmitCount = 150; boomDust.manualEmitCount = 240; boomDebris.manualEmitCount = 120;
    for (const m of po.marks) highlight.removeMesh(m as never);
    po.root.dispose();
    plugs.delete(id);
    // gravats restés dans le passage
    const debris = new TransformNode("debris." + id, scene);
    for (let i = 0; i < 9; i++) {
        const l = rockLump(0.25 + rnd() * 0.35, 2, i + id * 20, 0.7);
        const side = (rnd() - 0.5) * 4, off = (rnd() - 0.5) * 1.6;
        const x = p.axis === "x" ? p.x + side : p.x + off, zz = p.axis === "x" ? p.z + off : p.z + side;
        l.parent = debris; l.position.set(x, floorHeight(x, zz) + 0.1, zz); l.rotation.y = rnd() * 6; l.isPickable = false;
    }
    state.zones.push(id);
    bus.emit("BLAST", id);
    bus.emit("ZONE_OPENED", id);
    // grand message : ce qu'il y a de nouveau derrière l'éboulis (voir ZONE_RICH dans Nodes.ts)
    const rich = [1, 1.5, 1.5, 2, 2.5][id];
    bus.emit("NOTICE", { t: `Nouvelle galerie : ${z.name}`, s: id >= 3
        ? `Au fond, de l'uranium ! Les gisements verts rapportent ${String(rich).replace(".", ",")} fois plus par coup de pioche.`
        : `Plus profond, plus riche : ${String(rich).replace(".", ",")} fois plus de minerai par coup. Nouveaux achats au registre.`, big: true });
}

/** Cinématique : allume (ou éteint) les panneaux des éboulis, comme quand le joueur a de la dynamite. */
export function previewPlugs(on: boolean): void {
    for (const po of plugs.values()) { po.beam.setEnabled(on); po.icon.setEnabled(on); }
}
export function updateZones(dt: number, t: number): void {
    for (const [id, po] of plugs) {
        const ready = state.dynamite > 0 && canBlast(id) && po.fuse < 0;
        // (pas de halo sur le panneau : il le rendait illisible ; c'est la colonne de lumière qui attire l'œil)
        po.lit = ready;
        // le panneau dit ce qu'on peut faire (redessiné seulement quand ça change) ;
        // la colonne de lumière et la caisse flottante apparaissent quand on peut faire sauter cet éboulis
        const st: SignState = !canBlast(id) ? "locked" : state.dynamite > 0 ? "ready" : "need";
        const key = st + state.dynamite;
        if (key !== po.shown) { po.shown = key; drawSign(po.tex, st, state.dynamite); }
        po.beam.setEnabled(ready);
        po.icon.setEnabled(ready);
        if (ready) { po.icon.rotation.y = t * 1.5; po.icon.position.y = po.iconY + 0.08 * Math.sin(t * 2.5); }
        if (ready) { beamMat.alpha = 0.32 + 0.1 * Math.sin(t * 3); coreMat.alpha = 0.55 + 0.2 * Math.sin(t * 3); }
        if (po.fuse >= 0) {
            po.fuse -= dt;
            sparkPs.emitter = po.spark.add(new Vector3(0, 0.75, 0));
            sparkPs.manualEmitCount = 3;
            if (po.fuse <= 0) { explode(id); break; } // la table a changé : on reprend à la prochaine image
        }
    }
}

/* Où se trouve chaque éboulis, en mots, pour le message qui guide le joueur quand il reçoit de la dynamite. */
const PLACE = ["", "contre le mur sud, près du quai", "contre le mur sud, vers le fond de la galerie",
    "tout au fond, derrière l'extracteur", "au fond de la galerie sud-ouest"];
bus.on("DYNAMITE_SENT", () => setTimeout(() => {
    const ready = ZONES.filter(z => canBlast(z.id));
    const closed = ZONES.filter(z => !zoneOpen(z.id));
    if (ready.length) bus.emit("NOTICE", { t: "Où poser la dynamite ?", s: ready.map(z => `« ${z.name} » : ${PLACE[z.id]}`).join(" ; ") + ". Cherchez le panneau vert « Faites sauter l'éboulis ici » (colonne de lumière rouge, caisse qui flotte) et cliquez dessus. Touche M : carte de la mine.", kind: "info", big: true });
    else if (!closed.length) bus.emit("NOTICE", { t: "Toutes les galeries sont ouvertes", s: "Gardez la dynamite : il n'y a plus d'éboulis à faire sauter.", kind: "info" });
}, 5000));

/* nouvelle partie : les zones ouvertes n'existent plus, on recharge la scène */
let openedOnce = state.zones.length > 0;
bus.on("ZONE_OPENED", () => { openedOnce = true; });
bus.on("RESET", () => { if (openedOnce) location.reload(); });

/* ---------- cinématique : effondrement de démonstration ----------
   Au plan 6 de l'intro, on montre ce que fait la dynamite, sans ouvrir la zone pour de vrai :
   cineCharge pose une charge dont la mèche crépite ; cineCollapse fait exploser l'éboulis (le tas disparaît,
   des blocs dégringolent dans la galerie, d'autres tombent du plafond) ; cineReset remet tout en place. */
interface FallingRock { m: Mesh; v: Vector3; spin: Vector3; r: number }
let cine: { id: number; rocks: FallingRock[]; charge: TransformNode | null; obs: ReturnType<typeof scene.onBeforeRenderObservable.add> } | null = null;

/** Direction (au sol) qui va de l'éboulis vers la galerie déjà ouverte. */
function towardGallery(p: Plug): [number, number] {
    return p.axis === "x" ? [0, Math.sign(p.stand[1] - p.z)] : [Math.sign(p.stand[0] - p.x), 0];
}
/** Une image de l'effondrement : la mèche crépite, puis les blocs tombent, rebondissent et s'arrêtent. */
function cineStep(): void {
    if (!cine) return;
    const dt = Math.min(0.05, scene.getEngine().getDeltaTime() / 1000);
    const po = plugs.get(cine.id);
    if (cine.charge && po) { sparkPs.emitter = po.spark.add(new Vector3(0, 0.75, 0)); sparkPs.manualEmitCount = 3; }
    for (const k of cine.rocks) {
        k.v.y -= 9.8 * dt;                                   // pesanteur
        k.m.position.addInPlace(k.v.scale(dt));
        k.m.rotation.addInPlace(k.spin.scale(dt));
        const fl = floorHeight(k.m.position.x, k.m.position.z) + k.r * 0.6;
        if (k.m.position.y < fl) {                           // rebond amorti sur le sol
            k.m.position.y = fl;
            k.v.y *= -0.3; k.v.x *= 0.55; k.v.z *= 0.55; k.spin.scaleInPlace(0.5);
        }
    }
}
/** Pose la charge de dynamite (mèche allumée) sur l'éboulis id. */
export function cineCharge(id: number): void {
    cineReset();
    const po = plugs.get(id);
    if (!po) return;
    const g = new TransformNode("cineCharge", scene);
    g.position.copyFrom(po.spark);
    for (let i = 0; i < 3; i++) {
        const s = MeshBuilder.CreateCylinder("stick", { diameter: 0.11, height: 0.5, tessellation: 8 }, scene);
        s.material = redMat; s.parent = g; s.position.set((i - 1) * 0.12, 0.2, 0); s.isPickable = false;
    }
    cine = { id, rocks: [], charge: g, obs: scene.onBeforeRenderObservable.add(cineStep) };
}
/** L'explosion : feu, poussière, éclats, et le tas de roches s'effondre dans la galerie. */
export function cineCollapse(): void {
    if (!cine) return;
    const z = ZONES[cine.id], po = plugs.get(cine.id), p = z.plug!;
    if (!po) return;
    cine.charge?.dispose(); cine.charge = null;
    const fl = floorHeight(p.x, p.z);
    const at = new Vector3(p.x, fl + 0.6, p.z);
    for (const ps of [boomFire, boomDust, boomDebris]) ps.emitter = at.clone();
    boomFire.manualEmitCount = 150; boomDust.manualEmitCount = 260; boomDebris.manualEmitCount = 120;
    po.root.setEnabled(false);                               // le mur de roches disparaît…
    const [tx, tz] = towardGallery(p);
    // … et ses blocs dégringolent vers la galerie (14 blocs) ou tombent du plafond (8 blocs)
    for (let i = 0; i < 22; i++) {
        const fromRoof = i >= 14;
        const r = fromRoof ? 0.25 + rnd() * 0.3 : 0.35 + rnd() * 0.45;
        const m = rockLump(r, 2, 500 + i, 0.85);
        m.isPickable = false;
        const side = (rnd() - 0.5) * 4.2;                   // position le long de l'éboulis
        const sx = p.axis === "x" ? side : 0, sz = p.axis === "x" ? 0 : side;
        const out = fromRoof ? 0.6 + rnd() * 2.2 : rnd() * 0.6;
        m.position.set(p.x + sx + tx * out, fromRoof ? fl + 3.4 + rnd() * 0.8 : fl + 0.4 + rnd() * 2.8, p.z + sz + tz * out);
        const push = fromRoof ? 0.3 : 2 + rnd() * 4.5;      // vitesse vers la galerie
        const v = new Vector3(tx * push + (rnd() - 0.5) * 1.5, fromRoof ? -1 : 1 + rnd() * 3, tz * push + (rnd() - 0.5) * 1.5);
        cine.rocks.push({ m, v, r, spin: new Vector3((rnd() - 0.5) * 8, (rnd() - 0.5) * 8, (rnd() - 0.5) * 8) });
    }
}
/** Fin du plan (ou cinématique passée) : on enlève les blocs et on remet l'éboulis tel qu'il était. */
export function cineReset(): void {
    if (!cine) return;
    scene.onBeforeRenderObservable.remove(cine.obs);
    for (const k of cine.rocks) k.m.dispose();
    cine.charge?.dispose();
    plugs.get(cine.id)?.root.setEnabled(true);
    cine = null;
}
