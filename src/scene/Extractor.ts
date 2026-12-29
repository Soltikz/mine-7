import { Color4, MeshBuilder, ParticleSystem, TransformNode, Vector3 } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, brassMat, cyl, darkIronMat, dotTex, EXTR_CART_X, EXTR_X, ironMat, oreMat, RAIL_Z, redMat, mat } from "./EnvironmentBuilder.ts";
import { state } from "../core/GameState.ts";
import { Color3 } from "@babylonjs/core";

/* L'extracteur automatique : une foreuse au fond de la mine, une trémie et une goulotte au-dessus du rail. */
export const extractor = new TransformNode("extractor", scene);
extractor.position.set(EXTR_X, 0, RAIL_Z);
const ledOn = mat("extLed", "#33ff66", { emissive: new Color3(0.1, 1, 0.3) });
const parts: TransformNode[] = [];
const add = <T extends TransformNode>(n: T): T => { parts.push(n); return n; };

add(box("extBase", 2.8, 0.5, 2.6, darkIronMat, 0, 0.25, 0, extractor));
add(box("extBody", 2.0, 1.6, 1.8, ironMat, -0.1, 1.3, 0, extractor));
add(box("extBand", 2.1, 0.18, 1.9, redMat, -0.1, 1.9, 0, extractor));
add(box("extRoof", 2.3, 0.14, 2.1, darkIronMat, -0.1, 2.2, 0, extractor));
const drill = new TransformNode("drill", scene);
drill.parent = extractor;
drill.position.set(-1.35, 1.3, 0);
{
    const cone = MeshBuilder.CreateCylinder("drillCone", { diameterTop: 0.05, diameterBottom: 0.9, height: 1.2, tessellation: 10 }, scene);
    cone.material = brassMat;
    cone.rotation.z = Math.PI / 2;
    cone.parent = drill;
    for (let i = 0; i < 4; i++) {
        const t = box("drillTooth", 0.9, 0.06, 0.06, darkIronMat, 0, 0, 0, drill);
        t.rotation.x = (i * Math.PI) / 4;
        t.scaling.y = 0.9;
    }
    add(drill);
}
// trémie et goulotte au-dessus du wagon
add(box("extHopper", 1.2, 0.9, 1.2, darkIronMat, 1.6, 1.9, 0, extractor));
{
    const spout = box("extSpout", 0.5, 1.2, 0.5, ironMat, EXTR_CART_X - EXTR_X, 1.55, 0, extractor);
    add(spout);
    add(box("extSpoutRim", 0.7, 0.1, 0.7, redMat, EXTR_CART_X - EXTR_X, 0.95, 0, extractor));
    add(box("extChuteLink", 1.6, 0.3, 0.5, ironMat, 1.8, 1.3, 0, extractor));
}
const led = MeshBuilder.CreateSphere("extLedMesh", { diameter: 0.18 }, scene);
led.material = ledOn; led.parent = extractor; led.position.set(0.5, 2.0, -0.92);
parts.push(led);
// tas de minerai dans la trémie : grandit avec le stock
const heap = MeshBuilder.CreateIcoSphere("extHeap", { radius: 0.5, subdivisions: 1 }, scene);
heap.material = oreMat; heap.parent = extractor; heap.position.set(1.6, 2.2, 0);
parts.push(heap);

// cheminée d'échappement du moteur, d'où sort la fumée
add(cyl("extStack", 0.22, 1.0, darkIronMat, -0.7, 2.7, 0.5, extractor, 10));

for (const m of extractor.getChildMeshes()) m.metadata = { act: "extractor" };

/* Fumée (système de particules) : grise et légère quand la machine tourne, noire et épaisse quand elle est en panne.
   Les particules montent doucement, grossissent et s'effacent. */
const smoke = new ParticleSystem("extSmoke", 300, scene);
smoke.particleTexture = dotTex;
smoke.emitter = new Vector3(EXTR_X - 0.7, 3.25, RAIL_Z + 0.5);
smoke.minEmitBox = new Vector3(-0.08, 0, -0.08); smoke.maxEmitBox = new Vector3(0.08, 0, 0.08);
smoke.direction1 = new Vector3(-0.25, 1, -0.2); smoke.direction2 = new Vector3(0.3, 1.4, 0.25);
smoke.minEmitPower = 0.35; smoke.maxEmitPower = 0.7;
smoke.minLifeTime = 2.2; smoke.maxLifeTime = 3.6;
smoke.minSize = 0.35; smoke.maxSize = 0.7;
smoke.addSizeGradient(0, 0.4); smoke.addSizeGradient(1, 2.2);       // la fumée s'élargit en montant
smoke.gravity = new Vector3(0, 0.08, 0);
smoke.blendMode = ParticleSystem.BLENDMODE_STANDARD;
smoke.colorDead = new Color4(0, 0, 0, 0);
smoke.emitRate = 0;
smoke.start();
const GREY = [new Color4(0.55, 0.53, 0.5, 0.35), new Color4(0.4, 0.38, 0.36, 0.25)];
const BLACK = [new Color4(0.08, 0.07, 0.07, 0.7), new Color4(0.18, 0.16, 0.15, 0.55)];
extractor.setEnabled(false);

export function updateExtractor(dt: number, t: number): void {
    const on = state.lv.drill > 0;
    extractor.setEnabled(on);
    if (!on) { smoke.emitRate = 0; return; }
    const k = Math.min(1, state.extractorOre / state.extractorCap);
    heap.scaling.setAll(0.2 + k * 1.2);
    heap.scaling.y = 0.15 + k * 0.7;
    const broken = state.machineBroken > 0;           // en panne (gameplay/Accidents.ts)
    const working = !broken && state.extractorOre < state.extractorCap - 0.5;
    // la foreuse pneumatique fait tourner le foret plus vite
    drill.rotation.x += dt * (working ? 14 + 3 * state.lv.drill2 : 0);
    extractor.position.y = working ? Math.sin(t * 40) * 0.006 : 0;
    ledOn.emissiveColor = broken ? new Color3(1, 0.05, 0.05) : working ? new Color3(0.1, 1, 0.3) : new Color3(1, 0.6, 0.1);
    // fumée : noire en panne, grise en marche (plus forte avec la foreuse), rien à l'arrêt
    const [c1, c2] = broken ? BLACK : GREY;
    smoke.color1 = c1; smoke.color2 = c2;
    smoke.emitRate = broken ? 28 : working ? 6 + 2 * state.lv.drill2 : 0;
}
