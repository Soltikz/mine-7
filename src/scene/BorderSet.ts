import { Color3, Color4, HemisphericLight, MeshBuilder, ParticleSystem, PointLight, Quaternion, SpotLight, TransformNode, Vector3, type Mesh } from "@babylonjs/core";
import { glow, scene } from "./MineScene.ts";
import { box, cyl, darkIronMat, dotTex, mat } from "./EnvironmentBuilder.ts";
import { painted, setMood } from "./EndingSets.ts";

/* Décor de la fin « Évasion » : la frontière, dans une forêt de sapins enneigée.
   - la nuit : la clôture de barbelés (coupée à un endroit par les passeurs), la bande de terre labourée où l'on
     verrait les traces de pas, la borne rayée rouge et vert « СССР », le mirador et son projecteur qui balaie la neige
     (une vraie lumière : la tache claire glisse sur le sol), la neige qui tombe ;
   - l'aube : de l'autre côté, une colline d'où l'on voit le soleil se lever (ciel rose, lumière chaude).
   Ending.ts place les personnages (Sérioja et sa lanterne, le mineur, la famille) et la caméra. */

/** Centre du décor dans la scène. La clôture suit l'axe x (z = 0) : on vient de z < 0 (URSS) et on passe vers z > 0. */
export const BOR = new Vector3(330, 0, 0);
/** Sommet de la colline de l'aube (de l'autre côté), où la famille s'arrête pour regarder le soleil. */
export const HILL = BOR.add(new Vector3(0, 2.2, 34));

