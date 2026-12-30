import { Color3, Color4, DynamicTexture, ParticleSystem, PointLight, StandardMaterial, TransformNode, Vector3, type Mesh } from "@babylonjs/core";
import { glow, scene } from "./MineScene.ts";
import { box, cyl, darkIronMat, dotTex, mat, woodDarkMat, woodMat } from "./EnvironmentBuilder.ts";
import { goldStar, painted, setMood } from "./EndingSets.ts";

/* La pièce des dernières scènes, habillée de trois façons :
   - « home » (fin « Héros ») : l'appartement de la famille le soir de la cérémonie : papier peint vert, tapis au mur,
     samovar, poste de radio, la table avec la nappe des grands jours et quatre assiettes, la médaille au milieu,
     la lampe chaude au-dessus, la neige derrière la fenêtre ;
   - « bitter » (fin « Héros », famille perdue) : le même appartement, mais froid : une seule assiette, la médaille,
     une lumière bleutée et faible ;
   - « vienna » (fin « Évasion », seul) : une chambre meublée à Vienne : papier peint beige, une petite table de bois,
     une lampe de bureau, la photo de famille, la pile de lettres revenues tamponnées « INCONNU », la pluie à la fenêtre.
   Ending.ts place le mineur, la famille et la caméra. */

/** Centre de la pièce dans la scène. La fenêtre est au fond (z = +2,5), la porte sur le mur de gauche (x = -3). */
export const ROOM = new Vector3(420, 0, 0);
/** Le milieu de la table (sur le plateau). */
export const TABLE = ROOM.add(new Vector3(0, 0.79, 0.3));
/** La porte (côté intérieur), par où le héros rentre chez lui. */
export const DOOR = ROOM.add(new Vector3(-2.7, 0, -0.9));

type Mode = "home" | "bitter" | "vienna";
const room = new TransformNode("roomSet", scene);
room.position.copyFrom(ROOM);
/** Les objets propres à chaque habillage (allumés selon le mode). */
const only: Record<Mode, TransformNode> = { home: group("roomHome"), bitter: group("roomBitter"), vienna: group("roomVienna") };
const shared = group("roomSoviet");               // ce qui est commun à « home » et « bitter » (l'appartement)
function group(name: string): TransformNode { const g = new TransformNode(name, scene); g.parent = room; return g; }

