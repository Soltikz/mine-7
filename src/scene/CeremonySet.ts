import { Color3, MeshBuilder, PointLight, SpotLight, TransformNode, Vector3, type Mesh } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, cyl, darkIronMat, mat, woodDarkMat, woodMat } from "./EnvironmentBuilder.ts";
import { makeOfficial, makeWorker, nadiaP, machaP, michaP, placePerson, posePerson, type Person } from "./People.ts";
import { goldStar, painted, setMood } from "./EndingSets.ts";

/* Décor de la fin « Héros » : la remise de la médaille, dans une grande salle d'apparat à Moscou.
   La salle : parquet, murs crème à pilastres, rideau de velours rouge, bannière « СЛАВА ТРУДУ! » (Gloire au travail),
   grande étoile rouge, estrade avec la table du présidium et la tribune, rangées de fauteuils, deux lustres.
   Les figurants : le dignitaire qui remet la médaille, deux membres du présidium, des ouvriers debout qui applaudissent,
   et au premier rang la famille du contremaître (fin « hero ») ou trois chaises vides réservées (fin « hero_bitter »).
   Construit loin de la mine, allumé seulement pendant la cinématique (Ending.ts place la caméra et le mineur). */

/** Centre de la salle dans la scène. */
export const CER = new Vector3(250, 0, 0);
/** Hauteur de l'estrade, et l'endroit où se tient le mineur (au milieu de l'estrade, face à la salle). */
export const STAGE_Y = 0.6;
export const HERO_SPOT = CER.add(new Vector3(0, STAGE_Y, 4.0));

