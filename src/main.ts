import "./style.css";
import { Vector3 } from "@babylonjs/core";
import { addToPack, depositPack, dispatch, recompute, state, takeFromExtractor, tick, toast } from "./core/GameState.ts";
import { currentLetter, updateNarrative } from "./gameplay/NarrativeEngine.ts";
import { updatePlan } from "./gameplay/Plan.ts";
import { repairWagon, updateOpposition, useHideout } from "./gameplay/Opposition.ts";
import { forceInspection, updateInspection } from "./gameplay/Inspection.ts";
import { hideoutId, stoveBurn, stoveId, trapId, updateStoryProps } from "./scene/StoryProps.ts";
import { camera, canvas, engine, highlight, scene } from "./scene/MineScene.ts";
import { bookMesh, letterMesh, miningBurst, RAIL_Z, EXTR_X } from "./scene/EnvironmentBuilder.ts";
import { hitNode, nodes, updateNodes, nodeDepleted, ZONE_RICH, nodeYield, isUranium } from "./scene/Nodes.ts";
import { updateExtractor } from "./scene/Extractor.ts";
import { updateTram } from "./scene/Tram.ts";
import { updateRats } from "./scene/Rats.ts";
import { radioId, toggleRadio, updateRadio } from "./scene/Radio.ts";
import { mapOpen, toggleMap } from "./ui/MapView.ts";
import { fixDerail, fixMachine, updateAccidents } from "./gameplay/Accidents.ts";
import { updateChallenges } from "./gameplay/Challenges.ts";
import { hitPile, updateDebris } from "./scene/Debris.ts";
import { updateNudge } from "./gameplay/Nudge.ts";
import { updateBrigade } from "./scene/Brigade.ts";
import { fillZcart, updateZoneCarts, zcartFull, zcartPos, zcarts } from "./scene/ZoneCarts.ts";
import { updateOreLines } from "./scene/OreLines.ts";
import "./ui/Flashback.ts";      // flashback quand on trouve un objet caché dans les décombres
import "./ui/PlanReport.ts";     // rapport de fin de Plan (il s'ouvre tout seul à la fin de chaque Plan)
import { canBlast, placeCharge, plugSpot, updateZones, ZONES } from "./scene/Zones.ts";
import { cartState, cartX, convoyCars, endDrive, nearSeat, startDrive, trainStopped, updateCart } from "./scene/CartController.ts";
import { updateCamera } from "./scene/FollowCamera.ts";
import { acting, alight, atAttention, charPos, nearestNode, setPackFill, goAct, setActHandler, updateCharacter, type ActKind } from "./scene/Character.ts";
import { paused, setPause } from "./ui/Pause.ts";
import { notice } from "./ui/Notice.ts";
import { hideGuide, updateGuide } from "./ui/Guide.ts";
import { updateInspectionView } from "./ui/InspectionView.ts";
import { showcaseActive, showcaseArrival, showcaseTrip, updateShowcase } from "./ui/Showcase.ts";
import { updateThoughts } from "./ui/Thoughts.ts";
import { bus } from "./core/EventBus.ts";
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
import { clunk, oreDrop, paper as paperSnd, pickHit } from "./ui/IntroSound.ts";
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
    // gros objets (wagons, extracteur) : on ne garde pas l'endroit cliqué (qui peut être au bout opposé du wagon)
    // mais le point de l'objet le plus proche du mineur ; la portée se mesure donc depuis le bord le plus proche
    if (md.act === "cart" || md.act === "seat" || md.act === "extractor" || md.act === "zcart") {
        const b = hit.pickedMesh.getBoundingInfo().boundingBox, p = charPos();
        const near = new Vector3(
            Math.max(b.minimumWorld.x, Math.min(b.maximumWorld.x, p.x)), hit.pickedPoint?.y ?? 0,
            Math.max(b.minimumWorld.z, Math.min(b.maximumWorld.z, p.z)));
        return { act: md.act, point: near, id: md.id ?? 0 };
    }
    return { act: md.act, point: hit.pickedPoint, id: md.id ?? 0 };
}

