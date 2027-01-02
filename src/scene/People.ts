import { AnimationGroup, AssetContainer, Color3, LoadAssetContainerAsync, MeshBuilder, PBRMaterial, StandardMaterial, TransformNode } from "@babylonjs/core";
import "@babylonjs/loaders/glTF";
import { scene } from "./MineScene.ts";
import officerUrl from "../assets/models/Officer.glb?inline";
import womanUrl from "../assets/models/Woman.glb?inline";
import minerUrl from "../assets/models/Miner.glb?inline";

/* Personnages secondaires animés (inspecteur, agent, Sérioja, Nadia, les enfants).
   Ce sont des modèles 3D de Quaternius (CC0, poly.pizza), du même pack que le mineur :
   - Officer.glb (« Business Man ») : l'inspecteur et l'agent du Comité, avec un manteau recoloré et une casquette ;
   - Woman.glb (« Animated Woman ») : Nadia et Macha ;
   - Miner.glb (le modèle du mineur) : Sérioja et le petit Micha, avec d'autres couleurs.
   Chaque personnage est une copie du modèle (instantiateModelsToScene), avec ses propres animations « Walk » et « Idle ».
   Le chargement est asynchrone : tant qu'il n'est pas fini, le personnage est simplement invisible. */

export interface Person {
    root: TransformNode;
    anims: Record<string, AnimationGroup>;
    playing: AnimationGroup | null;
}

/** Un modèle n'est chargé qu'une fois, même s'il sert à plusieurs personnages. */
const cache = new Map<string, Promise<AssetContainer>>();
function load(url: string): Promise<AssetContainer> {
    if (!cache.has(url)) cache.set(url, LoadAssetContainerAsync(url, scene, { pluginExtension: ".glb" }).then(c => {
        // le chargeur lance tout seul la première animation (une chute) sur le modèle d'origine : sans cet arrêt,
        // un personnage créé plus tard était copié couché, et mesuré couché, donc agrandi beaucoup trop
        for (const g of c.animationGroups) g.stop();
        return c;
    }));
    return cache.get(url)!;
}

/** Hauteur d'origine de chaque modèle, mesurée une seule fois, sur la première copie (debout, au démarrage du jeu). */
const natural = new Map<string, number>();

type Hat = "kgb" | "cap" | "scarf" | "none";
/** uniform : ceinturon, baudrier et pattes d'épaule (gardes en uniforme). */
interface Spec { url: string; height: number; colors: Record<string, string>; hat: Hat; hatColor?: string; uniform?: boolean }

