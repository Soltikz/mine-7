import { MeshBuilder, TransformNode } from "@babylonjs/core";
import { scene } from "./MineScene.ts";
import { box, brassMat, darkIronMat, EXTR_CART_X, EXTR_X, ironMat, oreMat, RAIL_Z, redMat, mat } from "./EnvironmentBuilder.ts";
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

for (const m of extractor.getChildMeshes()) m.metadata = { act: "extractor" };
extractor.setEnabled(false);

export function updateExtractor(dt: number, t: number): void {
    const on = state.lv.drill > 0;
    extractor.setEnabled(on);
    if (!on) return;
    const k = Math.min(1, state.extractorOre / state.extractorCap);
    heap.scaling.setAll(0.2 + k * 1.2);
    heap.scaling.y = 0.15 + k * 0.7;
    const working = state.extractorOre < state.extractorCap - 0.5;
    drill.rotation.x += dt * (working ? 14 : 0);
    extractor.position.y = working ? Math.sin(t * 40) * 0.006 : 0;
    ledOn.emissiveColor = working ? new Color3(0.1, 1, 0.3) : new Color3(1, 0.6, 0.1);
}