function interact(act: string, point: Vector3 | null, id: number): void {
    if (state.ending) return;
    // le convoi est parti : on ne peut rien y déposer, on le dit au joueur
    if (act === "cart" && cartState() !== "IDLE_LOADING") { notice("Le convoi n'est pas à quai", "", "tip"); return; }
    if (act === "seat" && state.riding) { toggleRide(); return; }
    // gisement épuisé : on le dit (avant, rien ne se passait et le joueur croyait être trop loin)
    if (act === "node" && nodeDepleted(id)) { notice("Gisement épuisé : piochez-en un autre", "", "tip"); return; }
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
    // tas de décombres : un coup de pioche (au dernier, il s'effondre et peut révéler un objet caché)
    if (act === "debris") { hitPile(id); pickHit(); kick(0.08); return false; }
    // wagonnet de galerie : on y vide son sac sur place, il ira seul verser le minerai dans le convoi
    if (act === "zcart") {
        const n = fillZcart(id);
        if (n > 0) { oreDrop(n); floatAt(zcartPos(id).add(new Vector3(0, 1.5, 0)), "+" + n, "ore"); }
        else if (state.pack < 1) notice("Sac à dos vide", "", "tip");
        else if (zcartFull(id)) notice("Wagonnet plein : la benne va le vider", "", "tip");
        return false;
    }
    if (act === "node") {
        const n = nodes[id];
        const room = Math.floor(state.packCap - state.pack);
        if (room < 1) { notice("Sac à dos plein : videz-le dans un wagon", "", "tip"); bus.emit("PACK_FULL"); return false; }
        // les zones profondes rapportent plus par coup (ZONE_RICH : ×1 à ×2,5)
        // minerai pauvre (gris) : moitié moins par coup (nodeYield), mais au moins 1
        const got = hitNode(id, Math.min(Math.max(1, Math.round(state.clickPower * ZONE_RICH[n.zone] * nodeYield(id))), room));
        if (got <= 0) { return false; }
        bus.emit("MINED", got);
        // la première fois qu'on pioche du minerai pauvre, on explique pourquoi il rapporte moins
        if (n.poor && !state.warned.includes("poorOre")) { state.warned.push("poorOre"); notice("Minerai pauvre", "Ce minerai gris et terne vient moins vite et le Parti le paie moitié prix (1 ₽ au lieu de 2). Cherchez les gisements qui brillent.", "info", 5); }
        addToPack(got, n.poor ? "poor" : isUranium(n.zone) ? "uran" : "iron");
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
        // wagon déraillé : un clic = un coup de réparation (on le soulève pour le remettre sur les rails)
        if (fixDerail()) { clunk(); miningBurst(new Vector3(cartX(), 0.4, RAIL_Z - 0.4)); kick(0.12); return false; }
        const n = depositPack();
        if (n > 0) { oreDrop(n); floatAt(new Vector3(cartX(), 1.6, RAIL_Z), "+" + n, "ore"); }
        // dépôt refusé : on explique pourquoi (avant, rien ne se passait et le joueur croyait à un bug)
        else if (n === 0) notice("Sac à dos vide", "", "tip");
        else if (state.cartBusy) notice("Le convoi est en route", "", "tip");
        else if (state.lv.signal < 1) notice("Wagons pleins : tirez le levier", "", "tip");
        return false;
    }
    // extracteur en panne : un clic = un coup de clé ; sinon on vide sa trémie dans le sac
    if (act === "extractor") {
        if (fixMachine()) { clunk(); miningBurst(new Vector3(EXTR_X + 1.4, 1.2, RAIL_Z - 1)); kick(0.1); return false; }
        const n = takeFromExtractor(); if (n > 0) oreDrop(n); return false;
    }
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
    else if (id === radioId) toggleRadio();
    else if (id === trapId) repairWagon();
}

/* Piocher : de base, un clic (ou un appui sur Espace) = un coup de pioche.
   Avec le marteau-piqueur (acheté au registre), on peut rester appuyé : un coup part tout seul
   toutes les state.autoClick secondes, tant que le bouton ou Espace reste enfoncé (voir holdMining). */
let holdNode = -1;          // gisement visé par le clic maintenu (-1 : aucun)
let spaceHeld = false;      // touche Espace enfoncée
let holdT = 0;              // temps écoulé depuis le dernier coup donné en restant appuyé
function canPlay(): boolean { return !atAttention() && !introActive() && !endingActive() && !paused() && !showcaseActive() && modalMode() === "none" && !bookOpen(); }
/** Coup de pioche sur le gisement id, avec le message « sac plein » si besoin. */
/** Point du convoi le plus proche du mineur, s'il est à portée de main (2,4 m) ; sinon null. */
function nearConvoy(): Vector3 | null {
    const p = charPos();
    let best: Vector3 | null = null, bd = 2.4;
    for (const c of convoyCars()) {
        // une voiture fait environ 2 m de long : on prend le point de son axe le plus proche du mineur
        const x = Math.max(c.x - 1, Math.min(c.x + 1, p.x));
        const d = Math.hypot(p.x - x, p.z - c.z) - 0.6;
        if (d < bd) { bd = d; best = new Vector3(x, 0.6, c.z); }
    }
    return best;
}
/** Wagonnet de galerie à portée de main (2,4 m), ou -1. */
function nearZcart(): number {
    const p = charPos();
    const c = zcarts.find(c => c.root.isEnabled() && Math.hypot(p.x - c.pos.x, p.z - c.pos.z) < 2.4);
    return c ? c.zone : -1;
}
function mineNode(id: number): void {
    if (state.pack >= state.packCap) { notice("Sac à dos plein : videz-le dans un wagon", "", "tip"); bus.emit("PACK_FULL"); return; }
    interact("node", null, id);
}
function holdMining(dt: number): void {
    // sans marteau-piqueur, rester appuyé ne fait rien de plus : il faut recliquer
    if (state.lv.auto < 1 || (holdNode < 0 && !spaceHeld)) { holdT = 0; return; }
    holdT += dt;
    if (!canPlay() || acting() || holdT < state.autoClick) return;
    holdT = 0;
    if (holdNode >= 0 && !nodeDepleted(holdNode)) mineNode(holdNode);
    else if (spaceHeld) { const n = nearestNode(); if (n >= 0) mineNode(n); }
}