const hall = new TransformNode("ceremonySet", scene);
hall.position.copyFrom(CER);
const lights: (PointLight | SpotLight)[] = [];
const flashes: PointLight[] = [];
let cards: Mesh[] = [];
let medal: TransformNode;
{
    const plaster = mat("cerWall", "#c9b48a", { spec: 0 });
    const pale = mat("cerPilaster", "#e4d4aa", { spec: 0 });
    const parquet = mat("cerFloor", "#6a4528", { spec: 0.15 });
    const velvet = mat("cerVelvet", "#3e0808", { spec: 0.05 });          // velours sombre (sous le projecteur, il ressort rouge vif)
    const gold = mat("cerGold", "#c9a23a", { spec: 0.6, emissive: new Color3(0.18, 0.13, 0.03) });
    // la salle (16 m × 16 m, 7 m de haut)
    box("cFloor", 16, 0.1, 16, parquet, 0, -0.05, 0, hall);
    box("cCeil", 16, 0.1, 16, pale, 0, 7, 0, hall);
    box("cBack", 16, 7, 0.1, plaster, 0, 3.5, 8, hall);
    box("cFront", 16, 7, 0.1, plaster, 0, 3.5, -8, hall);
    for (const s of [-1, 1]) {
        box("cSide", 0.1, 7, 16, plaster, s * 8, 3.5, 0, hall);
        box("cWains", 0.06, 1.1, 16, woodDarkMat, s * 7.94, 0.55, 0, hall);        // lambris en bas des murs
        for (let z = -6; z <= 6; z += 3) box("cPilaster", 0.3, 7, 0.5, pale, s * 7.85, 3.5, z, hall);
    }
    // le rideau de velours : des plis verticaux, un sur deux un peu en retrait
    for (let i = 0; i < 16; i++) box("cCurtain", 0.95, 6.4, 0.18, velvet, -7.2 + i * 0.96, 3.2, 7.7 + (i % 2) * 0.12, hall);
    // la bannière « СЛАВА ТРУДУ! » et la grande étoile
    const banner = painted("cerBanner", 9, 1.3, (c, W, H) => {
        c.fillStyle = "#a01812"; c.fillRect(0, 0, W, H);
        c.strokeStyle = "#e0b43a"; c.lineWidth = 4; c.strokeRect(6, 6, W - 12, H - 12);
        c.fillStyle = "#f0c850"; c.textAlign = "center"; c.font = "bold 50px Impact, 'Arial Black', sans-serif";
        c.fillText("СЛАВА ТРУДУ!", W / 2, H / 2 + 18);
    }, 0.3);
    banner.parent = hall; banner.position.set(0, 5.9, 7.55);
    const star = painted("cerStar", 2.2, 2.2, (c, W, H) => {
        c.fillStyle = "#3a0808"; c.fillRect(0, 0, W, H);              // fond couleur du rideau (pas de transparence)
        const star5 = (r1: number, r2: number) => {
            c.beginPath();
            for (let i = 0; i < 10; i++) { const r = i % 2 ? r2 : r1, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(W / 2 + r * Math.cos(a), H / 2 + 12 + r * Math.sin(a)); }
            c.closePath(); c.fill();
        };
        c.fillStyle = "#e0b43a"; star5(250, 100);
        c.fillStyle = "#b81c14"; star5(225, 88);
    }, 0.35);
    star.parent = hall; star.position.set(0, 3.7, 7.5);
    // deux drapeaux rouges
    for (const s of [-1, 1]) {
        cyl("cFlagPole", 0.07, 4.6, gold, s * 5.6, STAGE_Y + 2.3, 6.6, hall, 6);
        box("cFlag", 0.03, 1.3, 1.1, mat("cerFlag", "#8a1a14", {}), s * 5.6, STAGE_Y + 3.8, 6.05, hall);
    }
    // l'estrade, son liseré rouge et les marches
    box("cStage", 12, STAGE_Y, 4.6, woodDarkMat, 0, STAGE_Y / 2, 5.7, hall);
    box("cStageTrim", 12, 0.12, 0.05, velvet, 0, STAGE_Y - 0.08, 3.38, hall);
    for (let i = 0; i < 2; i++) box("cStep", 2.4, 0.2 * (i + 1), 0.35, woodMat, 0, 0.1 * (i + 1), 3.2 - 0.35 * (1 - i) - 0.17, hall);
    // la table du présidium (nappe rouge) et la tribune, avec une étoile dorée
    box("cTable", 6, 0.85, 0.9, woodMat, 0, STAGE_Y + 0.43, 6.9, hall);
    box("cTableCloth", 6.05, 0.8, 0.03, velvet, 0, STAGE_Y + 0.43, 6.43, hall);
    box("cLectern", 0.8, 1.15, 0.6, woodDarkMat, 3.4, STAGE_Y + 0.58, 4.7, hall);
    cyl("cLecternStar", 0.32, 0.02, gold, 3.4, STAGE_Y + 0.75, 4.39, hall, 5).rotation.x = Math.PI / 2;
    // les fauteuils : 4 rangées de part et d'autre de l'allée centrale
    const seatMat = mat("cerSeat", "#5a1414", { spec: 0.05 });
    for (const z of [-1.2, -2.6, -4.0, -5.4]) for (let x = -5.5; x <= 5.5; x += 1) {
        if (Math.abs(x) < 1) continue;
        box("cSeat", 0.55, 0.12, 0.5, seatMat, x, 0.45, z, hall);
        box("cSeatBack", 0.55, 0.65, 0.08, seatMat, x, 0.82, z - 0.24, hall);
        for (const s of [-1, 1]) box("cArm", 0.06, 0.3, 0.5, woodMat, x + s * 0.3, 0.55, z, hall);
    }
    // au premier rang, les trois places de la famille : un carton « réservé » (seulement si elles restent vides)
    cards = [-1.5, -2.5, -3.5].map(x => {
        const c = painted("cerCard", 0.42, 0.2, (g, W, H) => {
            g.fillStyle = "#efe6cf"; g.fillRect(0, 0, W, H);
            g.fillStyle = "#5a1414"; g.textAlign = "center"; g.font = "bold 60px Georgia, serif"; g.fillText("РЕЗЕРВ", W / 2, H / 2 + 20);
        }, 0.12);
        // posé debout contre le dossier, tourné vers l'estrade (un plan se voit de face côté -z : demi-tour)
        c.parent = hall; c.position.set(x, 0.66, -1.32); c.rotation.set(-0.3, Math.PI, 0);
        return c;
    });
    // deux lustres dorés, avec leurs ampoules et leur lumière
    const bulbMat = mat("cerBulb", "#fff2c0", { emissive: new Color3(1, 0.88, 0.6) });
    for (const z of [-3, 2.5]) {
        cyl("cChainL", 0.03, 1.2, darkIronMat, 0, 6.4, z, hall, 4);
        const ring = MeshBuilder.CreateTorus("cRing", { diameter: 1.6, thickness: 0.07, tessellation: 24 }, scene);
        ring.material = gold; ring.parent = hall; ring.position.set(0, 5.7, z);
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; cyl("cBulb", 0.12, 0.16, bulbMat, Math.cos(a) * 0.8, 5.82, z + Math.sin(a) * 0.8, hall, 8); }
        const l = new PointLight("cerLight", CER.add(new Vector3(0, 5.4, z)), scene);
        l.diffuse = new Color3(1, 0.86, 0.62); l.intensity = 0.9; l.range = 16; l.renderPriority = 10;
        lights.push(l);
    }
    // le projecteur de scène, sur le héros
    const spot = new SpotLight("cerSpot", CER.add(new Vector3(0, 6.6, -3)), new Vector3(0, -0.75, 1).normalize(), 0.7, 2, scene);
    spot.diffuse = new Color3(1, 0.95, 0.82); spot.intensity = 1.5; spot.range = 20; spot.renderPriority = 10;
    lights.push(spot);
    // les flashs des photographes (deux, de part et d'autre du premier rang)
    for (const x of [-3.2, 3.2]) {
        const f = new PointLight("cerFlash", CER.add(new Vector3(x, 2.0, 1.2)), scene);
        f.diffuse = new Color3(0.9, 0.95, 1); f.intensity = 0; f.range = 14; f.renderPriority = 10;
        flashes.push(f);
    }
    // la médaille d'or de Héros du Travail socialiste : une étoile dorée sous un petit ruban rouge
    medal = new TransformNode("cerMedal", scene);
    box("cMedalRibbon", 0.06, 0.05, 0.01, mat("cerRibbon", "#a01812", {}), 0, 0.05, 0, medal);
    const st = goldStar("cMedalStar", 0.1);
    st.parent = medal;
}
hall.getChildMeshes().forEach(m => (m.isPickable = false));
medal.getChildMeshes().forEach(m => (m.isPickable = false));
hall.setEnabled(false); medal.setEnabled(false);
lights.forEach(l => l.setEnabled(false)); flashes.forEach(l => l.setEnabled(false));

