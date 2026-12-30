import { AnimationGroup, Color3, LoadAssetContainerAsync, Material, PBRMaterial, StandardMaterial, TransformNode, Vector3 } from "@babylonjs/core";
import "@babylonjs/loaders/glTF";   // enregistre le chargeur .glb / .gltf auprès de Babylon
import { scene } from "./MineScene.ts";
import { ceilingHeight } from "./Cave.ts";

/* Modèle GLB importé et animé (Quaternius, licence CC0, via poly.pizza) :
   - Bat.glb : chauve-souris, animation « Bat_Flying » jouée en boucle.
   (Rat.glb, le rat animé, est chargé dans scene/Rats.ts, avec toStandard ci-dessous.)
   Le contremaître est seul dans la mine : aucun autre personnage n'est ajouté.
   Le suffixe « ?inline » demande à Vite d'intégrer le fichier dans le code sous forme de data URL (base64) :
   ainsi le build fonctionne aussi en ouvrant index.html directement (file://), sans serveur. */
import batUrl from "../assets/models/Bat.glb?inline";

/** Les matériaux PBR des GLB sont convertis en StandardMaterial pour être éclairés comme le reste de la mine
    (lumière ambiante de la scène + les deux lampes). Les couleurs glTF sont linéaires : on les repasse en gamma.
    « lift » remonte les couleurs trop sombres pour qu'on les devine dans la pénombre. */
export function toStandard(mats: Material[], lift = 0): Map<Material, StandardMaterial> {
    const out = new Map<Material, StandardMaterial>();
    for (const m of mats) {
        const base = m instanceof PBRMaterial ? m.albedoColor.toGammaSpace() : new Color3(0.5, 0.5, 0.5);
        const c = new Color3(Math.max(base.r, lift), Math.max(base.g, lift), Math.max(base.b, lift));
        const s = new StandardMaterial("glb_" + m.name, scene);
        s.diffuseColor = c;
        s.ambientColor = c.scale(0.9);
        s.specularColor = new Color3(0.05, 0.05, 0.05);
        out.set(m, s);
    }
    return out;
}

/** Remet un modèle importé à la bonne taille : « size » est l'envergure (axe x) ou la hauteur (axe y) voulue en mètres. */
function fitSize(root: TransformNode, size: number, axis: "x" | "y"): void {
    root.computeWorldMatrix(true);
    const { min, max } = root.getHierarchyBoundingVectors(true);
    const cur = axis === "x" ? max.x - min.x : max.y - min.y;
    if (cur > 0) root.scaling.scaleInPlace(size / cur);
}

/** Arrête toutes les animations d'un modèle et joue en boucle celle qui s'appelle « name »
    (les noms ressemblent à « BatArmature|Bat_Flying_bat0 » : « |name », suivi ou non du suffixe de la copie). */
function playLoop(groups: AnimationGroup[], name: string, speed = 1): AnimationGroup | undefined {
    for (const g of groups) g.stop();
    const g = groups.find(a => new RegExp("\\|" + name + "(_bat\\d+)?$").test(a.name));
    g?.start(true, speed);
    return g;
}

/* ---------- chauves-souris ---------- */
interface Bat { node: TransformNode; cx: number; cz: number; r: number; speed: number; phase: number; y: number }
const bats: Bat[] = [];
/** Cercles de vol : deux au-dessus de la galerie principale, une au fond (visible de loin depuis le quai). */
const BAT_PATHS = [
    { cx: -13, cz: 4.5, r: 3.2, speed: 0.9 },
    { cx: -13, cz: 4.5, r: 2.4, speed: -1.1 },
    { cx: -21, cz: 6.0, r: 2.6, speed: 1.0 },
    { cx: -29, cz: 4.0, r: 3.0, speed: -0.8 },
];

async function loadBats(): Promise<void> {
    const cont = await LoadAssetContainerAsync(batUrl, scene, { pluginExtension: ".glb" });
    // couleurs d'origine très sombres : on les éclaircit un peu
    const mats = toStandard(cont.materials, 0.09);
    for (const m of cont.meshes) if (m.material && mats.has(m.material)) m.material = mats.get(m.material)!;
    BAT_PATHS.forEach((p, i) => {
        // chaque chauve-souris est une copie du conteneur, avec ses propres animations
        const inst = cont.instantiateModelsToScene(n => n + "_bat" + i, false, { doNotInstantiate: true });
        const node = new TransformNode("bat" + i, scene);
        for (const r of inst.rootNodes) r.parent = node;
        fitSize(node, 0.55, "x");
        for (const m of node.getChildMeshes()) { m.isPickable = false; m.alwaysSelectAsActiveMesh = true; }
        playLoop(inst.animationGroups, "Bat_Flying", 1.4 + i * 0.15);
        const y = Math.min(ceilingHeight(p.cx, p.cz) - 0.9, 4.6);
        bats.push({ node, ...p, phase: i * 1.7, y });
    });
}

// chargement en arrière-plan : si le modèle échoue, le jeu continue sans lui
loadBats().catch(e => console.warn("Chauves-souris non chargées :", e));

const tmp = new Vector3();
/** Appelé à chaque image : vol en cercle des chauves-souris (t = temps écoulé en secondes). */
export function updateModels(_dt: number, t: number): void {
    for (const b of bats) {
        const a = t * b.speed + b.phase;
        // cercle légèrement écrasé + petite ondulation verticale
        tmp.set(b.cx + Math.cos(a) * b.r, b.y + Math.sin(a * 2.3) * 0.25, b.cz + Math.sin(a) * b.r * 0.75);
        b.node.position.copyFrom(tmp);
        // orientation : on regarde dans le sens de la tangente au cercle
        const dx = -Math.sin(a) * b.r * Math.sign(b.speed), dz = Math.cos(a) * b.r * 0.75 * Math.sign(b.speed);
        b.node.rotation.y = Math.atan2(dx, dz);
    }
}
