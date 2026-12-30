import { AnimationGroup, Color3, LoadAssetContainerAsync, Mesh, MeshBuilder, PBRMaterial, Quaternion, StandardMaterial, TransformNode, Vector3 } from "@babylonjs/core";
import "@babylonjs/loaders/glTF";   // enregistre le chargeur .glb auprès de Babylon
import { camera, scene } from "./MineScene.ts";
import { box, EXTR_X, ironMat, mat, oreMat, RAIL_Z, woodMat, trackZ } from "./EnvironmentBuilder.ts";
import { cartX, seatPose, seatX } from "./CartController.ts";
import { nodeDepleted, nodes } from "./Nodes.ts";
import { pilePos } from "./Debris.ts";
import { zcartPos, zcarts } from "./ZoneCarts.ts";
import { HOPPER_RECT } from "./OreLines.ts";
import { floorHeight } from "./Cave.ts";
import { clampWalk, plugSpot } from "./Zones.ts";
import { state } from "../core/GameState.ts";
import { blob } from "./Props.ts";
import { pushOut } from "./Colliders.ts";
import { bus } from "../core/EventBus.ts";
/* Modèle du mineur : « Worker » de Quaternius (licence CC0, via poly.pizza), un GLB riggé et animé.
   « ?inline » l'intègre au code (data URL base64) pour que le build marche aussi en double-cliquant index.html. */
import minerUrl from "../assets/models/Miner.glb?inline";

/* Le contremaître : un mineur soviétique à la 3e personne, déplaçable au clavier (ZQSD / flèches). */
type Anim = "swing" | "pull" | "touch";
export type ActKind = "node" | "cart" | "extractor" | "lever" | "book" | "letter" | "plug" | "seat" | "prop" | "debris" | "zcart";
/** Objets ajoutés par l'histoire (poêle, planque…) : position au sol de chacun, repérée par son numéro. */
const propSpots: [number, number][] = [];
/** Déclare un objet sur lequel on peut agir (action « prop ») ; renvoie son numéro. */
export function addPropSpot(x: number, z: number): number { propSpots.push([x, z]); return propSpots.length - 1; }
/** Déplace un objet déclaré (le double fond suit le wagon). */
export function movePropSpot(id: number, x: number, z: number): void { propSpots[id] = [x, z]; }

/** Nœud racine du mineur : c'est lui qui se déplace et tourne ; le modèle GLB y est accroché une fois chargé. */
const root = new TransformNode("miner", scene);
root.position.set(-1.5, 0, -1.2);

/* ---------- accessoires construits à la main et accrochés aux os du modèle ---------- */
const lampMat = mat("headLamp", "#fff2c0", { emissive: new Color3(1, 0.9, 0.6) });
lampMat.disableLighting = true;
const sackMat = mat("pack", "#4a4632", { spec: 0.02 });
sackMat.diffuseColor.scaleInPlace(0.6);

/** Pioche : manche en bois et fer à deux pointes. Le nœud « pick » est ensuite accroché à la main droite. */
const pick = new TransformNode("pick", scene);
{
    const h = MeshBuilder.CreateCylinder("pickH", { diameter: 0.045, height: 0.9, tessellation: 10 }, scene);
    h.material = woodMat; h.parent = pick; h.position.y = 0.2;   // la main droite tient le manche à 25 cm du bout : la main gauche se place en dessous h.isPickable = false;
    box("pickHead", 0.05, 0.06, 0.5, ironMat, 0, 0.62, 0, pick).isPickable = false;
    for (const s of [-1, 1]) {
        const tip = MeshBuilder.CreateCylinder("pickTip", { diameterTop: 0, diameterBottom: 0.065, height: 0.16, tessellation: 8 }, scene);
        tip.material = ironMat; tip.parent = pick; tip.position.set(0, 0.62, s * 0.32); tip.rotation.x = s * Math.PI / 2; tip.isPickable = false;
    }
}

/** Sac de toile (vechmechok) porté dans le dos ; le minerai qui en dépasse grossit avec le remplissage du sac à dos. */
const sack = new TransformNode("sack", scene);
let packOre: Mesh;
{
    const s1 = MeshBuilder.CreateSphere("sack", { diameter: 2, segments: 14 }, scene);
    s1.material = sackMat; s1.parent = sack; s1.scaling.set(0.17, 0.21, 0.11); s1.isPickable = false;
    const s2 = MeshBuilder.CreateSphere("sackNeck", { diameter: 2, segments: 10 }, scene);
    s2.material = sackMat; s2.parent = sack; s2.position.y = 0.2; s2.scaling.set(0.1, 0.06, 0.07); s2.isPickable = false;
    packOre = MeshBuilder.CreateIcoSphere("packOre", { radius: 0.5, subdivisions: 2 }, scene);
    packOre.material = oreMat; packOre.parent = sack; packOre.position.set(0, 0.24, 0);
    packOre.scaling.setAll(0.001); packOre.isPickable = false;
}
export function setPackFill(k: number): void {
    const s = k <= 0 ? 0.001 : 0.12 + k * 0.24;
    packOre.scaling.set(s * 1.3, s * 0.8, s);
}

/* ---------- chargement du modèle GLB ---------- */
const MINER_HEIGHT = 1.8;
let anims: Record<string, AnimationGroup> = {};
let playing: AnimationGroup | null = null;
let legBones: { up: TransformNode; low: TransformNode }[] = [];