/** Crée un personnage : racine vide tout de suite, modèle ajouté dès qu'il est chargé. */
function person(name: string, spec: Spec): Person {
    const root = new TransformNode(name, scene);
    root.setEnabled(false);
    const p: Person = { root, anims: {}, playing: null };
    load(spec.url).then(cont => {
        // copie du modèle, avec ses propres os et animations
        const inst = cont.instantiateModelsToScene(n => name + "_" + n, false, { doNotInstantiate: true });
        const model = new TransformNode(name + "Model", scene);
        for (const n of inst.rootNodes) n.parent = model;
        // couleurs : chaque matériau du modèle est remplacé par un matériau simple (comme le mineur),
        // avec la couleur choisie pour ce personnage, ou celle d'origine
        const done = new Map<unknown, StandardMaterial>();
        for (const m of model.getChildMeshes()) {
            m.isPickable = false;
            m.alwaysSelectAsActiveMesh = true;
            const src = m.material;
            if (!src) continue;
            if (!done.has(src)) {
                const base = src.name.replace(name + "_", "");
                const c = spec.colors[base] ? Color3.FromHexString(spec.colors[base])
                    : src instanceof PBRMaterial ? src.albedoColor.toGammaSpace() : new Color3(0.5, 0.5, 0.5);
                const s = new StandardMaterial(name + "_mat_" + base, scene);
                s.diffuseColor = c.scale(0.6); s.ambientColor = c; s.specularColor = new Color3(0.03, 0.03, 0.03);
                done.set(src, s);
            }
            m.material = done.get(src)!;
            // sous la casquette d'officier, les cheveux sont cachés (ils dépassaient de 7 cm au-dessus de la calotte)
            if (spec.hat === "kgb" && src.name.endsWith("Hair")) m.isVisible = false;
            // le modèle du mineur porte déjà un casque, et la chevelure de Nadia dépasse du fichu : on les cache sous la coiffe
            if (spec.hat === "cap" && m.name.includes("_Head") && src.name.endsWith("Worker_Yellow")) m.isVisible = false;
            if (spec.hat === "scarf" && src.name.endsWith("Hair_Blond")) m.isVisible = false;
        }
        // mise à la taille voulue
        if (!natural.has(spec.url)) {
            model.computeWorldMatrix(true);
            const { min, max } = model.getHierarchyBoundingVectors(true);
            if (max.y - min.y > 0) natural.set(spec.url, max.y - min.y);
        }
        model.scaling.setAll(spec.height / (natural.get(spec.url) ?? spec.height));
        model.parent = root;
        // couvre-chef posé sur l'os de la tête (calculé dans la pose de départ, personnage à l'origine)
        if (spec.hat !== "none") {
            const was = root.position.clone(), ry = root.rotation.y;
            root.position.setAll(0); root.rotation.y = 0;
            root.computeWorldMatrix(true);
            model.getChildTransformNodes(false).forEach(t => t.computeWorldMatrix(true));
            const head = model.getChildTransformNodes(false).find(t => t.name.endsWith("Head"));
            if (head) addHat(name, spec, head);
            if (spec.uniform) addUniform(name, model);
            root.position.copyFrom(was); root.rotation.y = ry;
        }
        for (const g of inst.animationGroups) {
            g.stop();
            for (const ta of g.targetedAnimations) { ta.animation.enableBlending = true; ta.animation.blendingSpeed = 0.1; }
            p.anims[g.name.split("|").pop()!.replace(/^(Female|Man)_/, "")] = g;      // « Female_Walk » → « Walk »
        }
        play(p, "Idle");
    }).catch(e => console.warn("Personnage non chargé :", name, e));
    return p;
}