/** Papier peint : un motif de petits losanges sur une couleur de fond. */
function wallpaper(name: string, base: string, ink: string): StandardMaterial {
    const t = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
    const c = t.getContext() as CanvasRenderingContext2D;
    c.fillStyle = base; c.fillRect(0, 0, 256, 256);
    c.fillStyle = ink;
    for (let y = 0; y < 256; y += 32) for (let x = (y / 32) % 2 ? 16 : 0; x < 256; x += 32) {
        c.beginPath(); c.moveTo(x, y + 6); c.lineTo(x + 5, y + 12); c.lineTo(x, y + 18); c.lineTo(x - 5, y + 12); c.closePath(); c.fill();
    }
    t.update();
    t.uScale = 4; t.vScale = 2;
    const m = mat(name, "#ffffff", { spec: 0 });
    m.diffuseTexture = t;
    return m;
}
const walls: Record<"soviet" | "vienna", StandardMaterial> = {
    soviet: wallpaper("roomPaperSov", "#4d6650", "#5c7a5e"),
    vienna: wallpaper("roomPaperVie", "#b3a184", "#c2b194"),
};
const wallMeshes: Mesh[] = [];
let lamp: PointLight, deskLamp: PointLight;
const plates: TransformNode[] = [];
const medal = new TransformNode("roomMedal", scene);
{
    box("rFloor", 6, 0.1, 5, mat("roomFloor", "#5a3c24", { spec: 0.1 }), 0, -0.05, 0, room);
    box("rCeil", 6, 0.1, 5, mat("roomCeil", "#d8d0bc", { spec: 0 }), 0, 3.0, 0, room);
    // murs : celui du fond a une fenêtre (on le construit autour de l'ouverture, 1,4 × 1,4 m)
    const W = (n: string, w: number, h: number, d: number, x: number, y: number, z: number) => wallMeshes.push(box(n, w, h, d, walls.soviet, x, y, z, room));
    W("rWallF", 6, 3, 0.1, 0, 1.5, -2.5);
    W("rWallL", 0.1, 3, 5, -3, 1.5, 0);
    W("rWallR", 0.1, 3, 5, 3, 1.5, 0);
    W("rWallB1", 2.3, 3, 0.1, -1.85, 1.5, 2.5); W("rWallB2", 2.3, 3, 0.1, 1.85, 1.5, 2.5);
    W("rWallB3", 1.4, 0.9, 0.1, 0, 0.45, 2.5); W("rWallB4", 1.4, 0.7, 0.1, 0, 2.65, 2.5);
    box("rSkirting", 6, 0.12, 0.04, woodDarkMat, 0, 0.06, 2.44, room);
    // la fenêtre : cadre, croisillon, et la nuit derrière
    const frame = mat("roomFrame", "#e8e2d0", {});
    for (const [w, h, x, y] of [[1.5, 0.08, 0, 2.3], [1.5, 0.08, 0, 0.9], [0.08, 1.4, -0.72, 1.6], [0.08, 1.4, 0.72, 1.6], [0.05, 1.4, 0, 1.6], [1.4, 0.05, 0, 1.6]]) box("rWinFrame", w, h, 0.08, frame, x, y, 2.48, room);
    box("rNight", 3, 2.4, 0.05, mat("roomNight", "#0c1424", { emissive: new Color3(0.05, 0.08, 0.16) }), 0, 1.6, 3.6, room);
    // la porte, sur le mur de gauche
    box("rDoor", 0.06, 2.1, 0.95, woodDarkMat, -2.96, 1.05, -0.9, room);
    cyl("rKnob", 0.06, 0.05, mat("roomBrass", "#b8923a", { spec: 0.5 }), -2.9, 1.0, -0.55, room, 8).rotation.z = Math.PI / 2;
    // la table et ses pieds
    box("rTable", 1.6, 0.06, 1.0, woodMat, 0, 0.76, 0.3, room);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box("rLeg", 0.06, 0.74, 0.06, woodMat, sx * 0.72, 0.37, 0.3 + sz * 0.42, room);
    // la lampe au-dessus de la table, et sa lumière
    cyl("rCord", 0.02, 1.0, darkIronMat, 0, 2.5, 0.3, room, 4);
    const shade = cyl("rShade", 0.55, 0.22, mat("roomShade", "#c8a060", { emissive: new Color3(0.12, 0.08, 0.03) }), 0, 1.95, 0.3, room, 14);
    glow.addExcludedMesh(shade);                            // (sans halo : il éblouissait tout le plan)
    lamp = new PointLight("roomLamp", ROOM.add(new Vector3(0, 1.8, 0.3)), scene);
    lamp.range = 9; lamp.renderPriority = 10;

    /* -- l'appartement (« home » et « bitter ») -- */
    // le tapis au mur (motif rouge), le buffet avec le samovar, le poste de radio sur une étagère
    const rug = painted("roomRug", 1.8, 1.2, (c, w, h) => {
        c.fillStyle = "#7a1c18"; c.fillRect(0, 0, w, h);
        c.strokeStyle = "#d8b060"; c.lineWidth = 10; c.strokeRect(14, 14, w - 28, h - 28);
        c.fillStyle = "#1e3a5a";
        for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(w / 2, h / 2, 140 - i * 26, 0, Math.PI * 2); c.fill(); c.fillStyle = i % 2 ? "#1e3a5a" : "#c89a48"; }
    }, 0.15);
    rug.parent = shared; rug.position.set(2.94, 1.7, 0.4); rug.rotation.y = Math.PI / 2;
    box("rSideboard", 0.5, 0.9, 1.4, woodDarkMat, 2.7, 0.45, -1.4, shared);
    const brass = mat("roomSamovar", "#c09040", { spec: 0.7 });
    cyl("rSamovar", 0.32, 0.38, brass, 2.7, 1.1, -1.4, shared, 14);
    cyl("rSamovarTop", 0.18, 0.14, brass, 2.7, 1.36, -1.4, shared, 12);
    box("rShelf", 0.9, 0.04, 0.3, woodDarkMat, -2.2, 1.6, 2.32, shared);
    box("rRadio", 0.5, 0.32, 0.24, mat("roomRadio", "#4a2a16", { spec: 0.3 }), -2.2, 1.78, 2.32, shared);
    // quatre chaises autour de la table
    for (const [x, z, r] of [[-1.05, 0.3, Math.PI / 2], [1.05, 0.3, -Math.PI / 2], [0, -0.45, 0], [0, 1.05, Math.PI]] as const) {
        const ch = new TransformNode("rChair", scene); ch.parent = shared; ch.position.set(x, 0, z); ch.rotation.y = r;
        box("rChairSeat", 0.42, 0.05, 0.42, woodMat, 0, 0.46, 0, ch);
        box("rChairBack", 0.42, 0.5, 0.05, woodMat, 0, 0.72, -0.2, ch);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) box("rChairLeg", 0.04, 0.44, 0.04, woodMat, sx * 0.18, 0.22, sz * 0.18, ch);
    }
    // la nappe des grands jours (« home » seulement) et les assiettes : quatre, ou une seule
    box("rCloth", 1.7, 0.012, 1.1, mat("roomCloth", "#ece4d0", {}), 0, 0.795, 0.3, only.home);
    const china = mat("roomPlate", "#f2eee4", { spec: 0.3 });
    for (const [x, z, g] of [[-0.5, 0.3, only.home], [0.5, 0.3, only.home], [0, -0.05, only.home], [0, 0.65, only.home], [0, -0.05, only.bitter]] as const) {
        const p = new TransformNode("rPlateSet", scene); p.parent = g; p.position.set(x, 0.81, z);
        cyl("rPlate", 0.24, 0.015, china, 0, 0, 0, p, 18);
        plates.push(p);
    }
    // la médaille, posée au milieu de la table
    medal.parent = room; medal.position.set(0.12, 0.81, 0.32);
    box("rMedalRibbon", 0.07, 0.008, 0.06, mat("roomRibbon", "#a01812", {}), 0, 0, -0.06, medal);
    const star = goldStar("rMedalStar", 0.13);                // l'étoile, posée à plat sur la nappe
    star.parent = medal; star.position.set(0, 0.006, 0.03); star.rotation.x = Math.PI / 2;

    /* -- la chambre de Vienne -- */
    // la petite table de bois nu, la lampe de bureau verte, la photo, la pile de lettres revenues
    cyl("rDeskLampFoot", 0.14, 0.03, darkIronMat, -0.55, 0.81, 0.55, only.vienna, 12);
    cyl("rDeskLampArm", 0.025, 0.4, darkIronMat, -0.55, 1.0, 0.55, only.vienna, 6);
    cyl("rDeskLampShade", 0.22, 0.12, mat("roomGreen", "#2e5a3a", { spec: 0.4, emissive: new Color3(0.04, 0.1, 0.05) }), -0.5, 1.2, 0.5, only.vienna, 12);
    deskLamp = new PointLight("roomDeskLamp", ROOM.add(new Vector3(-0.5, 1.1, 0.5)), scene);
    deskLamp.diffuse = new Color3(1, 0.85, 0.6); deskLamp.intensity = 0.9; deskLamp.range = 5; deskLamp.renderPriority = 10;
    // la photo de famille, debout dans son cadre
    const photo = painted("roomPhoto", 0.22, 0.28, (c, w, h) => {
        c.fillStyle = "#6a4a2a"; c.fillRect(0, 0, w, h);
        c.fillStyle = "#d8ccb0"; c.fillRect(30, 30, w - 60, h - 60);
        c.fillStyle = "#3a3028";
        for (const [x, y, r] of [[0.32, 0.5, 46], [0.6, 0.46, 52], [0.45, 0.72, 32], [0.72, 0.74, 30]]) { c.beginPath(); c.arc(w * x, h * y, r, 0, Math.PI * 2); c.fill(); }
    }, 0.2);
    photo.parent = only.vienna; photo.position.set(0.45, 0.94, 0.62); photo.rotation.set(-0.12, Math.PI + 0.3, 0);
    // les lettres : une pile, et une lettre ouverte devant, avec le tampon rouge « INCONNU »
    const paper = mat("roomLetter", "#e6dcc4", {});
    for (let i = 0; i < 7; i++) { const l = box("rLetter", 0.3, 0.008, 0.18, paper, 0.1 + (i % 2) * 0.02, 0.795 + i * 0.009, 0.05 - (i % 3) * 0.01, only.vienna); l.rotation.y = (i * 0.37) % 0.4 - 0.2; }
    const stamp = painted("roomStamp", 0.3, 0.18, (c, w, h) => {
        c.fillStyle = "#e6dcc4"; c.fillRect(0, 0, w, h);
        c.fillStyle = "#3a3028"; c.font = "28px Georgia, serif"; c.fillText("Familie N. — Swerdlowsk", 26, 60); c.fillText("UdSSR", 26, 100);
        c.save(); c.translate(w * 0.62, h * 0.66); c.rotate(-0.2);
        c.strokeStyle = "#b0201a"; c.lineWidth = 8; c.strokeRect(-150, -40, 300, 80);
        c.fillStyle = "#b0201a"; c.font = "bold 54px Impact, 'Arial Black', sans-serif"; c.textAlign = "center"; c.fillText("INCONNU", 0, 20);
        c.restore();
    }, 0.25);
    stamp.parent = only.vienna; stamp.position.set(-0.05, 0.86, -0.08); stamp.rotation.x = Math.PI / 2 - 0.0001;
    // une seule chaise, un manteau au portemanteau
    const ch = new TransformNode("rChairV", scene); ch.parent = only.vienna; ch.position.set(0, 0, -0.45);
    box("rChairSeatV", 0.42, 0.05, 0.42, woodDarkMat, 0, 0.46, 0, ch);
    box("rChairBackV", 0.42, 0.5, 0.05, woodDarkMat, 0, 0.72, -0.2, ch);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box("rChairLegV", 0.04, 0.44, 0.04, woodDarkMat, sx * 0.18, 0.22, sz * 0.18, ch);
    cyl("rHook", 0.05, 1.8, darkIronMat, 2.6, 0.9, 1.9, only.vienna, 6);
    box("rCoat", 0.5, 0.9, 0.2, mat("roomCoat", "#2e2a26", {}), 2.6, 1.25, 1.85, only.vienna);
}
room.getChildMeshes().forEach(m => (m.isPickable = false));
room.setEnabled(false); lamp.setEnabled(false); deskLamp.setEnabled(false);