/** Couleurs de 1957 : le gilet orange devient une fufaïka bleu-gris, le casque jaune un casque de carbolite sombre.
    Les autres couleurs du modèle (peau, moustache, bottes, pantalon) sont gardées. */
const RECOLOR: Record<string, Color3> = {
    Worker_Vest: Color3.FromHexString("#465062"),
    Worker_Yellow: Color3.FromHexString("#34302a"),
};

async function loadMiner(): Promise<void> {
    const cont = await LoadAssetContainerAsync(minerUrl, scene, { pluginExtension: ".glb" });
    // matériaux PBR → StandardMaterial, pour un éclairage cohérent avec le reste de la mine ;
    // la lumière directe est réduite (×0.6) pour que le mineur ne soit pas « brûlé » sous l'ampoule du quai
    const conv = new Map<unknown, StandardMaterial>();
    for (const m of cont.materials) {
        const c = RECOLOR[m.name] ?? (m instanceof PBRMaterial ? m.albedoColor.toGammaSpace() : new Color3(0.5, 0.5, 0.5));
        const s = new StandardMaterial("miner_" + m.name, scene);
        s.diffuseColor = c.scale(0.6);
        s.ambientColor = c;
        s.specularColor = m.name === "Worker_Yellow" ? new Color3(0.3, 0.3, 0.3) : new Color3(0.03, 0.03, 0.03);
        conv.set(m, s);
    }
    for (const mesh of cont.meshes) {
        if (mesh.material && conv.has(mesh.material)) mesh.material = conv.get(mesh.material)!;
        mesh.isPickable = false;
        mesh.alwaysSelectAsActiveMesh = true;   // évite que le modèle disparaisse à cause de sa boîte englobante animée
    }
    cont.addAllToScene();
    const model = new TransformNode("minerModel", scene);
    for (const n of cont.rootNodes) n.parent = model;
    // mise à l'échelle : on mesure la hauteur du modèle et on la ramène à MINER_HEIGHT
    model.computeWorldMatrix(true);
    const { min, max } = model.getHierarchyBoundingVectors(true);
    if (max.y - min.y > 0) model.scaling.setAll(MINER_HEIGHT / (max.y - min.y));
    model.parent = root;

    // animations rangées par nom court (« CharacterArmature|Walk » → « Walk ») ; toutes en douceur (blending)
    for (const g of cont.animationGroups) {
        g.stop();
        for (const ta of g.targetedAnimations) { ta.animation.enableBlending = true; ta.animation.blendingSpeed = 0.12; }
        anims[g.name.split("|").pop()!] = g;
    }
    // os utiles : la main droite tient la pioche, le torse porte le sac, la tête porte la lampe
    const bone = (n: string) => cont.transformNodes.find(t => t.name === n)!;
    root.computeWorldMatrix(true);
    model.getChildTransformNodes(false).forEach(t => t.computeWorldMatrix(true));
    pick.setEnabled(false);   // la pioche n'apparaît qu'une fois placée dans le poing (voir gripPick)
    attach(sack, bone("Chest"), new Vector3(0, -0.1, -0.14), Vector3.Zero());
    const lamp = MeshBuilder.CreateSphere("lamp", { diameter: 0.07, segments: 10 }, scene);
    lamp.material = lampMat; lamp.isPickable = false;
    attach(lamp, bone("Head"), new Vector3(0, 0.17, 0.12), Vector3.Zero());
    legBones = [
        { up: bone("UpperLeg.L"), low: bone("LowerLeg.L") },
        { up: bone("UpperLeg.R"), low: bone("LowerLeg.R") },
    ];
    // les pas du mineur suivent la vitesse réelle : la pose « assis » est ajoutée après l'animation
    scene.onAfterAnimationsObservable.add(sitPose);
    // la prise de la pioche se calcule sur la première image de l'animation Idle, quand la main est fermée en poing
    const hand = { wrist: bone("Wrist.R"), m2: bone("Middle2.R"), m4: bone("Middle4.R"), index: bone("Index2.R"), pinky: bone("Pinky2.R") };
    scene.onAfterAnimationsObservable.addOnce(() => gripPick(hand));
    // os des bras et du buste pour le coup de pioche à deux mains (voir swingPose)
    buildRig(bone);
    scene.onAfterAnimationsObservable.add(swingPose);
    play("Idle");
}

/** Place la pioche dans le poing droit, à partir des os de la main (positions mesurées dans la pose Idle, doigts repliés) :
    - point de prise : au milieu du poing, entre la 2e et la 4e phalange du majeur (le manche passe dans la boucle des doigts) ;
    - axe du manche (y de la pioche) : de l'auriculaire vers l'index, le fer dépasse donc du côté du pouce, comme une épée ;
    - sens du fer (z de la pioche) : la direction des doigts, rendue perpendiculaire au manche ; c'est le sens de la frappe.
    La pioche est ensuite rattachée au poignet : elle suit la main dans toutes les animations. */
function gripPick(h: { wrist: TransformNode; m2: TransformNode; m4: TransformNode; index: TransformNode; pinky: TransformNode }): void {
    for (const b of Object.values(h)) b.computeWorldMatrix(true);
    const P = (b: TransformNode) => b.getAbsolutePosition().clone();
    const grip = P(h.m2).add(P(h.m4)).scale(0.5);
    const yAxis = P(h.index).subtract(P(h.pinky)).normalize();
    const fingers = P(h.m2).subtract(P(h.wrist));
    const zAxis = fingers.subtract(yAxis.scale(Vector3.Dot(fingers, yAxis))).normalize();
    const xAxis = Vector3.Cross(yAxis, zAxis).normalize();
    pick.parent = null;
    pick.scaling.setAll(1);
    pick.position.copyFrom(grip);
    pick.rotationQuaternion = Quaternion.RotationQuaternionFromAxis(xAxis, yAxis, zAxis);
    pick.setParent(h.wrist);
    pick.setEnabled(true);
}

