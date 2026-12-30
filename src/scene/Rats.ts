import { Color3, Mesh, MeshBuilder, TransformNode, Vector3 } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { mat } from "./EnvironmentBuilder.ts";
import { floorHeight } from "./Cave.ts";
import { openInside } from "./Zones.ts";
import { charPos } from "./Character.ts";
import { bus } from "../core/EventBus.ts";
import { nodes } from "./Nodes.ts";
import { squeak } from "../ui/IntroSound.ts";

/* Des rats traversent la galerie de temps en temps, et détalent quand on pioche à côté d'eux.
   Ce n'est que du décor : ils courent d'un point à un autre du sol, puis disparaissent dans l'ombre. */

// pelage gris-brun assez clair, avec un léger éclat : sinon les rats disparaissaient dans l'ombre du sol
const fur = mat("ratFur", "#6e6158", { spec: 0.05, emissive: new Color3(0.07, 0.06, 0.05) });
const pink = mat("ratPink", "#b88a80", { spec: 0.05 });

interface Rat { root: TransformNode; legs: Mesh[]; tail: Mesh; from: Vector3; to: Vector3; k: number; dur: number; on: boolean }
const rats: Rat[] = [];

/** Construit un rat (corps allongé, tête pointue, oreilles, queue rose), caché au départ. */
function buildRat(i: number): Rat {
    const root = new TransformNode("rat" + i, scene);
    const body = MeshBuilder.CreateSphere("ratBody", { diameter: 0.2, segments: 8 }, scene);
    body.scaling.set(0.75, 0.6, 1.4); body.position.y = 0.08; body.material = fur; body.parent = root;
    const head = MeshBuilder.CreateSphere("ratHead", { diameter: 0.11, segments: 6 }, scene);
    head.scaling.set(0.8, 0.75, 1.3); head.position.set(0, 0.09, 0.15); head.material = fur; head.parent = root;
    for (const s of [-1, 1]) {
        const ear = MeshBuilder.CreateDisc("ratEar", { radius: 0.025, tessellation: 8 }, scene);
        ear.position.set(s * 0.03, 0.13, 0.13); ear.material = pink; ear.parent = root;
    }
    const tail = MeshBuilder.CreateCylinder("ratTail", { diameterTop: 0.004, diameterBottom: 0.016, height: 0.24, tessellation: 5 }, scene);
    tail.rotation.x = Math.PI / 2 + 0.25; tail.position.set(0, 0.05, -0.24); tail.material = pink; tail.parent = root;
    const legs: Mesh[] = [];
    for (const [x, z] of [[-0.05, 0.08], [0.05, 0.08], [-0.05, -0.07], [0.05, -0.07]]) {
        const l = MeshBuilder.CreateBox("ratLeg", { width: 0.025, height: 0.06, depth: 0.025 }, scene);
        l.position.set(x, 0.03, z); l.material = pink; l.parent = root; legs.push(l);
    }
    for (const m of root.getChildMeshes()) m.isPickable = false;
    root.scaling.setAll(1.7);            // un gros rat de mine : plus facile à voir
    root.setEnabled(false);
    return { root, legs, tail, from: new Vector3(), to: new Vector3(), k: 0, dur: 1, on: false };
}
for (let i = 0; i < 4; i++) rats.push(buildRat(i));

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
        r.on = true; r.root.setEnabled(true);
        // il couine en partant : plus fort quand il est près du mineur
        const p = charPos();
        squeak(Math.max(0, 1 - Math.hypot(from.x - p.x, from.z - p.z) / 14));
        return true;
    }
    return false;
}

let nextT = 8;
/** Appelé à chaque image : fait avancer les rats, et en lâche un de temps en temps près du mineur. */
export function updateRats(dt: number, t: number): void {
    nextT -= dt;
    if (nextT <= 0) {
        nextT = 8 + Math.random() * 12;
        // départ à 5 à 9 m du mineur, pour qu'on le voie passer sans qu'il apparaisse sous ses pieds
        // (plusieurs essais : beaucoup de points tirés au hasard tombent dans la roche)
        const p = charPos();
        for (let i = 0; i < 12; i++) {
            const a = Math.random() * Math.PI * 2, d = 3 + Math.random() * 4;
            if (run(new Vector3(p.x + Math.cos(a) * d, 0, p.z + Math.sin(a) * d), 4 + Math.random() * 4)) break;
        }
    }
    for (const r of rats) {
        if (!r.on) continue;
        r.k += dt / r.dur;
        if (r.k >= 1) { r.on = false; r.root.setEnabled(false); continue; }
        const x = r.from.x + (r.to.x - r.from.x) * r.k, z = r.from.z + (r.to.z - r.from.z) * r.k;
        r.root.position.set(x, floorHeight(x, z), z);
        r.root.rotation.y = Math.atan2(r.to.x - r.from.x, r.to.z - r.from.z);
        // petites pattes qui trottinent et queue qui fouette
        r.legs.forEach((l, i) => l.position.y = 0.03 + Math.max(0, Math.sin(t * 40 + i * 1.6)) * 0.02);
        r.tail.rotation.y = Math.sin(t * 18) * 0.5;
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
