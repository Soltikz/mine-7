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
    if (!cache.has(url)) cache.set(url, LoadAssetContainerAsync(url, scene, { pluginExtension: ".glb" }));
    return cache.get(url)!;
}

type Hat = "kgb" | "cap" | "scarf" | "none";
interface Spec { url: string; height: number; colors: Record<string, string>; hat: Hat; hatColor?: string }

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
        }
        // mise à la taille voulue
        model.computeWorldMatrix(true);
        const { min, max } = model.getHierarchyBoundingVectors(true);
        if (max.y - min.y > 0) model.scaling.setAll(spec.height / (max.y - min.y));
        model.parent = root;
        // couvre-chef posé sur l'os de la tête (calculé dans la pose de départ, personnage à l'origine)
        if (spec.hat !== "none") {
            const was = root.position.clone(), ry = root.rotation.y;
            root.position.setAll(0); root.rotation.y = 0;
            root.computeWorldMatrix(true);
            model.getChildTransformNodes(false).forEach(t => t.computeWorldMatrix(true));
            const head = model.getChildTransformNodes(false).find(t => t.name.endsWith("Head"));
            if (head) addHat(name, spec, head);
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
    const col = (hex: string) => { const m = new StandardMaterial(name + hex, scene); m.diffuseColor = Color3.FromHexString(hex).scale(0.7); m.ambientColor = Color3.FromHexString(hex); m.specularColor = Color3.Black(); return m; };
    const hat = new TransformNode(name + "Hat", scene);
    if (spec.hat === "scarf") {
        const sc = MeshBuilder.CreateSphere(name + "Scarf", { diameter: 0.3 * s, segments: 12, slice: 0.55 }, scene);
        sc.material = col(spec.hatColor ?? "#8a2a22"); sc.parent = hat; sc.position.y = 0.05 * s;
        sc.scaling.set(1.05, 1, 1.12);
    } else {
        const top = MeshBuilder.CreateCylinder(name + "CapTop", { diameterTop: 0.36 * s, diameterBottom: 0.3 * s, height: 0.1 * s, tessellation: 14 }, scene);
        top.material = col(spec.hatColor ?? "#2a2622"); top.parent = hat; top.position.y = 0.17 * s;
        if (spec.hat === "kgb") {
            const band = MeshBuilder.CreateCylinder(name + "CapBand", { diameter: 0.31 * s, height: 0.05 * s, tessellation: 14 }, scene);
            band.material = col("#a32018"); band.parent = hat; band.position.y = 0.11 * s;
        }
        const visor = MeshBuilder.CreateBox(name + "Visor", { width: 0.22 * s, height: 0.02 * s, depth: 0.12 * s }, scene);
        visor.material = col("#141210"); visor.parent = hat; visor.position.set(0, 0.1 * s, 0.17 * s);
    }
    for (const m of hat.getChildMeshes()) m.isPickable = false;
    hat.position.copyFrom(hp);
    hat.setParent(head);                                  // garde sa place dans le monde, puis suit la tête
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
export const inspectorP = person("inspectorP", { url: officerUrl, height: 1.85, hat: "kgb", hatColor: "#1f3a7a",
    colors: { Suit: "#4a4e56", Tie: "#2a2a2a", White: "#cfcabd", Black: "#151311" } });
export const guardP = person("guardP", { url: officerUrl, height: 1.88, hat: "kgb", hatColor: "#1f3a7a",
    colors: { Suit: "#46503a", Tie: "#46503a", White: "#3a4230", Black: "#151311" } });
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
export function makeOfficial(name: string, suit: string, hatColor = "#1f3a7a"): Person {
    return person(name, { url: officerUrl, height: 1.84, hat: "kgb", hatColor,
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