/** Accroche un accessoire à un os : on le place d'abord dans le repère du mineur (offset en mètres, rotation),
    puis on change son parent en gardant sa position et sa taille à l'écran. */
function attach(n: TransformNode, bone: TransformNode, offset: Vector3, rot: Vector3): void {
    bone.computeWorldMatrix(true);
    n.parent = null;
    n.position.copyFrom(bone.getAbsolutePosition()).addInPlace(Vector3.TransformNormal(offset, root.getWorldMatrix()));
    n.rotationQuaternion = Quaternion.FromEulerVector(rot).multiply(Quaternion.RotationAxis(Vector3.Up(), root.rotation.y));
    n.scaling.setAll(1);
    n.setParent(bone);
}

/** Lance une animation en boucle (ou une seule fois si loop = false) ; ne relance pas celle qui joue déjà,
    sauf si restart = true (un nouveau coup de pioche repart du début). */
function play(name: string, speed = 1, loop = true, restart = false): void {
    const g = anims[name];
    if (!g) return;
    if (playing === g && !restart) { g.speedRatio = speed; return; }
    playing?.stop();
    playing = g;
    g.start(loop, speed, g.from, g.to);
}
/** Durée (en secondes) d'une animation, pour caler sa vitesse sur le geste du jeu. */
function lengthOf(name: string): number {
    const g = anims[name];
    const fps = g?.targetedAnimations[0]?.animation.framePerSecond ?? 60;
    return g ? (g.to - g.from) / fps : 1;
}

let seated = false;
/** Assis dans le wagon : on replie les cuisses vers l'avant et les genoux vers l'arrière, par-dessus l'animation Idle. */
function sitPose(): void {
    if (!seated) return;
    for (const b of legBones) {
        b.up.rotationQuaternion = (b.up.rotationQuaternion ?? Quaternion.Identity()).multiply(Quaternion.RotationAxis(Vector3.Right(), SIT_UP));
        b.low.rotationQuaternion = (b.low.rotationQuaternion ?? Quaternion.Identity()).multiply(Quaternion.RotationAxis(Vector3.Right(), SIT_LOW));
    }
}
let SIT_UP = -1.5, SIT_LOW = 1.5;
/** Réglage de la pose assise depuis la console (outil de mise au point). */
export const tuneSit = (u: number, l: number) => { SIT_UP = u; SIT_LOW = l; };

/* ---------- coup de pioche à deux mains (cinématique inverse) ----------
   Le modèle n'a pas d'animation de pioche : on construit le geste nous-mêmes, à chaque image, APRÈS l'animation Idle.
   1. On définit la position de la pioche sur un arc de cercle devant le mineur (angle « phi », dans le plan vertical avant).
   2. On penche le buste (angle « lean »).
   3. Pour chaque bras, une cinématique inverse à deux os (épaule → coude → poignet) amène la main sur le manche :
      main droite près du fer, main gauche au bout du manche. Le poignet droit est ensuite tourné pour que la pioche,
      accrochée à la main droite, suive exactement l'arc. */

interface Arm { upper: TransformNode; lower: TransformNode; wrist: TransformNode; m2: TransformNode; m4: TransformNode; index: TransformNode; pinky: TransformNode; side: number; l1: number; l2: number }
let rig: { arms: Arm[]; abdomen: TransformNode; neck: TransformNode } | null = null;
/** Geste en cours : phi = angle de la pioche (0 = manche vers le haut, 90° = vers l'avant, 180° = vers le bas), lean = penché du buste. */
let swing: { phi: number; lean: number } | null = null;
/** Dernière pose du geste, gardée pour le fondu de sortie (quand le coup est fini mais que les mains n'ont pas encore relâché). */
let lastSwing = { phi: 150 * Math.PI / 180, lean: 0 };
/** Poids du geste à deux mains : 0 = pose normale de l'animation (pioche dans une main), 1 = coup de pioche complet.
    Il monte et descend progressivement (voir updateCharacter) : c'est ce qui rend la transition fluide. */
let blendW = 0;
const BLEND_IN = 0.16, BLEND_OUT = 0.28;   // durées du fondu d'entrée et de sortie, en secondes
/** Rotations de repos des os du geste : certains ne sont pas animés par Idle (abdomen, poignets),
    on part donc de leur rotation d'origine à chaque image au lieu de garder celle de l'image précédente. */
let rest: Map<TransformNode, Quaternion> = new Map();
const animated = new Map<AnimationGroup, Set<TransformNode>>();
/** Os dont l'animation en cours pilote la rotation. */
function animatedBy(g: AnimationGroup | null): Set<TransformNode> {
    if (!g) return new Set();
    if (!animated.has(g)) animated.set(g, new Set(g.targetedAnimations.filter(a => a.animation.targetProperty === "rotationQuaternion").map(a => a.target as TransformNode)));
    return animated.get(g)!;
}

