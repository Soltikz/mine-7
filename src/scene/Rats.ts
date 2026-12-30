import { AnimationGroup, Color3, LoadAssetContainerAsync, TransformNode, Vector3 } from "@babylonjs/core";
import "@babylonjs/loaders/glTF";   // enregistre le chargeur .glb auprès de Babylon
import { scene } from "./MineScene.ts";
import { floorHeight } from "./Cave.ts";
import { openInside } from "./Zones.ts";
import { charPos } from "./Character.ts";
import { bus } from "../core/EventBus.ts";
import { nodes } from "./Nodes.ts";
import { squeak } from "../ui/IntroSound.ts";
import { toStandard } from "./Models.ts";
// modèle 3D animé du rat (Quaternius, licence CC0, via poly.pizza) ; « ?inline » l'intègre au code (le build marche sans serveur)
import ratUrl from "../assets/models/Rat.glb?inline";

/* Des rats traversent la galerie de temps en temps, et détalent quand on pioche à côté d'eux.
   Ce n'est que du décor : ils courent d'un point à un autre du sol (animation « Rat_Run »),
   s'arrêtent parfois en chemin pour renifler (animation « Rat_Idle »), puis disparaissent dans l'ombre. */

const LENGTH = 0.7;          // longueur d'un rat, du museau au bout de la queue (en mètres) : un gros rat de mine, bien visible

interface Rat {
    root: TransformNode;
    run: AnimationGroup | undefined; idle: AnimationGroup | undefined;
    from: Vector3; to: Vector3;
    k: number;               // avancement sur le trajet (0 à 1)
    dur: number;             // durée du trajet en secondes
    stopAt: number;          // avancement où il s'arrête pour renifler (> 1 : pas d'arrêt)
    pause: number;           // temps d'arrêt restant
    on: boolean;
}
const rats: Rat[] = [];

/** Cherche l'animation « name » parmi celles d'une copie du modèle (noms du type « RatArmature|Rat_Run_rat2 »). */
const anim = (groups: AnimationGroup[], name: string) => groups.find(g => g.name.includes("|" + name));

/** Charge le modèle et en fait 4 copies, chacune avec ses propres animations, cachées au départ. */
async function loadRats(): Promise<void> {
    const cont = await LoadAssetContainerAsync(ratUrl, scene, { pluginExtension: ".glb" });
    // pelage d'origine presque noir : on l'éclaircit (gris-brun) et on lui donne un léger éclat pour le voir dans l'ombre
    const mats = toStandard(cont.materials, 0.3);
    for (const s of mats.values()) {
        if (s.name.includes("Grey")) s.diffuseColor = new Color3(0.42, 0.36, 0.32);
        s.emissiveColor = s.diffuseColor.scale(0.18);
    }
    for (const m of cont.meshes) if (m.material && mats.has(m.material)) m.material = mats.get(m.material)!;
    for (let i = 0; i < 4; i++) {
        const inst = cont.instantiateModelsToScene(n => n + "_rat" + i, false, { doNotInstantiate: true });
        const root = new TransformNode("rat" + i, scene);
        const body = new TransformNode("ratBody" + i, scene);     // le modèle, remis à la bonne taille, dans le repère du rat
        body.parent = root;
        for (const r of inst.rootNodes) r.parent = body;
        // mise à l'échelle : on mesure la longueur du modèle (axe z) et on la ramène à LENGTH
        body.computeWorldMatrix(true);
        const { min, max } = body.getHierarchyBoundingVectors(true);
        const len = Math.max(max.z - min.z, max.x - min.x);
        if (len > 0) body.scaling.scaleInPlace(LENGTH / len);
        for (const m of root.getChildMeshes()) { m.isPickable = false; m.alwaysSelectAsActiveMesh = true; }
        for (const g of inst.animationGroups) g.stop();
        root.setEnabled(false);
        rats.push({ root, run: anim(inst.animationGroups, "Rat_Run"), idle: anim(inst.animationGroups, "Rat_Idle"),
            from: new Vector3(), to: new Vector3(), k: 0, dur: 1, stopAt: 2, pause: 0, on: false });
    }
}
// chargement en arrière-plan : si le modèle échoue, le jeu continue sans rats
loadRats().catch(e => console.warn("Rats non chargés :", e));