/** Couvre-chef : casquette du KGB (bleue à bandeau rouge), casquette d'ouvrier, ou fichu noué. */
function addHat(name: string, spec: Spec, head: TransformNode): void {
    const s = spec.height / 1.8;                         // tailles prévues pour un adulte de 1,80 m
    const hp = head.getAbsolutePosition();
    // matériau simple ; « amb » baisse la lumière ambiante (la casquette ne doit pas briller plus que le visage),
    // « spec » donne un reflet (cuir verni de la visière)
    const col = (hex: string, amb = 1, spec = 0) => {
        const m = new StandardMaterial(name + hex, scene), c = Color3.FromHexString(hex);
        m.diffuseColor = c.scale(0.7); m.ambientColor = c.scale(amb); m.specularColor = new Color3(spec, spec, spec); m.specularPower = 48;
        return m;
    };
    const hat = new TransformNode(name + "Hat", scene);
    if (spec.hat === "scarf") {
        /* fichu : une demi-sphère basculée en arrière (le bord passe au-dessus du front et descend sur la nuque),
           une mèche de cheveux juste dessous, et le nœud derrière la tête */
        const dome = (part: string, d: number, tilt: number, hex: string) => {
            const m = MeshBuilder.CreateSphere(name + part, { diameter: d * s, segments: 14, slice: 0.5 }, scene);
            m.material = col(hex); m.material.backFaceCulling = false;
            m.parent = hat; m.position.set(0, 0.08 * s, 0.015 * s); m.rotation.x = -tilt; m.scaling.z = 1.08;
        };
        dome("Scarf", 0.28, 0.72, spec.hatColor ?? "#8a2a22");
        dome("ScarfHair", 0.265, 0.56, "#8a6a3c");
        const knot = MeshBuilder.CreateCylinder(name + "ScarfKnot", { diameterTop: 0.03 * s, diameterBottom: 0.1 * s, height: 0.13 * s, tessellation: 8 }, scene);
        knot.material = col(spec.hatColor ?? "#8a2a22"); knot.parent = hat; knot.position.set(0, -0.05 * s, -0.115 * s); knot.scaling.z = 0.4; knot.rotation.x = 0.2;
    } else if (spec.hat === "kgb") {
        /* casquette d'officier (« furajka ») : bandeau cramoisi, calotte large et plate avec un liseré rouge,
           visière noire vernie inclinée vers le bas, jugulaire noire et cocarde (étoile rouge sur un rond doré) */
        const crown = col(spec.hatColor ?? "#22345e", 0.75), red = col("#7e1714", 0.8), black = col("#0e0d0c", 1, 0.5);
        const band = MeshBuilder.CreateCylinder(name + "CapBand", { diameter: 0.3 * s, height: 0.055 * s, tessellation: 24 }, scene);
        band.material = red; band.parent = hat; band.position.y = 0.12 * s;
        const top = MeshBuilder.CreateCylinder(name + "CapTop", { diameterTop: 0.37 * s, diameterBottom: 0.3 * s, height: 0.05 * s, tessellation: 24 }, scene);
        top.material = crown; top.parent = hat; top.position.y = 0.17 * s;
        const pipe = MeshBuilder.CreateTorus(name + "CapPipe", { diameter: 0.37 * s, thickness: 0.012 * s, tessellation: 24 }, scene);
        pipe.material = red; pipe.parent = hat; pipe.position.y = 0.195 * s;
        // visière : un demi-disque aplati, devant, penché vers le bas
        const visor = MeshBuilder.CreateCylinder(name + "Visor", { diameter: 0.28 * s, height: 0.012 * s, tessellation: 24, arc: 0.5 }, scene);
        visor.material = black; visor.parent = hat; visor.position.set(0, 0.095 * s, 0.1 * s);
        visor.rotation.set(0.35, Math.PI, 0);
        const strap = MeshBuilder.CreateBox(name + "Strap", { width: 0.24 * s, height: 0.012 * s, depth: 0.01 * s }, scene);
        strap.material = black; strap.parent = hat; strap.position.set(0, 0.11 * s, 0.15 * s);
        const badge = MeshBuilder.CreateCylinder(name + "Badge", { diameter: 0.045 * s, height: 0.008 * s, tessellation: 12 }, scene);
        badge.material = col("#c9a23a", 0.9); badge.parent = hat; badge.position.set(0, 0.125 * s, 0.152 * s); badge.rotation.x = Math.PI / 2;
        const star = MeshBuilder.CreateCylinder(name + "Star", { diameter: 0.03 * s, height: 0.01 * s, tessellation: 5 }, scene);
        star.material = col("#b0201a", 1); star.parent = hat; star.position.set(0, 0.125 * s, 0.157 * s); star.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    } else {
        /* casquette d'ouvrier (« kepka ») : bandeau au-dessus des sourcils, calotte ronde aplatie, courte visière.
           (hauteurs mesurées depuis l'os de la tête : haut des yeux à 12 cm, sommet des cheveux à 24 cm) */
        const cloth = col(spec.hatColor ?? "#2a2622");
        const band = MeshBuilder.CreateCylinder(name + "CapBand", { diameter: 0.225 * s, height: 0.045 * s, tessellation: 20 }, scene);
        band.material = cloth; band.parent = hat; band.position.set(0, 0.17 * s, 0.018 * s); band.scaling.z = 1.12;
        const top = MeshBuilder.CreateSphere(name + "CapTop", { diameter: 0.29 * s, segments: 12 }, scene);
        top.material = cloth; top.parent = hat; top.position.set(0, 0.215 * s, 0.018 * s); top.scaling.set(1, 0.42, 1.08); top.rotation.x = 0.08;
        const visor = MeshBuilder.CreateCylinder(name + "Visor", { diameter: 0.2 * s, height: 0.012 * s, tessellation: 20, arc: 0.5 }, scene);
        visor.material = col("#141210"); visor.parent = hat; visor.position.set(0, 0.163 * s, 0.11 * s); visor.rotation.set(0.15, Math.PI, 0);
    }
    for (const m of hat.getChildMeshes()) m.isPickable = false;
    hat.position.copyFrom(hp);
    // la casquette d'officier se porte haut : sinon la visière tombait sur les yeux et le crâne dépassait de la calotte
    if (spec.hat === "kgb") hat.position.y += 0.065 * s;
    hat.setParent(head);                                  // garde sa place dans le monde, puis suit la tête
}