function buildRig(bone: (n: string) => TransformNode): void {
    const arm = (s: "L" | "R", side: number): Arm => {
        const a = {
            upper: bone("UpperArm." + s), lower: bone("LowerArm." + s), wrist: bone("Wrist." + s),
            m2: bone("Middle2." + s), m4: bone("Middle4." + s), index: bone("Index2." + s), pinky: bone("Pinky2." + s), side, l1: 0, l2: 0,
        };
        // longueurs du bras et de l'avant-bras, mesurées sur le modèle (en mètres, à l'échelle du jeu)
        a.l1 = Vector3.Distance(a.upper.getAbsolutePosition(), a.lower.getAbsolutePosition());
        a.l2 = Vector3.Distance(a.lower.getAbsolutePosition(), a.wrist.getAbsolutePosition());
        return a;
    };
    rig = { arms: [arm("R", 1), arm("L", -1)], abdomen: bone("Abdomen"), neck: bone("Neck") };
    for (const b of [rig.abdomen, ...rig.arms.flatMap(a => [a.upper, a.lower, a.wrist])])
        rest.set(b, (b.rotationQuaternion ?? Quaternion.FromEulerVector(b.rotation)).clone());
}

/** Recalcule la position dans le monde d'un nœud et de tous ses descendants (après qu'on a tourné un os). */
function refresh(n: TransformNode): void {
    n.computeWorldMatrix(true);
    for (const c of n.getChildren()) if (c instanceof TransformNode) refresh(c);
}
const P = (n: TransformNode) => n.getAbsolutePosition().clone();

/* Convention de multiplication des quaternions (ordre et signe), vérifiée une fois sur le modèle :
   les os du GLB sont sous un nœud au repère inversé, on teste donc les 4 combinaisons et on garde la bonne. */
let conv: { pre: boolean; sign: number } | null = null;
/** Tourne un os pour qu'un vecteur qui dépend de lui (getV, en coordonnées monde) pointe vers la direction « to ». */
function rotateBoneTo(b: TransformNode, getV: () => Vector3, to: Vector3): void {
    const pInv = (b.parent as TransformNode).getWorldMatrix().clone().invert();
    const a = Vector3.TransformNormal(getV(), pInv).normalize();
    const t = Vector3.TransformNormal(to, pInv).normalize();
    const axis = Vector3.Cross(a, t);
    const s = axis.length();
    if (s < 1e-5) return;
    axis.scaleInPlace(1 / s);
    const angle = Math.atan2(s, Vector3.Dot(a, t));
    const r0 = (b.rotationQuaternion ?? Quaternion.FromEulerVector(b.rotation)).clone();
    const apply = (pre: boolean, sign: number) => {
        const q = Quaternion.RotationAxis(axis, angle * sign);
        b.rotationQuaternion = pre ? q.multiply(r0) : r0.multiply(q);
        refresh(b);
    };
    if (!conv) {
        let best = { pre: true, sign: 1 }, err = Infinity;
        for (const pre of [true, false]) for (const sign of [1, -1]) {
            apply(pre, sign);
            const e = Vector3.Distance(getV().normalize(), to.clone().normalize());
            if (e < err) { err = e; best = { pre, sign }; }
        }
        conv = best;
    }
    apply(conv.pre, conv.sign);
}

/** Cinématique inverse à deux os : place le coude puis le poignet pour que le poignet atteigne « target ».
    Le coude est poussé vers « pole » (dehors et vers le bas), comme quand on tient un manche. */
function twoBone(a: Arm, target: Vector3, pole: Vector3): void {
    const S = P(a.upper);
    const toT = target.subtract(S);
    const d = Math.min(toT.length(), (a.l1 + a.l2) * 0.999);
    const dir = toT.normalize();
    const along = (a.l1 * a.l1 - a.l2 * a.l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, a.l1 * a.l1 - along * along));
    const p = pole.subtract(dir.scale(Vector3.Dot(pole, dir))).normalize();
    const elbow = S.add(dir.scale(along)).add(p.scale(h));
    rotateBoneTo(a.upper, () => P(a.lower).subtract(P(a.upper)), elbow.subtract(S));
    rotateBoneTo(a.lower, () => P(a.wrist).subtract(P(a.lower)), target.subtract(P(a.lower)));
}

/** Point de prise d'une main : milieu du poing (là où passe le manche). */
const gripOf = (a: Arm) => P(a.m2).add(P(a.m4)).scale(0.5);