const set = new TransformNode("borderSet", scene);
set.position.copyFrom(BOR);
let beam: Mesh, sun: Mesh;
let searchlight: SpotLight;
{
    const snow = mat("borSnow", "#d4dbe4", { spec: 0.05 });
    const ground = MeshBuilder.CreateGround("borGround", { width: 220, height: 220 }, scene);
    ground.material = snow; ground.parent = set;
    const post = mat("borPost", "#2e2620", {});
    const wire = mat("borWire", "#262626", { spec: 0.4 });
    // la bande labourée devant la clôture (côté URSS)
    box("borStrip", 90, 0.03, 3.2, mat("borSoil", "#4f4a45", {}), 0, 0.015, -2.6, set);
    // la clôture : poteaux tous les 3 m, cinq fils ; les fils sont coupés entre x = -1,5 et 1,5 (le passage)
    for (let x = -45; x <= 45; x += 3) cyl("borFencePost", 0.14, 2.6, post, x, 1.3, 0, set, 6);
    for (const s of [-1, 1]) {
        const x0 = s * 1.5, x1 = s * 45, mid = (x0 + x1) / 2, len = Math.abs(x1 - x0);
        for (const y of [0.4, 0.9, 1.4, 1.9, 2.4]) cyl("borWire", 0.02, len, wire, mid, y, 0, set, 4).rotation.z = Math.PI / 2;
        // les bouts de fil coupés, rabattus vers le sol
        for (const y of [0.9, 1.4, 1.9]) { const end = cyl("borWireEnd", 0.02, 0.7, wire, s * 1.3, y - 0.25, 0.1, set, 4); end.rotation.set(0.5, 0, s * 0.6); }
    }
    // la borne frontière, rayée rouge et vert, avec la plaque « СССР »
    for (let i = 0; i < 8; i++) cyl("borStone", 0.22, 0.2, mat(i % 2 ? "borGreen" : "borRed", i % 2 ? "#2f5a2e" : "#9e1b14", {}), 2.4, 0.1 + i * 0.2, 0.9, set, 4);
    const plate = painted("borPlate", 0.42, 0.42, (c, W, H) => {
        c.fillStyle = "#9e1b14"; c.fillRect(0, 0, W, H);
        c.fillStyle = "#e0b43a"; c.textAlign = "center"; c.font = "bold 120px Impact, 'Arial Black', sans-serif"; c.fillText("СССР", W / 2, H / 2 + 42);
    }, 0.25);
    plate.parent = set; plate.position.set(2.4, 1.35, 0.76);
    // le mirador, à droite, avec son projecteur
    const tower = new TransformNode("borTower", scene); tower.parent = set; tower.position.set(13, 0, -5);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box("borTowerLeg", 0.18, 6.4, 0.18, post, sx * 1.0, 3.1, sz * 1.0, tower);
    box("borTowerDeck", 2.8, 0.15, 2.8, post, 0, 6.2, 0, tower);
    for (const s of [-1, 1]) { box("borTowerRail", 2.8, 0.9, 0.08, post, 0, 6.7, s * 1.35, tower); box("borTowerRail", 0.08, 0.9, 2.8, post, s * 1.35, 6.7, 0, tower); }
    const roof = MeshBuilder.CreateCylinder("borTowerRoof", { diameterTop: 0, diameterBottom: 4, height: 1.2, tessellation: 4 }, scene);
    roof.material = snow; roof.parent = tower; roof.position.y = 8.3; roof.rotation.y = Math.PI / 4;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box("borTowerPost", 0.1, 1.3, 0.1, post, sx * 1.3, 7.3, sz * 1.3, tower);
    cyl("borLamp", 0.45, 0.5, darkIronMat, -1.1, 7.0, 0, tower, 10);
    // le faisceau visible dans la neige qui tombe (cône très transparent), et la vraie lumière qui éclaire le sol
    const beamMat = mat("borBeam", "#fff6d8", { emissive: new Color3(1, 0.96, 0.8) });
    beamMat.alpha = 0.045; beamMat.disableLighting = true;
    beam = MeshBuilder.CreateCylinder("borBeam", { diameterTop: 0.35, diameterBottom: 3, height: 18, tessellation: 16 }, scene);
    beam.material = beamMat; beam.isPickable = false;
    glow.addExcludedMesh(beam);
    searchlight = new SpotLight("borSearch", BOR.add(new Vector3(11.9, 7.0, -5)), new Vector3(-1, -0.6, 0), 0.32, 4, scene);
    searchlight.diffuse = new Color3(1, 0.97, 0.85); searchlight.intensity = 2.6; searchlight.range = 40; searchlight.renderPriority = 10;
    // des sapins sombres de part et d'autre, et sur la colline
    const pine = mat("borPine", "#1b2820", {});
    for (let i = 0; i < 70; i++) {
        const a = i * 2.39, r = 14 + (i * 41) % 46;
        const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9;
        if (Math.abs(x) < 9 && z > -18 && z < 40) continue;             // le chemin et la colline restent dégagés
        if (z > 28 && x > -40 && x < 15) continue;                       // (et la vue vers le soleil levant)
        const h = 6 + (i % 5);
        const t = MeshBuilder.CreateCylinder("borPineTree", { diameterTop: 0, diameterBottom: 2.2 + (i % 3) * 0.7, height: h, tessellation: 7 }, scene);
        t.material = pine; t.parent = set; t.position.set(x, h / 2, z);
    }
    // la colline de l'aube : une grande bosse de neige, au-delà de la frontière
    const hill = MeshBuilder.CreateSphere("borHill", { diameter: 1, segments: 24 }, scene);
    hill.material = snow; hill.parent = set; hill.scaling.set(70, 4.4, 40); hill.position.set(0, 0, 34);
    // le soleil levant : un disque orange très loin, au ras de l'horizon (pas touché par le brouillard)
    const sunMat = mat("borSun", "#ffb060", { emissive: new Color3(1, 0.62, 0.3) });
    sunMat.disableLighting = true;
    sun = MeshBuilder.CreateDisc("borSun", { radius: 9, tessellation: 32 }, scene);
    sun.material = sunMat; sun.applyFog = false; sun.parent = set; sun.position.set(-20, 10, 150);
}
set.getChildMeshes().forEach(m => (m.isPickable = false));
set.setEnabled(false); beam.setEnabled(false); searchlight.setEnabled(false);
/** La lune (la nuit) ou le soleil levant (l'aube). */
const sky = new HemisphericLight("borSky", new Vector3(0.2, 1, 0.4), scene);
sky.renderPriority = 10; sky.setEnabled(false);
/** La lanterne de Sérioja : une petite flamme et sa lumière orangée (Ending.ts la déplace avec lui). */
export const lantern = new TransformNode("borLantern", scene);
box("borLanternBox", 0.14, 0.2, 0.14, darkIronMat, 0, 0, 0, lantern);
cyl("borLanternFlame", 0.08, 0.12, mat("borFlame", "#ffcf6a", { emissive: new Color3(1, 0.7, 0.3) }), 0, 0, 0, lantern, 8);
const lanternLight = new PointLight("borLanternLight", Vector3.Zero(), scene);
lanternLight.parent = lantern; lanternLight.diffuse = new Color3(1, 0.68, 0.32); lanternLight.intensity = 0.9; lanternLight.range = 7; lanternLight.renderPriority = 10;
lantern.getChildMeshes().forEach(m => (m.isPickable = false));
lantern.setEnabled(false); lanternLight.setEnabled(false);
/** La neige qui tombe (la nuit). */
const snowPs = new ParticleSystem("borSnowfall", 2000, scene);
snowPs.particleTexture = dotTex;
snowPs.emitter = BOR.add(new Vector3(0, 9, -4));
snowPs.minEmitBox = new Vector3(-16, 0, -14); snowPs.maxEmitBox = new Vector3(16, 2, 14);
snowPs.color1 = new Color4(1, 1, 1, 0.8); snowPs.color2 = new Color4(0.8, 0.85, 1, 0.6); snowPs.colorDead = new Color4(1, 1, 1, 0);
snowPs.minSize = 0.04; snowPs.maxSize = 0.1; snowPs.minLifeTime = 4; snowPs.maxLifeTime = 7;
snowPs.emitRate = 380; snowPs.gravity = new Vector3(-0.3, -1.4, 0);
snowPs.minEmitPower = 0.2; snowPs.maxEmitPower = 0.5;