/** Joue en boucle l'animation de course ou d'arrêt du rat. */
function setAnim(r: Rat, running: boolean): void {
    const on = running ? r.run : r.idle, off = running ? r.idle : r.run;
    off?.stop();
    if (on && !on.isPlaying) on.start(true, running ? 1.6 : 1);
}

/** Fait courir un rat libre de « from » dans une direction au hasard, sur environ « len » mètres. Renvoie vrai s'il est parti. */
function run(from: Vector3, len: number): boolean {
    const r = rats.find(x => !x.on);
    if (!r) return false;
    // on essaie quelques directions jusqu'à en trouver une qui reste dans la galerie
    for (let tries = 0; tries < 8; tries++) {
        const a = Math.random() * Math.PI * 2;
        const to = new Vector3(from.x + Math.cos(a) * len, 0, from.z + Math.sin(a) * len);
        const mid = Vector3.Lerp(from, to, 0.5);
        if (!openInside(from.x, from.z) || !openInside(to.x, to.z) || !openInside(mid.x, mid.z)) continue;
        r.from.copyFrom(from); r.to.copyFrom(to);
        r.k = 0; r.dur = len / (2 + Math.random());      // 2 à 3 m/s : ça file, mais on a le temps de le voir
        // une fois sur trois, il s'arrête à mi-chemin pour renifler
        r.stopAt = Math.random() < 0.35 ? 0.4 + Math.random() * 0.2 : 2;
        r.pause = 0;
        r.on = true; r.root.setEnabled(true);
        r.root.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
        setAnim(r, true);
        // il couine en partant : plus fort quand il est près du mineur
        const p = charPos();
        squeak(Math.max(0, 1 - Math.hypot(from.x - p.x, from.z - p.z) / 14));
        return true;
    }
    return false;
}

let nextT = 8;
/** Appelé à chaque image : fait avancer les rats, et en lâche un de temps en temps près du mineur. */
export function updateRats(dt: number, _t: number): void {
    nextT -= dt;
    if (nextT <= 0) {
        nextT = 8 + Math.random() * 12;
        // départ à 3 à 7 m du mineur, pour qu'on le voie passer sans qu'il apparaisse sous ses pieds
        // (plusieurs essais : beaucoup de points tirés au hasard tombent dans la roche)
        const p = charPos();
        for (let i = 0; i < 12; i++) {
            const a = Math.random() * Math.PI * 2, d = 3 + Math.random() * 4;
            if (run(new Vector3(p.x + Math.cos(a) * d, 0, p.z + Math.sin(a) * d), 4 + Math.random() * 4)) break;
        }
    }
    for (const r of rats) {
        if (!r.on) continue;
        // arrêt pour renifler : il reste sur place, puis repart en courant
        if (r.pause > 0) { r.pause -= dt; if (r.pause <= 0) setAnim(r, true); continue; }
        r.k += dt / r.dur;
        if (r.k >= r.stopAt) { r.stopAt = 2; r.pause = 0.7 + Math.random() * 0.6; setAnim(r, false); }
        if (r.k >= 1) { r.on = false; r.root.setEnabled(false); r.run?.stop(); r.idle?.stop(); continue; }
        const x = r.from.x + (r.to.x - r.from.x) * r.k, z = r.from.z + (r.to.z - r.from.z) * r.k;
        r.root.position.set(x, floorHeight(x, z), z);
    }
}

/* Un coup de pioche fait parfois détaler un rat caché près du gisement. */
bus.on("MINED", () => {
    if (Math.random() > 0.2) return;
    const p = charPos();
    let best = -1, bd = 3;
    nodes.forEach((n, i) => { const d = Math.hypot(n.pos.x - p.x, n.pos.z - p.z); if (d < bd) { bd = d; best = i; } });
    if (best >= 0) run(new Vector3(nodes[best].pos.x, 0, nodes[best].pos.z), 6);
});