/** Appelé après les animations à chaque image : mélange la pose de l'animation et le geste de pioche selon blendW. */
function swingPose(): void {
    if (!rig) return;
    const bones = [rig.abdomen, ...rig.arms.flatMap(a => [a.upper, a.lower, a.wrist])];
    // os non animés par l'animation en cours : on repart de leur rotation de repos (pas de dérive d'une image à l'autre)
    const anim = animatedBy(playing);
    for (const b of bones) if (!anim.has(b)) b.rotationQuaternion = rest.get(b)!.clone();
    if (blendW <= 0) return;
    if (swing) lastSwing = swing;
    const pose = lastSwing;
    // pose de l'animation (pioche dans une main), gardée pour le mélange
    const base = new Map(bones.map(b => [b, b.rotationQuaternion!.clone()]));
    const W = root.getWorldMatrix();
    const toWorld = (x: number, y: number, z: number) => Vector3.TransformCoordinates(new Vector3(x, y, z), W);
    const dirWorld = (x: number, y: number, z: number) => Vector3.TransformNormal(new Vector3(x, y, z), W).normalize();

    // buste : on fait pivoter l'abdomen autour de l'axe des hanches (cambré à la levée, penché à l'impact)
    refresh(rig.abdomen);
    const up = P(rig.neck).subtract(P(rig.abdomen));
    const lean = dirWorld(0, Math.cos(pose.lean), Math.sin(pose.lean));
    rotateBoneTo(rig.abdomen, () => P(rig!.neck).subtract(P(rig!.abdomen)), lean.scale(up.length()));

    // la pioche sur son arc : u = direction du manche (vers le fer), t = direction des pointes du fer
    const phi = pose.phi;
    const u = dirWorld(0, Math.cos(phi), Math.sin(phi));
    const t = dirWorld(0, -Math.sin(phi), Math.cos(phi));
    const center = toWorld(0, 1.32 + Math.sin(pose.lean) * -0.05, 0.12 + Math.sin(pose.lean) * 0.35);
    const gripR = center.add(u.scale(0.5));    // main droite : près du fer
    const gripL = center.add(u.scale(0.3));    // main gauche : au bout du manche

    const [armR, armL] = rig.arms;
    // deux passes : la première place le bras, la seconde corrige l'écart entre poignet et poing
    for (let pass = 0; pass < 2; pass++) {
        // main droite : le poing va au point de prise, puis le poignet aligne la pioche sur l'arc
        twoBone(armR, P(armR.wrist).add(gripR.subtract(P(pick))), dirWorld(0.9, -0.4, -0.2));
        rotateBoneTo(armR.wrist, () => Vector3.TransformNormal(Vector3.Up(), pick.getWorldMatrix()), u);
        rotateBoneTo(armR.wrist, () => Vector3.TransformNormal(new Vector3(0, 0, 1), pick.getWorldMatrix()), t);
        // main gauche : le poing se referme sur le bout du manche, pouce vers le fer
        twoBone(armL, P(armL.wrist).add(gripL.subtract(gripOf(armL))), dirWorld(-0.9, -0.4, -0.2));
        rotateBoneTo(armL.wrist, () => P(armL.index).subtract(P(armL.pinky)), u);
        rotateBoneTo(armL.wrist, () => { const f = P(armL.m2).subtract(P(armL.wrist)); return f.subtract(u.scale(Vector3.Dot(f, u))); }, t);
    }
    // fondu : chaque os passe en douceur (interpolation sphérique « slerp ») de la pose animée à la pose du geste.
    // La pioche étant accrochée au poignet droit, elle glisse d'elle-même de la prise à une main vers la prise à deux mains.
    if (blendW < 1) {
        const w = ease(blendW);
        for (const b of bones) b.rotationQuaternion = Quaternion.Slerp(base.get(b)!, b.rotationQuaternion!, w);
        refresh(rig.abdomen);
    }
}

/** Outil de mise au point (console) : fige le coup de pioche à la fraction r (0 → 1) du geste, ou le relâche avec null. */
let frozen: number | null = null;
export const debugSwing = (r: number | null) => { frozen = r; };

const DEG = Math.PI / 180;
/** Lissage « ease in-out » entre 0 et 1. */
const ease = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
/** Position de la pioche à l'instant k du coup (durée totale T) : levée, temps mort, frappe rapide, impact, retour. */
function swingAt(k: number, T: number): { phi: number; lean: number } {
    const r = k / T;
    const REST = 150 * DEG, UP = -35 * DEG, HIT = 132 * DEG;
    if (r < 0.4) return { phi: REST + (UP - REST) * ease(r / 0.4), lean: -0.12 * ease(r / 0.4) };
    if (r < 0.47) return { phi: UP, lean: -0.12 };
    if (r < 0.6) { const e = ((r - 0.47) / 0.13) ** 2; return { phi: UP + (HIT - UP) * e, lean: -0.12 + 0.5 * e }; }
    if (r < 0.72) return { phi: HIT, lean: 0.38 };
    const e = ease((r - 0.72) / 0.28);
    return { phi: HIT + (REST - HIT) * e, lean: 0.38 * (1 - e) };
}

loadMiner().catch(e => console.warn("Modèle du mineur non chargé :", e));