/** Le dignitaire qui remet la médaille, le présidium, les ouvriers de la salle. */
const presenter = makeOfficial("cerPresenter", "#26282e", "#22345e");
const presidium = [makeOfficial("cerPres1", "#3a3c42", "#22345e"), makeOfficial("cerPres2", "#3a3c42", "#22345e")];
const crowd = [0, 1, 2, 3, 4, 5].map(i => makeWorker(10 + i));     // (numéros 10 à 15 : ceux de la brigade sont pris)
/** Places des ouvriers dans la salle (debout devant leur fauteuil). */
const CROWD_AT: [number, number][] = [[2.5, -1.2], [4.5, -2.6], [-4.5, -2.6], [1.5, -4.0], [-2.5, -4.0], [3.5, -5.4]];
/** Places de la famille au premier rang. */
const FAMILY_AT: [Person, number][] = [[nadiaP, -1.5], [machaP, -2.5], [michaP, -3.5]];

let bitter = false;
/** Allume (ou éteint) la salle. bitter : la famille n'est pas venue (chaises vides avec leur carton). */
export function showCeremony(on: boolean, isBitter = false): void {
    bitter = isBitter;
    hall.setEnabled(on);
    lights.forEach(l => l.setEnabled(on)); flashes.forEach(l => l.setEnabled(on));
    cards.forEach(c => c.setEnabled(on && bitter));
    if (!on) {
        medal.setEnabled(false);
        for (const p of [presenter, ...presidium, ...crowd, nadiaP, machaP, michaP]) placePerson(p, false);
        return;
    }
    // salle fermée : pas de brouillard, lumière ambiante chaude
    setMood({ clear: [0.05, 0.04, 0.03], fog: [0.1, 0.08, 0.06], dens: 0.002, amb: [0.55, 0.47, 0.38] });
}