let downX = 0, downY = 0;
canvas.addEventListener("pointerdown", (e) => {
    downX = e.clientX; downY = e.clientY;
    holdNode = -1;
    if (e.button !== 0 || !canPlay()) return;
    // un gisement sous la souris : le premier coup part tout de suite, les suivants tant qu'on reste appuyé
    const r = pickAct(e.offsetX, e.offsetY);
    if (r?.act === "node") { holdNode = r.id; holdT = 0; mineNode(r.id); }
});
window.addEventListener("pointerup", () => { holdNode = -1; });
canvas.addEventListener("pointerup", (e) => {
    if (introActive()) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return; // c'était un déplacement de caméra
    if (!canPlay()) return;
    const r = pickAct(e.offsetX, e.offsetY);
    if (r && r.act !== "floor" && r.act !== "node") interact(r.act, r.point, r.id);   // (les gisements partent dès l'appui)
});
canvas.addEventListener("pointermove", (e) => {
    // la souris bouge en gardant le bouton enfoncé : c'est un mouvement de caméra, on arrête de piocher
    if (holdNode >= 0 && Math.hypot(e.clientX - downX, e.clientY - downY) > 6) holdNode = -1;
    const r = pickAct(e.offsetX, e.offsetY);
    canvas.style.cursor = r && r.act !== "floor" ? "pointer" : "default";
});
window.addEventListener("keyup", (e) => { if (e.code === "Space") spaceHeld = false; });
window.addEventListener("blur", () => { spaceHeld = false; holdNode = -1; });
// (le bouton « Registre » a été retiré de l'interface : le registre s'ouvre en cliquant le livre rouge sur le bureau)
/** La touche « lettre » pressée, d'après la lettre tapée (e.key) et non la position de la touche (e.code) :
    sur un clavier AZERTY, la touche M est à la place du « ; » du QWERTY, et e.code valait « Semicolon ». */
const isLetter = (e: KeyboardEvent, l: string): boolean =>
    e.key.length === 1 ? e.key.toLowerCase() === l : e.code === "Key" + l.toUpperCase();
window.addEventListener("keydown", (e) => {
    if (introActive() || endingActive()) return;
    // Échap / P : ferme d'abord une fenêtre ouverte ; sinon, met le jeu en pause (ou le relance)
    if (e.code === "Escape" || isLetter(e, "p")) {
        if (mapOpen()) { toggleMap(false); return; }
        if (modalMode() !== "none" || bookOpen()) { closeBook(); closeModal(); }
        else setPause(!paused());
        return;
    }
    if (paused()) return;
    if (e.code === "Space") {
        e.preventDefault();
        if (e.repeat) return;
        // Espace : pioche s'il y a un gisement à portée (en continu si on a le marteau-piqueur), sinon tire le levier
        const n = nearestNode();
        if (n >= 0) { spaceHeld = true; holdT = 0; mineNode(n); }
        else goAct("lever", null);
    }
    // M : carte de la mine (galeries, éboulis à dynamiter, position du mineur)
    else if (isLetter(e, "m")) toggleMap();
    else if (isLetter(e, "b")) { if (bookOpen()) closeBook(); else openBook(); }
    // E : à côté du convoi, vide le sac dans le wagon ; à côté de l'extracteur, prend son minerai ; sinon lit le courrier
    else if (isLetter(e, "e") && modalMode() === "none" && !bookOpen()) {
        const near = nearConvoy(), zc = nearZcart();
        if (zc >= 0 && state.pack >= 1) interact("zcart", zcartPos(zc), zc);
        else if (near && state.pack >= 1) interact("cart", near, 0);
        else if (state.lv.drill > 0 && Math.hypot(charPos().x - (EXTR_X + 2.4), charPos().z - RAIL_Z) < 3 && (state.extractorOre >= 1 || state.machineBroken > 0)) interact("extractor", null, 0);
        else if (currentLetter()) openLetter();   // le courrier se lit de n'importe où
        else if (near) interact("cart", near, 0); // sac vide : le message « sac à dos vide » l'explique
    }
    else if (isLetter(e, "f")) toggleRide();
});