/* ---------- déplacement ---------- */
const BLOCKS = [
    { x0: -1.25, x1: 2.45, z0: -3.7, z1: -1.7 },   // bureau
    { x0: 1.75, x1: 3.3, z0: -0.95, z1: 0.3 },     // levier
    { x0: EXTR_X - 1.7, x1: EXTR_X + 1.8, z0: RAIL_Z - 1.5, z1: RAIL_Z + 1.5 },  // extracteur
    // wagonnets de galerie (on ne passe pas à travers)
    ...zcarts.map(c => ({ x0: c.pos.x - 0.85, x1: c.pos.x + 0.85, z0: c.pos.z - 0.85, z1: c.pos.z + 0.85 })),
    HOPPER_RECT,                                     // trémie du quai (scene/OreLines.ts)
];
interface Spot { x: number; z: number; look: [number, number]; anim: Anim }
function spotFor(kind: ActKind, id: number): Spot {
    switch (kind) {
        case "plug": { const s = plugSpot(id); return { x: s.stand[0], z: s.stand[1], look: s.look, anim: "touch" }; }
        case "seat": return { x: seatX(), z: trackZ(seatX()) - 1.5, look: [seatX(), trackZ(seatX())], anim: "touch" };
        case "lever": return { x: 1.1, z: -0.3, look: [2.5, -0.35], anim: "pull" }; // un peu en retrait : le levier bascule vers le mineur
        case "book": return { x: -0.2, z: -1.35, look: [-0.3, -2.6], anim: "touch" };
        case "letter": return { x: 0.9, z: -1.35, look: [0.8, -2.6], anim: "touch" };
        case "cart": return { x: cartX(), z: RAIL_Z - 1.5, look: [cartX(), RAIL_Z], anim: "touch" };
        case "prop": return { x: 0, z: 0, look: propSpots[id], anim: "touch" };
        case "extractor": return { x: EXTR_X + 3.2, z: RAIL_Z - 2.0, look: [EXTR_X + 2.4, RAIL_Z], anim: "touch" };
        // tas de décombres : on le pioche comme un gisement
        case "zcart": { const p = zcartPos(id); return { x: p.x, z: p.z - 1.2, look: [p.x, p.z], anim: "touch" }; }
        case "debris": { const p = pilePos(id); return { x: p.x, z: p.z, look: [p.x, p.z], anim: "swing" }; }
        default: {
            // gisement : on se place du côté d'où l'on vient
            const n = nodes[id];
            const dx = root.position.x - n.pos.x, dz = root.position.z - n.pos.z;
            const d = Math.hypot(dx, dz) || 1;
            return { x: n.pos.x + (dx / d) * 1.45, z: n.pos.z + (dz / d) * 1.45, look: [n.pos.x, n.pos.z], anim: "swing" };
        }
    }
}
const keys = new Set<string>();
window.addEventListener("keydown", (e) => { keys.add(e.code); });
window.addEventListener("keyup", (e) => { keys.delete(e.code); });
window.addEventListener("blur", () => keys.clear());

const shadowBlob = blob(0, 0, 1.3, 1.3);
let current: { kind: ActKind; point: Vector3 | null; id: number } | null = null;
let yaw = 0;
let anim: { kind: Anim; t: number; fired: boolean } | null = null;
/** Renvoie true si le geste doit être répété (gisement non épuisé et sac non plein). */
let onAct: (kind: ActKind, point: Vector3 | null, id: number) => boolean = () => false;
let pending: { kind: ActKind; point: Vector3 | null; id: number } | null = null;
export const setActHandler = (fn: typeof onAct) => { onAct = fn; };
export const charPos = (): Vector3 => root.position;
/** Direction dans laquelle le mineur regarde (angle autour de l'axe vertical). */
export const charYaw = (): number => root.rotation.y;
let walkIn = { ix: 0, iz: 0 };
/** Touches de déplacement appuyées à cette image (ix : gauche/droite, iz : avant/arrière), pour la caméra. */
export const charInput = (): { ix: number; iz: number } => walkIn;

function collide(): void {
    const p = root.position;
    [p.x, p.z] = clampWalk(p.x, p.z);
    for (const b of BLOCKS) {
        if (p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1) {
            const d = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z];
            const m = Math.min(...d);
            if (m === d[0]) p.x = b.x0; else if (m === d[1]) p.x = b.x1; else if (m === d[2]) p.z = b.z0; else p.z = b.z1;
        }
    }
    // décor solide (poteaux, rochers, caisses, tonneaux…) : le mineur glisse le long, puis on le garde dans la galerie
    [p.x, p.z] = pushOut(p.x, p.z);
    [p.x, p.z] = clampWalk(p.x, p.z);
}

/** Distance maximale entre le mineur et l'objet visé pour pouvoir agir dessus. */
const REACH = 2.3;
/** Le mineur agit sur place : pas de marche automatique. Il faut s'être approché soi-même de l'objet
    (gisement, wagon, levier, bureau…) ; sinon un message le demande. Il se tourne vers l'objet et fait le geste,
    et l'action du jeu part au milieu du geste. Un clic = un geste (pas de coups enchaînés). */
export function goAct(kind: ActKind, point: Vector3 | null, id = 0): void {
    if (anim || attention) return;                  // (au garde-à-vous, on ne fait rien)
    if (state.riding) { return; }
    // point visé : le centre du gisement, sinon l'endroit cliqué, sinon l'objet lui-même (touches Espace, E…)
    const s = spotFor(kind, id);
    let tx = kind === "node" ? nodes[id].pos.x : kind === "debris" ? s.look[0] : point ? point.x : s.look[0];
    let tz = kind === "node" ? nodes[id].pos.z : kind === "debris" ? s.look[1] : point ? point.z : s.look[1];
    // wagons et extracteur sont de gros objets : main.ts donne déjà le point de l'objet le plus proche du mineur ;
    // on accorde en plus une marge (0,9 m en x, 0,7 m en z) pour que le joueur n'ait pas à se coller à la caisse
    if (point && (kind === "cart" || kind === "seat" || kind === "extractor" || kind === "zcart")) {
        const cl = (v: number, a: number) => Math.max(-a, Math.min(a, v));
        tx = point.x + cl(root.position.x - point.x, 0.9);
        tz = point.z + cl(root.position.z - point.z, 0.7);
    }
    // trop loin : rien ne se passe, mais on le dit au joueur (sauf pour les gisements, où on voit bien qu'il faut s'approcher)
    if (Math.hypot(root.position.x - tx, root.position.z - tz) > REACH) {
        if (kind !== "node") bus.emit("NOTICE", { t: "Trop loin", s: "Approchez-vous davantage pour faire cette action.", kind: "warn" });
        return;
    }
    startAnim(kind, point, id, tx, tz);
}
/** Le mineur est en plein geste (coup de pioche, levier…). Sert à enchaîner les coups quand on reste appuyé. */
export const acting = (): boolean => anim !== null;
/** Gisement le plus proche à portée de pioche (visible, pas épuisé), ou -1 s'il n'y en a aucun.
    Sert à la touche Espace : elle pioche s'il y a un gisement à côté, sinon elle tire le levier. */
