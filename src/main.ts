import "./style.css";
import { Vector3 } from "@babylonjs/core";
import { addToPack, depositPack, dispatch, recompute, state, takeFromExtractor, tick, toast } from "./core/GameState.ts";
import { currentLetter, updateNarrative } from "./gameplay/NarrativeEngine.ts";
import { updatePlan } from "./gameplay/Plan.ts";
import { repairWagon, updateOpposition, useHideout } from "./gameplay/Opposition.ts";
import { updateInspection } from "./gameplay/Inspection.ts";
import { hideoutId, stoveBurn, stoveId, trapId, updateStoryProps } from "./scene/StoryProps.ts";
import { camera, canvas, engine, highlight, scene } from "./scene/MineScene.ts";
import { bookMesh, letterMesh, miningBurst, RAIL_Z } from "./scene/EnvironmentBuilder.ts";
import { hitNode, nodes, updateNodes, nodeDepleted } from "./scene/Nodes.ts";
import { updateExtractor } from "./scene/Extractor.ts";
import { placeCharge, updateZones } from "./scene/Zones.ts";
import { cartState, cartX, endDrive, nearSeat, startDrive, trainStopped, updateCart } from "./scene/CartController.ts";
import { updateCamera } from "./scene/FollowCamera.ts";
import { alight, charPos, setPackFill, goAct, setActHandler, updateCharacter, type ActKind } from "./scene/Character.ts";
import { setPower, updateLights } from "./scene/LightingFX.ts";
import { updateHUD } from "./ui/HUD.ts";
import { bookOpen, closeBook, openBook } from "./ui/UpgradeModal.ts";
import { closeModal, modalMode, openLetter } from "./ui/LetterModal.ts";
import { endingActive, updateEnding } from "./ui/Ending.ts";
import "./scene/Cave.ts";
import "./scene/Props.ts";
import { updateModels } from "./scene/Models.ts";
import { bootMenu, introActive, updateIntro } from "./ui/Intro.ts";
import { updateTutorial } from "./ui/Tutorial.ts";
import { updateAudio } from "./ui/GameAudio.ts";
import { oreDrop, paper as paperSnd, pickHit } from "./ui/IntroSound.ts";
import { floatAt } from "./ui/FloatText.ts";
import { updateStatusProps } from "./scene/StatusProps.ts";
import { updateMineLife } from "./scene/MineLife.ts";
import { kick } from "./scene/FollowCamera.ts";
import { Color3 } from "@babylonjs/core";

recompute();
// menu principal à chaque lancement (« Nouvelle partie » lance la cinématique qui explique le but du jeu)
bootMenu();

/* le courrier clignote tant qu'il n'est pas lu */
for (const m of [letterMesh, ...letterMesh.getChildMeshes()]) highlight.addMesh(m as never, new Color3(1, 0.8, 0.3));

function pickAct(x: number, y: number): { act: string; point: Vector3 | null; id: number } | null {
    const hit = scene.pick(x, y, m => (!!(m.metadata as { act?: string } | null)?.act || m.name === "floor") && m.isEnabled());
    if (!hit?.hit || !hit.pickedMesh) return null;
    if (hit.pickedMesh.name === "floor") return { act: "floor", point: hit.pickedPoint, id: 0 };
    const md = hit.pickedMesh.metadata as { act: string; id?: number };
    return { act: md.act, point: hit.pickedPoint, id: md.id ?? 0 };
}

function interact(act: string, point: Vector3 | null, id: number): void {
    if (state.ending) return;
    if (act === "cart" && cartState() !== "IDLE_LOADING") { return; }
    if (act === "seat" && state.riding) { toggleRide(); return; }
    if (act === "node" && nodeDepleted(id)) { return; }
    // le mineur doit être assez près ; l'action se déclenche pendant son geste
    goAct(act as ActKind, point, id);
}
setActHandler((k, p, id) => doAct(k, p, id));

/** Monter dans le wagon passager (on conduit alors le convoi avec Z / S) ou en descendre.
    On ne descend qu'à l'arrêt ; ailleurs qu'au quai, le convoi rentre seul. Au quai, la descente est obligatoire avant de tirer le levier. */