/** Ce qui tombe derrière la fenêtre : la neige (appartement) ou la pluie (Vienne). */
const outside = new ParticleSystem("roomOutside", 600, scene);
outside.particleTexture = dotTex;
outside.emitter = ROOM.add(new Vector3(0, 3.2, 3.1));
outside.minEmitBox = new Vector3(-1.4, 0, -0.3); outside.maxEmitBox = new Vector3(1.4, 0.2, 0.3);
outside.colorDead = new Color4(1, 1, 1, 0);
outside.minLifeTime = 1; outside.maxLifeTime = 2.5;

/** Allume la pièce dans l'habillage voulu, ou l'éteint (null). */
export function showRoom(mode: Mode | null): void {
    room.setEnabled(mode !== null);
    lamp.setEnabled(mode !== null); deskLamp.setEnabled(mode === "vienna");
    if (!mode) { outside.stop(); outside.reset(); return; }
    shared.setEnabled(mode !== "vienna");
    for (const k of Object.keys(only) as Mode[]) only[k].setEnabled(k === mode);
    medal.setEnabled(mode !== "vienna");
    for (const w of wallMeshes) w.material = mode === "vienna" ? walls.vienna : walls.soviet;
    if (mode === "vienna") {
        // la pluie : de longues gouttes rapides, grises
        outside.color1 = new Color4(0.8, 0.85, 0.95, 0.9); outside.color2 = new Color4(0.7, 0.75, 0.85, 0.7);
        outside.minSize = 0.03; outside.maxSize = 0.05; outside.minScaleY = 4; outside.maxScaleY = 7;
        outside.gravity = new Vector3(0, -14, 0); outside.emitRate = 420;
        lamp.diffuse = new Color3(1, 0.86, 0.66); lamp.intensity = 0.35;
    } else {
        // la neige : de gros flocons lents
        outside.color1 = new Color4(1, 1, 1, 0.9); outside.color2 = new Color4(0.85, 0.9, 1, 0.7);
        outside.minSize = 0.04; outside.maxSize = 0.08; outside.minScaleY = 1; outside.maxScaleY = 1;
        outside.gravity = new Vector3(0.2, -1.2, 0); outside.emitRate = 90;
        // « home » : lumière chaude et forte ; « bitter » : faible et froide
        lamp.diffuse = mode === "home" ? new Color3(1, 0.84, 0.58) : new Color3(0.7, 0.78, 0.95);
        lamp.intensity = mode === "home" ? 1.3 : 0.55;
    }
    outside.start();
    // pièce fermée : pas de brouillard ; lumière ambiante selon l'humeur
    const amb: [number, number, number] = mode === "home" ? [0.5, 0.42, 0.34] : mode === "bitter" ? [0.26, 0.3, 0.38] : [0.34, 0.32, 0.3];
    setMood({ clear: [0.02, 0.02, 0.03], fog: [0.02, 0.02, 0.03], dens: 0.001, amb });
}