export function nearestNode(): number {
    let best = -1, bd = REACH;
    nodes.forEach((n, i) => {
        if (!n.root.isEnabled() || nodeDepleted(i)) return;
        const d = Math.hypot(root.position.x - n.pos.x, root.position.z - n.pos.z);
        if (d <= bd) { bd = d; best = i; }
    });
    return best;
}
function startAnim(kind: ActKind, point: Vector3 | null, id: number, tx: number, tz: number): void {
    const s = spotFor(kind, id);
    yaw = Math.atan2(tx - root.position.x, tz - root.position.z);    // le mineur se tourne vers ce qu'il vise
    anim = { kind: s.anim, t: 0, fired: false };
    current = { kind, point, id };
    pending = current;
}

const WALK = 3.6;
/** Fait descendre le mineur du wagon passager : il se pose sur le quai, à côté de la voie. */
export function alight(): void {
    const x = seatX();
    const [px, pz] = clampWalk(x, trackZ(x) - 1.6);
    root.position.set(px, floorHeight(px, pz), pz);
}

/* Garde-à-vous : pendant la visite de l'inspecteur, le mineur s'arrête net et se tourne vers lui (Inspection.ts). */
let attention: [number, number] | null = null;
/** Met le mineur au garde-à-vous, tourné vers le point « look » ; null : il peut de nouveau bouger. */
/** Garde-à-vous : le contremaître range sa pioche, se tient droit et suit du regard le point « look » (null : fini). */
export function setAttention(look: [number, number] | null): void {
    if (!!look !== !!attention) pick.setEnabled(!look);   // la pioche disparaît pendant le garde-à-vous
    attention = look;
}
export const atAttention = (): boolean => attention !== null;

export function updateCharacter(dt: number): void {
    // assis dans le wagon passager : le mineur suit le siège, jambes repliées (voir sitPose), et ne peut pas marcher
    seated = state.riding;
    if (state.riding) {
        const s = seatPose();
        root.position.set(s.x, s.y, s.z);
        root.rotation.y = yaw = s.yaw;
        pending = null; anim = null; swing = null; blendW = 0;
        play("Idle");
        shadowBlob.position.set(s.x, 0.5, s.z);
        return;
    }
    if (attention) {
        // immobile, bien droit, le regard sur l'inspecteur (on tourne doucement vers lui)
        pending = null; anim = null; swing = null; blendW = 0;
        let dy = Math.atan2(attention[0] - root.position.x, attention[1] - root.position.z) - yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        yaw += dy * Math.min(1, dt * 6);
        root.rotation.y = yaw;
        play("Idle_Neutral");          // debout, bras le long du corps : la pose du garde-à-vous
        return;
    }
    // clavier : ZQSD / WASD / flèches
    let ix = 0, iz = 0;
    // (KeyA = la touche Q d'un clavier AZERTY : la touche A ne fait plus avancer le mineur)
    if (keys.has("KeyA") || keys.has("ArrowLeft")) ix -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) ix += 1;
    if (keys.has("KeyW") || keys.has("KeyZ") || keys.has("ArrowUp")) iz += 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) iz -= 1;
    walkIn = { ix, iz };
    let vx = 0, vz = 0;
    if (anim) {
        // geste en cours
    } else if (ix !== 0 || iz !== 0) {
        pending = null;
        // relatif à la caméra : haut = s'éloigner de la caméra
        const fx = camera.target.x - camera.position.x, fz = camera.target.z - camera.position.z;
        const fl = Math.hypot(fx, fz) || 1;
        const f = [fx / fl, fz / fl], r = [f[1], -f[0]];
        let wx = f[0] * iz + r[0] * ix, wz = f[1] * iz + r[1] * ix;
        const n = Math.hypot(wx, wz) || 1;
        wx /= n; wz /= n;
        vx = wx; vz = wz;
    }
    const moving = vx !== 0 || vz !== 0;
    if (moving) {
        const step = WALK * state.walkSpeed * dt;
        root.position.x += vx * step; root.position.z += vz * step;
        collide();
        const target = Math.atan2(vx, vz);
        let dy = target - yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        yaw += dy * Math.min(1, dt * 14);
    }
    // même immobile, le mineur est repoussé si le convoi roule sur lui
    if (!moving) collide();
    let dy = yaw - root.rotation.y;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    root.rotation.y += dy * Math.min(1, dt * 18);

    shadowBlob.position.set(root.position.x, root.position.y + 0.03, root.position.z);
    root.position.y += (floorHeight(root.position.x, root.position.z) - root.position.y) * Math.min(1, dt * 14);

    // fondu du geste à deux mains : le poids monte pendant un coup de pioche (ou quand il est figé), redescend sinon
    const wantSwing = (anim?.kind === "swing") || frozen !== null;
    blendW = wantSwing ? Math.min(1, blendW + dt / BLEND_IN) : Math.max(0, blendW - dt / BLEND_OUT);
    // animations du modèle : chaque geste du jeu garde sa durée et son moment d'effet (fire), l'animation est calée dessus
    if (anim) {
        anim.t += dt;
        const k = anim.t;
        if (anim.kind === "swing") {
            // coup de pioche à deux mains (swingAt + swingPose) sur la pose Idle ; l'impact part quand le fer touche
            const T3 = 0.9, T2 = T3 * 0.6;
            play("Idle");
            swing = swingAt(k, T3);
            if (!anim.fired && k >= T2) { anim.fired = true; fire(); }
            if (k >= T3) { swing = null; endAnim(); }
        } else {
            // levier, bureau, wagon… : animation « Interact », l'action part au milieu du geste
            const T = anim.kind === "pull" ? 0.75 : 0.6;
            if (k === dt) play("Interact", lengthOf("Interact") / T, false, true);
            if (!anim.fired && k >= T * 0.45) { anim.fired = true; fire(); }
            if (k >= T) endAnim();
        }
    } else if (moving) {
        // la cadence des pas suit la vitesse de marche (améliorations « bottes » comprises)
        swing = null;
        play("Run", 0.85 * state.walkSpeed);
    } else {
        swing = frozen === null ? null : swingAt(frozen, 1);
        play("Idle");
    }
}