/* Petites explications données une seule fois, quand le joueur découvre quelque chose
   (enregistrées dans state.warned, pour ne pas les répéter après un rechargement). */
function hints(): void {
    if (state.tutoStep < 99) return;                 // pas pendant le tutoriel
    const p = charPos();
    // près d'un panneau de dynamitage : ce qu'est un éboulis, et comment l'ouvrir
    if (!state.warned.includes("hintCross")) {
        for (const z of ZONES) {
            if (!z.plug || !canBlast(z.id)) continue;
            const s = plugSpot(z.id);
            if (Math.hypot(p.x - s.look[0], p.z - s.look[1]) < 5) {
                state.warned.push("hintCross");
                notice("Un éboulis bloque une galerie", state.dynamite > 0
                    ? "Vous avez de la dynamite : cliquez sur le panneau « dynamite ici », puis éloignez-vous vite !"
                    : "Derrière : des gisements plus riches. Il faut de la dynamite, que le Parti envoie quand vous livrez beaucoup.", "info", 6);
                break;
            }
        }
    }
}

let t = 0;
let hudT = 0;
function frame(dt: number): void {
    t += dt;
    hideGuide();                                 // (les flèches ne se montrent que pendant la partie elle-même, plus bas)
    // pendant la cinématique, le jeu est en pause : seuls la caméra de l'intro et le décor animé tournent
    // updateCart(0) : le convoi est posé sur ses rails sans avancer (sinon il resterait à l'origine puis « sauterait » en place)
    if (introActive()) { updateIntro(dt); updateCart(0); updateModels(dt, t); setPower(1); updateLights(t, dt); return; }
    // pendant une cinématique de fin, le jeu est arrêté : Ending.ts anime la caméra, le décor et les personnages
    if (endingActive()) { updateEnding(dt, t); return; }
    // pause : plus rien n'avance (l'image reste affichée derrière le menu)
    if (paused()) return;
    // registre ou lettre ouverts : tout le jeu s'arrête (Plan, courrier, convoi, extracteur, inspection…) pour qu'on
    // ait le temps de lire et de choisir ; seuls les lumières et le décor animé continuent, et le HUD suit les achats
    if (bookOpen() || modalMode() !== "none") { updateModels(dt, t); updateLights(t, dt); updateHUD(); return; }
    // présentation d'un achat : la caméra montre la machine, le décor s'anime, le reste du jeu attend
    // (l'extracteur de galerie doit tourner à l'image ; et quand un ouvrier arrive, sa draisine et la porte bougent aussi)
    if (showcaseActive()) {
        updateShowcase(dt); updateExtractor(dt, t); updateTram(dt); updateZoneCarts(dt); updateModels(dt, t); updateLights(t, dt);
        if (showcaseArrival()) { updateBrigade(dt); updateCart(dt); } else updateCart(0);
        if (showcaseTrip()) updateOreLines(dt);      // (premier voyage d'une benne : elle roule pendant qu'on la filme)
        updateHUD(); return;
    }
    holdMining(dt);
    hints();
    updateThoughts(dt);
    tick(dt);
    updateCart(dt);
    updateCharacter(dt);
    updateNodes(dt);
    updateRats(dt, t);
    updateDebris(dt);
    updateZoneCarts(dt);
    updateOreLines(dt);                          // bennes suspendues et trémie du quai
    updateBrigade(dt);
    updateRadio(dt, t);
    updateZones(dt, t);
    updateExtractor(dt, t);
    updateTram(dt);
    updateModels(dt, t);
    setPackFill(state.pack / state.packCap);
    if (!updateInspectionView(dt)) { updateCamera(dt); updateGuide(dt); }      // (au garde-à-vous, la caméra filme l'inspecteur)
    updateLights(t, dt);
    updateTutorial(dt);
    // (registre ou lettre ouverts : on ne passe pas ici, le jeu est en pause, voir plus haut)
    const storyDt = dt;
    updateNarrative(storyDt);
    updatePlan(storyDt);
    updateOpposition(storyDt);
    updateInspection(storyDt);
    updateAccidents(storyDt);
    updateChallenges(storyDt);
    updateNudge(storyDt);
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

(window as unknown as Record<string, unknown>).__k = { goAct, state, scene, camera, dispatch, bookMesh, nodes, cartState, bus, forceInspection };