/** Équipement de garde : ceinturon de cuir à boucle, baudrier en travers de la poitrine, pattes d'épaule rouges.
    Les pièces sont mesurées sur le corps (pose de départ) puis accrochées aux os : elles suivent la marche. */
function addUniform(name: string, model: TransformNode): void {
    const nodes = model.getChildTransformNodes(false);
    const bone = (n: string) => nodes.find(t => t.name.endsWith("_" + n) || t.name.endsWith(n));
    const body = model.getChildMeshes().find(m => m.name.includes("Suit_Body"));
    const abd = bone("Abdomen"), chest = bone("Chest");
    if (!body || !abd || !chest) return;
    body.computeWorldMatrix(true); body.refreshBoundingInfo({ applySkeleton: true });
    const bb = body.getBoundingInfo().boundingBox;
    const w = bb.maximumWorld.x - bb.minimumWorld.x, d = bb.maximumWorld.z - bb.minimumWorld.z;
    const leather = new StandardMaterial(name + "Leather", scene);
    leather.diffuseColor = Color3.FromHexString("#3a2416"); leather.ambientColor = Color3.FromHexString("#4a3020"); leather.specularColor = new Color3(0.15, 0.12, 0.1);
    const brass = new StandardMaterial(name + "Brass", scene);
    brass.diffuseColor = Color3.FromHexString("#a8842e"); brass.ambientColor = Color3.FromHexString("#8a6a24"); brass.specularColor = new Color3(0.4, 0.35, 0.2);
    const red = new StandardMaterial(name + "Boards", scene);
    red.diffuseColor = Color3.FromHexString("#6e1612"); red.ambientColor = Color3.FromHexString("#7e1a14"); red.specularColor = Color3.Black();
    const a = abd.getAbsolutePosition(), c = chest.getAbsolutePosition();
    // ceinturon : un anneau aplati autour de la taille, un peu plus large que le corps
    const belt = MeshBuilder.CreateTorus(name + "Belt", { diameter: 1, thickness: 0.07, tessellation: 24 }, scene);
    belt.material = leather; belt.position.set(a.x, a.y + 0.02, a.z); belt.scaling.set(w * 0.5, 0.6, d * 0.95);
    const buckle = MeshBuilder.CreateBox(name + "Buckle", { width: 0.07, height: 0.06, depth: 0.02 }, scene);
    buckle.material = brass; buckle.position.set(a.x, a.y + 0.02, a.z + d * 0.48);
    // baudrier : de l'épaule droite à la hanche gauche, sur la poitrine
    const strap = MeshBuilder.CreateBox(name + "Baldric", { width: 0.045, height: (c.y - a.y) * 2.1, depth: 0.012 }, scene);
    strap.material = leather; strap.position.set(c.x, (a.y + c.y) / 2 + 0.06, c.z + d * 0.47); strap.rotation.z = 0.5;
    for (const p of [belt, buckle, strap]) { p.isPickable = false; p.setParent(p === belt || p === buckle ? abd : chest); }
    // pattes d'épaule
    for (const side of ["L", "R"]) {
        const sh = bone("Shoulder." + side);
        if (!sh) continue;
        const sp = sh.getAbsolutePosition();
        const board = MeshBuilder.CreateBox(name + "Board" + side, { width: 0.13, height: 0.015, depth: 0.06 }, scene);
        board.material = red; board.isPickable = false;
        board.position.set(sp.x + (sp.x > a.x ? 0.06 : -0.06), sp.y + 0.05, sp.z);
        board.setParent(sh);
    }
}

/** Joue une animation en boucle (Walk, Idle…), avec une vitesse ; ne relance pas celle qui joue déjà. */
export function play(p: Person, name: string, speed = 1): void {
    const g = p.anims[name] ?? p.anims["Idle"];
    if (!g) return;
    if (p.playing === g) { g.speedRatio = speed; return; }
    p.playing?.stop();
    g.start(true, speed);
    p.playing = g;
}