/* (Le marteau-piqueur ne frappe plus tout seul quand le mineur est arrêté : il permet maintenant
   de piocher en continu en restant appuyé sur le clic ou sur Espace, voir holdMining dans main.ts.) */

function fire(): void {
    // un seul geste par clic : on ignore la demande de répétition renvoyée par le jeu
    if (pending) { const p = pending; pending = null; onAct(p.kind, p.point, p.id); }
}
function endAnim(): void { anim = null; }

/* ---------- cinématique ---------- */
/* Pendant l'intro, le jeu est en pause (updateCharacter ne tourne pas) : c'est Intro.ts qui pose le mineur.
   - cineSit(true) : assis dans le wagon passager (pose assise de sitPose) ;
   - cineMine(...) : au plan 3, debout à côté du gisement filmé, il pioche en boucle (sans rien rapporter) ;
   - cineSit(false) : fin de l'intro, il retrouve sa place et sa pose d'avant. */
const CINE_T = 1.0;                                  // durée d'un coup en boucle (geste de 0,9 s + petite pause)
let cineHome: Vector3 | null = null, cineYaw = 0, cineT = 0;
/** Cinématiques : montre ou cache la pioche et le sac (le prisonnier emmené au Goulag n'a plus ses outils). */
export function cineGear(on: boolean): void { pick.setEnabled(on); sack.setEnabled(on); }
bus.on("RESET", () => cineGear(true));
export function cineSit(on: boolean): void {
    swing = null; blendW = 0;
    if (!on) {
        seated = false;
        if (cineHome) { root.position.copyFrom(cineHome); root.rotation.y = yaw = cineYaw; cineHome = null; }
        shadowBlob.position.set(root.position.x, root.position.y + 0.03, root.position.z);
        return;
    }
    if (!cineHome) { cineHome = root.position.clone(); cineYaw = root.rotation.y; }
    seated = true;
    const s = seatPose();
    root.position.set(s.x, s.y, s.z);
    root.rotation.y = yaw = s.yaw;
    shadowBlob.position.set(s.x, 0.5, s.z);
    play("Idle");
}
/** Fins : le mineur debout en (x, z), tourné vers (lookX, lookZ) ; « walking » : il marche (animation de course ralentie). */
export function cineStand(x: number, z: number, lookX: number, lookZ: number, walking = false): void {
    if (!cineHome) { cineHome = root.position.clone(); cineYaw = root.rotation.y; }
    seated = false; swing = null; blendW = 0;
    root.position.set(x, floorHeight(x, z), z);
    root.rotation.y = yaw = Math.atan2(lookX - x, lookZ - z);
    shadowBlob.position.set(x, root.position.y + 0.03, z);
    play(walking ? "Run" : "Idle", walking ? 0.55 : 1);
}
/** Cinématique hors de la mine (procès, camp) : le mineur posé à une hauteur donnée, sans tenir compte du sol de la mine. */
export function cinePose(x: number, y: number, z: number, ry: number, walking = false): void {
    if (!cineHome) { cineHome = root.position.clone(); cineYaw = root.rotation.y; }
    seated = false; swing = null; blendW = 0;
    root.position.set(x, y, z);
    root.rotation.y = yaw = ry;
    shadowBlob.position.set(x, y + 0.03, z);
    play(walking ? "Walk" : "Idle_Neutral", walking ? 0.8 : 1);
}
/** Renvoie true à l'image où la pioche frappe la roche (pour le son et les éclats). */
export function cineMine(dt: number, at: { x: number; z: number; lookX: number; lookZ: number }): boolean {
    if (!cineHome) { cineHome = root.position.clone(); cineYaw = root.rotation.y; }
    seated = false;
    const [x, z] = pushOut(at.x, at.z);
    root.position.set(x, floorHeight(x, z), z);
    root.rotation.y = yaw = Math.atan2(at.lookX - x, at.lookZ - z);
    shadowBlob.position.set(x, root.position.y + 0.03, z);
    const before = cineT % CINE_T;
    cineT += dt;
    const k = cineT % CINE_T;
    play("Idle");
    swing = k < 0.9 ? swingAt(k, 0.9) : null;
    blendW = 1;
    const IMPACT = 0.9 * 0.6;                        // même moment d'impact qu'en jeu (voir updateCharacter)
    return before < IMPACT && k >= IMPACT;
}