/** Où le dignitaire se tient quand il remet la médaille (devant le héros, un peu sur le côté). */
const GIVE = new Vector3(0.55, STAGE_Y, 3.45);
/** La salle à l'instant u (secondes depuis le début de la scène) :
    le dignitaire parle à la tribune, descend vers le héros à « walkAt », lui épingle la médaille à « pinAt » ;
    la salle se lève et applaudit à partir de « clapAt » ; les flashs crépitent aux instants « flashAt ». */
export function updateCeremony(u: number, walkAt: number, pinAt: number, clapAt: number, flashAt: number[]): void {
    const clap = u >= clapAt;
    // le présidium, debout derrière la table ; il applaudit aussi
    presidium.forEach((p, i) => posePerson(p, CER.x + (i ? 1.6 : -1.6), STAGE_Y, CER.z + 7.35, Math.PI, clap ? "Wave" : "Idle", 0.9 + i * 0.15));
    // les ouvriers, debout devant leur fauteuil, tournés vers l'estrade
    // (debout devant leur fauteuil, pas dedans : 0,5 m plus près de l'estrade)
    crowd.forEach((p, i) => posePerson(p, CER.x + CROWD_AT[i][0], 0, CER.z + CROWD_AT[i][1] + 0.5, 0, clap ? "Wave" : "Idle", 0.85 + (i % 3) * 0.12));
    // la famille au premier rang (ou personne)
    for (const [p, x] of FAMILY_AT) {
        if (bitter) placePerson(p, false);
        else posePerson(p, CER.x + x, 0, CER.z - 0.7, 0, clap ? "Wave" : "Idle", 1.1);
    }
    // le dignitaire : à la tribune, puis il vient jusqu'au héros, et lui épingle la médaille
    const lect = new Vector3(3.4, STAGE_Y, 5.25);
    if (u < walkAt) posePerson(presenter, CER.x + lect.x, STAGE_Y, CER.z + lect.z, Math.PI, "Idle");
    else {
        const k = Math.min(1, (u - walkAt) / 2.2), p = Vector3.Lerp(lect, GIVE, k);
        const face = k < 1 ? Math.atan2(GIVE.x - lect.x, GIVE.z - lect.z) : Math.atan2(-GIVE.x, 4.0 - GIVE.z);
        posePerson(presenter, CER.x + p.x, STAGE_Y, CER.z + p.z, face, k < 1 ? "Walk" : u < pinAt + 1.2 && u > pinAt - 0.8 ? "Interact" : "Idle");
    }
    // la médaille, sur la poitrine du héros (qui fait face à la salle)
    medal.setEnabled(u >= pinAt);
    medal.position.set(HERO_SPOT.x - 0.08, HERO_SPOT.y + 1.28, HERO_SPOT.z - 0.19);
    medal.rotation.y = Math.PI;
    // flashs : une lumière blanche très forte qui s'éteint en 0,25 s
    flashes.forEach((f, i) => {
        let k = 0;
        for (const t of flashAt) { const d = u - (t + i * 0.35); if (d >= 0 && d < 0.25) k = Math.max(k, 1 - d / 0.25); }
        f.intensity = 6 * k;
    });
}
