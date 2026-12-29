import {
    ArcRotateCamera, Color3, SSAO2RenderingPipeline, Color4, DefaultRenderingPipeline, Engine, GlowLayer, HighlightLayer, PointLight, Scene, SpotLight, Vector3, ImageProcessingConfiguration
} from "@babylonjs/core";

export const canvas = document.getElementById("c") as HTMLCanvasElement;
export const engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: true, antialias: true });
export const scene = new Scene(engine);
scene.clearColor = new Color4(0.02, 0.016, 0.014, 1);
scene.ambientColor = new Color3(0.82, 0.72, 0.62);
scene.fogMode = Scene.FOGMODE_EXP2;
scene.fogDensity = 0.011;
scene.fogColor = new Color3(0.04, 0.03, 0.03);

/* La vue est quasi fixe : seulement quelques degrés de liberté, comme un diorama. */
export const camera = new ArcRotateCamera("cam", -Math.PI / 2, 1.2, 6.5, new Vector3(-1.5, 1.5, -1.2), scene);
camera.lowerBetaLimit = 0.7;
camera.upperBetaLimit = 1.5;
camera.lowerRadiusLimit = 2;
camera.upperRadiusLimit = 9;
camera.panningSensibility = 0;
camera.inputs.removeByType("ArcRotateCameraMouseWheelInput"); // le zoom est géré par FollowCamera
camera.inputs.removeByType("ArcRotateCameraKeyboardMoveInput"); // les flèches déplacent le mineur
// sensibilité de la souris : plus le nombre est grand, plus la caméra tourne lentement
camera.angularSensibilityX = 1500;
camera.angularSensibilityY = 1500;
camera.attachControl(canvas, true);
camera.minZ = 0.1;
camera.fov = 0.95;

/* EXACTEMENT deux lumières actives. */
// 1 — l'ampoule nue au-dessus du bureau
export const bulb = new PointLight("bulb", new Vector3(0.9, 2.7, -2.5), scene);
bulb.diffuse = Color3.FromHexString("#ffaa55");
bulb.specular = Color3.FromHexString("#ffaa55");
bulb.intensity = 2.4;
bulb.range = 17;
// 2 — le gyrophare au-dessus de la porte blindée (éteint au repos)
export const beacon = new SpotLight("beacon", new Vector3(3.0, 4.0, 0.2), new Vector3(0.1, -1, 0.35), 1.5, 2, scene);
beacon.diffuse = Color3.FromHexString("#ff3322");
beacon.specular = Color3.FromHexString("#ff3322");
beacon.intensity = 0;
beacon.range = 11;

export const glow = new GlowLayer("glow", scene, { blurKernelSize: 48 });
glow.intensity = 0.75;
export const highlight = new HighlightLayer("hl", scene);

const pipe = new DefaultRenderingPipeline("pipe", true, scene, [camera]);
pipe.bloomEnabled = true;
pipe.bloomThreshold = 0.75;
pipe.bloomWeight = 0.35;
pipe.imageProcessingEnabled = true;
pipe.imageProcessing.toneMappingEnabled = true;
pipe.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
pipe.imageProcessing.exposure = 1.35;
pipe.imageProcessing.contrast = 1.25;
pipe.imageProcessing.vignetteEnabled = true;
pipe.imageProcessing.vignetteWeight = 2.6;
pipe.imageProcessing.vignetteColor = new Color4(0, 0, 0, 0);
pipe.grainEnabled = true;
pipe.grain.intensity = 7;
pipe.grain.animated = true;

pipe.imageProcessing.colorCurvesEnabled = true;
{
    const cc = pipe.imageProcessing.colorCurves!;
    cc.shadowsHue = 28; cc.shadowsDensity = 35; cc.shadowsSaturation = 20;
    cc.highlightsHue = 40; cc.highlightsDensity = 20; cc.highlightsSaturation = 15;
    cc.globalSaturation = 8;
}
pipe.chromaticAberrationEnabled = true;
pipe.chromaticAberration.aberrationAmount = 2.5;
pipe.sharpenEnabled = true;
pipe.sharpen.edgeAmount = 0.15;
// occlusion ambiante : creuse les recoins, les pieds des objets et les fissures
try {
    const ssao = new SSAO2RenderingPipeline("ssao", scene, { ssaoRatio: 0.5, blurRatio: 1 }, [camera]);
    ssao.radius = 1.6;
    ssao.totalStrength = 1.25;
    ssao.samples = 14;
    ssao.maxZ = 60;
    ssao.expensiveBlur = false;
} catch (e) { console.warn("SSAO indisponible", e); }

window.addEventListener("resize", () => engine.resize());