/** Allume la frontière de nuit, à l'aube, ou l'éteint (null). */
export function showBorder(mode: "night" | "dawn" | null): void {
    set.setEnabled(mode !== null);
    const night = mode === "night";
    beam.setEnabled(night); searchlight.setEnabled(night); sky.setEnabled(mode !== null); sun.setEnabled(mode === "dawn");
    if (!night) { lantern.setEnabled(false); lanternLight.setEnabled(false); }
    if (night) {
        // nuit bleue, brouillard sombre ; la lune éclaire à peine
        setMood({ clear: [0.02, 0.03, 0.07], fog: [0.04, 0.06, 0.11], dens: 0.03, amb: [0.2, 0.24, 0.36] });
        sky.diffuse = new Color3(0.4, 0.5, 0.75); sky.groundColor = new Color3(0.08, 0.1, 0.16); sky.intensity = 0.45;
        snowPs.start();
    } else {
        snowPs.stop(); snowPs.reset();
        if (mode === "dawn") {
            // ciel rose et orange, brouillard léger, lumière chaude venue du soleil levant
            setMood({ clear: [0.86, 0.58, 0.46], fog: [0.86, 0.66, 0.56], dens: 0.008, amb: [0.62, 0.5, 0.46] });
            sky.diffuse = new Color3(1, 0.78, 0.6); sky.groundColor = new Color3(0.35, 0.3, 0.38); sky.intensity = 0.9;
        } else setMood(null);
    }
}

/** La nuit, à l'instant u : le projecteur balaie la neige de droite à gauche puis revient ; il passe sur le chemin
    vers « sweepAt » (là où les fugitifs s'immobilisent). Rend la position de la tache de lumière sur le sol. */
export function updateBorder(u: number, sweepAt: number): Vector3 {
    // abscisse visée au sol : un aller-retour lent, qui passe par x = 0 (le passage) à l'instant sweepAt
    const x = 9 * Math.sin((u - sweepAt) * 0.42) - 0.5, z = -4 + 2.5 * Math.cos(u * 0.3);
    const from = searchlight.position, to = BOR.add(new Vector3(x, 0, z));
    const dir = to.subtract(from).normalize();
    searchlight.direction = dir;
    // le cône visible suit la même direction (il part du projecteur et descend vers la tache)
    const len = Vector3.Distance(from, to);
    beam.position = from.add(dir.scale(len / 2 - 0.5));
    beam.scaling.y = len / 18;
    // on tourne le cône pour que son bout étroit (en haut, +y) soit au projecteur et son bout large vers la tache
    const down = new Vector3(0, -1, 0);
    const axis = Vector3.Cross(down, dir), ang = Math.acos(Math.min(1, Vector3.Dot(down, dir)));
    beam.rotationQuaternion = axis.length() > 1e-4 ? Quaternion.RotationAxis(axis.normalize(), ang) : null;
    return to;
}

/** La lanterne de Sérioja, tenue à la main en (x, y, z) ; on = false : éteinte. */
export function placeLantern(on: boolean, x = 0, y = 0, z = 0): void {
    lantern.setEnabled(on); lanternLight.setEnabled(on);
    if (on) lantern.position.set(x, y, z);
}