/** Comme placePerson, mais en jouant l'animation demandée (« Wave » pour applaudir, « Interact » pour remettre la médaille…). */
export function posePerson(p: Person, x: number, y: number, z: number, ry: number, anim: string, speed = 1): void {
    p.root.setEnabled(true);
    p.root.position.set(x, y, z);
    p.root.rotation.y = ry;
    play(p, anim, speed);
}
/** Place un personnage en (x, y, z), tourné vers ry ; « walking » : il marche, sinon il attend. */
export function placePerson(p: Person, on: boolean, x = 0, y = 0, z = 0, ry = 0, walking = false): void {
    p.root.setEnabled(on);
    if (!on) return;
    p.root.position.set(x, y, z);
    p.root.rotation.y = ry;
    play(p, walking ? "Walk" : "Idle", walking ? 1.1 : 1);
}

/* ---------- la distribution ---------- */
/** L'inspecteur du Parti : manteau gris, casquette du KGB, et l'agent qui l'accompagne (manteau militaire). */
export const inspectorP = person("inspectorP", { url: officerUrl, height: 1.85, hat: "kgb", hatColor: "#22345e",
    colors: { Suit: "#4a4e56", Tie: "#2a2a2a", White: "#cfcabd", Black: "#151311" } });
export const guardP = person("guardP", { url: officerUrl, height: 1.88, hat: "kgb", hatColor: "#22345e", uniform: true,
    colors: { Suit: "#4a5238", Tie: "#2e3424", White: "#3c4430", Black: "#151311" } });
/** Sérioja (l'homme du réseau) et la famille du contremaître. */
export const seriozhaP = person("seriozhaP", { url: minerUrl, height: 1.8, hat: "cap",
    colors: { Worker_Vest: "#2c2a26", Worker_Yellow: "#2a2622", Brown: "#3a3128" } });
export const nadiaP = person("nadiaP", { url: womanUrl, height: 1.66, hat: "scarf", hatColor: "#5e2620",
    colors: { Orange: "#4a3a5a", White: "#d9d0bd", Grey: "#3a3440" } });
export const machaP = person("machaP", { url: womanUrl, height: 1.2, hat: "scarf", hatColor: "#b8862a",
    colors: { Orange: "#7a4a30", White: "#d9d0bd", Grey: "#5a4630" } });
export const michaP = person("michaP", { url: minerUrl, height: 1.02, hat: "cap",
    colors: { Worker_Vest: "#3a4a3a", Worker_Yellow: "#2a2622", Moustache: "#c49a80" } });

/** Ouvrier de la brigade de choc (scene/Brigade.ts) : le modèle du mineur, en bleu de travail et casquette,
    avec une couleur de veste un peu différente pour chacun. */
/** Personnage officiel pour la fin « Goulag » (juges du tribunal, gardes du camp) : le modèle de l'officier,
    avec la couleur de vareuse et la casquette choisies. */
export function makeOfficial(name: string, suit: string, hatColor = "#22345e", uniform = false): Person {
    return person(name, { url: officerUrl, height: 1.84, hat: "kgb", hatColor, uniform,
        colors: { Suit: suit, Tie: "#2a2a2a", White: "#cfcabd", Black: "#151311" } });
}
/** Détenu du camp (fin « Goulag ») : le modèle du mineur, en vêtements gris et casquette sombre. */
export function makePrisoner(i: number): Person {
    return person("prisonerP" + i, { url: minerUrl, height: 1.72 + (i % 3) * 0.04, hat: "cap", hatColor: "#2a2826",
        colors: { Worker_Vest: "#4a4a48", Worker_Yellow: "#3a3936", Brown: "#33302c" } });
}
const WORKER_VESTS = ["#4a5a6a", "#5a4a3a", "#3e5a44"];
export function makeWorker(i: number): Person {
    return person("workerP" + i, { url: minerUrl, height: 1.74 + (i % 2) * 0.06, hat: "cap", hatColor: "#2a2622",
        colors: { Worker_Vest: WORKER_VESTS[i % 3], Worker_Yellow: "#6a6050" } });
}