function toggleRide(): void {
    if (state.ending) return;
    if (state.riding) {
        if (!trainStopped()) { return; }
        state.riding = false;
        alight();
        endDrive();
        return;
    }
    if (!trainStopped()) { return; }
    const p = charPos();
    if (!nearSeat(p.x, p.z)) return;     // trop loin du wagon passager : rien ne se passe
    state.riding = true;
    if (cartState() === "IDLE_LOADING") { startDrive(); toast("Z / S pour conduire le convoi, F pour descendre à l'arrêt."); }
}
/** Exécute l'action. Renvoie true si le geste doit continuer (piochage répété). */
function doAct(act: string, point: Vector3 | null, id: number): boolean {
    if (state.ending) return false;
    if (act === "node") {
        const n = nodes[id];
        const room = state.packCap - state.pack;
        if (room < 1) { return false; }
        const got = hitNode(id, Math.min(state.clickPower, room));
        if (got <= 0) { return false; }
        addToPack(got);
        pickHit();
        kick(0.06);                                             // légère secousse de la caméra
        floatAt(new Vector3(n.pos.x, n.pos.y + 1.4, n.pos.z), "+" + got, "ore");
        miningBurst(new Vector3(n.pos.x, 0.7, n.pos.z));
        return state.pack < state.packCap && !nodeDepleted(id);
    }
    // charge posée : c'est au joueur de s'éloigner (message « Mèche allumée : reculez ! »)
    if (act === "plug") { placeCharge(id); return false; }
    if (act === "seat") { toggleRide(); return false; }
    if (act === "cart") {
        const n = depositPack();
        if (n > 0) { oreDrop(n); floatAt(new Vector3(cartX(), 1.6, RAIL_Z), "+" + n, "ore"); }
        return false;
    }
    if (act === "extractor") { const n = takeFromExtractor(); if (n > 0) oreDrop(n); return false; }
    if (act === "lever") { dispatch(); return false; }
    if (act === "prop") { useProp(id); return false; }
    if (act === "book") { if (bookOpen()) closeBook(); else openBook(); }
    else if (act === "letter") openLetter();
    void point;
    return false;
}

/** Objets de l'histoire : poêle (brûler la lettre du réseau), planque, double fond du wagon. */
function useProp(id: number): void {
    if (id === stoveId) {
        if (!state.secretNote) return;
        state.secretNote = false;
        stoveBurn(); paperSnd();
        toast("La lettre part en fumée.");
    } else if (id === hideoutId) useHideout();
    else if (id === trapId) repairWagon();
}

let downX = 0, downY = 0;
canvas.addEventListener("pointerdown", (e) => { downX = e.clientX; downY = e.clientY; });
canvas.addEventListener("pointerup", (e) => {
    if (introActive()) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return; // c'était un déplacement de caméra
    if (modalMode() !== "none" || bookOpen()) return;
    const r = pickAct(e.offsetX, e.offsetY);
    if (r && r.act !== "floor") interact(r.act, r.point, r.id);
});
canvas.addEventListener("pointermove", (e) => {
    const r = pickAct(e.offsetX, e.offsetY);
    canvas.style.cursor = r && r.act !== "floor" ? "pointer" : "default";
});
// (le bouton « Registre » a été retiré de l'interface : le registre s'ouvre en cliquant le livre rouge sur le bureau)
window.addEventListener("keydown", (e) => {
    if (e.code === "Space") { e.preventDefault(); goAct("lever", null); }
    else if (e.code === "Escape") { closeBook(); closeModal(); }
    else if (e.code === "KeyB") { if (bookOpen()) closeBook(); else openBook(); }
    else if (e.code === "KeyE" && currentLetter() && modalMode() === "none" && !bookOpen()) openLetter();   // le courrier se lit de n'importe où
    else if (e.code === "KeyF") toggleRide();
});

let t = 0;
let hudT = 0;
function frame(dt: number): void {
    t += dt;
    // pendant la cinématique, le jeu est en pause : seuls la caméra de l'intro et le décor animé tournent
    // updateCart(0) : le convoi est posé sur ses rails sans avancer (sinon il resterait à l'origine puis « sauterait » en place)
    if (introActive()) { updateIntro(dt); updateCart(0); updateModels(dt, t); setPower(1); updateLights(t, dt); return; }
    // pendant une cinématique de fin, le jeu est arrêté : Ending.ts anime la caméra, le décor et les personnages
    if (endingActive()) { updateEnding(dt, t); return; }
    tick(dt);
    updateCart(dt);
    updateCharacter(dt);
    updateNodes(dt);
    updateZones(dt, t);
    updateExtractor(dt, t);
    updateModels(dt, t);
    setPackFill(state.pack / state.packCap);
    updateCamera(dt);
    updateLights(t, dt);
    updateTutorial(dt);
    updateNarrative(dt);
    updatePlan(dt);
    updateOpposition(dt);
    updateInspection(dt);
    updateStoryProps(dt, t);
    updateAudio(dt);
    updateStatusProps(t);
    setPower(updateMineLife(dt));
    // pulsation du courrier
    const has = !!currentLetter();
    letterMesh.setEnabled(has);
    highlight.blurHorizontalSize = highlight.blurVerticalSize = 0.5 + 0.5 * Math.abs(Math.sin(t * 3));
    hudT += dt;
    if (hudT > 0.1) { hudT = 0; updateHUD(); }
}
engine.runRenderLoop(() => { frame(Math.min(0.1, engine.getDeltaTime() / 1000)); scene.render(); });
// la simulation continue même si l'onglet est masqué
let lastFrame = performance.now();
engine.onEndFrameObservable.add(() => { lastFrame = performance.now(); });
setInterval(() => {
    const now = performance.now();
    if (now - lastFrame > 600) { frame(0.25); lastFrame = now - 400; }
}, 250);

(window as unknown as Record<string, unknown>).__k = { goAct, state, scene, camera, dispatch, bookMesh, nodes, cartState };
