import { state } from "../core/GameState.ts";
import { MINE, RAIL_Z } from "../scene/Layout.ts";
import { canBlast, zoneOpen, ZONES, type Rect } from "../scene/Zones.ts";
import { charPos, charYaw } from "../scene/Character.ts";
import { EXTR_X, X_LOAD } from "../scene/EnvironmentBuilder.ts";
import { STOVE } from "../scene/StoryProps.ts";
import { ROUTES } from "../scene/OreLines.ts";

/* Carte de la mine (touche M) : dessinée au canvas comme un vieux plan de géomètre des années 50.
   - une feuille de papier jauni avec un quadrillage fin ;
   - la roche est hachurée à l'encre ; les galeries y sont « creusées » : papier clair, bord irrégulier tracé à l'encre ;
   - une galerie encore fermée par un éboulis est grisée, hachurée serré et marquée d'un tampon rouge « FERMÉE » ;
   - la voie du convoi est dessinée avec ses traverses, les rails des bennes suspendues en pointillés rouges ;
   - chaque éboulis qu'on peut faire sauter porte une caisse de dynamite rouge qui clignote (grise avec un cadenas sinon) ;
   - repères (bureau, poêle, convoi, extracteur) et le mineur : flèche rouge qui montre où il regarde, avec un cercle qui pulse ;
   - à droite : rose des vents, légende des symboles, échelle et cartouche du plan (en russe, comme un vrai document).
   Le fond (papier, roche, galeries) ne change que quand une galerie s'ouvre : il est dessiné une fois dans un canvas
   caché, puis recopié à chaque image ; seuls les éléments qui bougent sont redessinés.
   Le jeu continue pendant qu'on regarde la carte ; M ou Échap la referme. */

const wrap = document.createElement("div");
wrap.id = "mineMap";
wrap.hidden = true;
wrap.innerHTML = `<div class="m-sheet"><div class="m-head"><b>Carte de la mine n°7</b><span>M ou Échap pour fermer</span></div>
<canvas width="1100" height="560"></canvas><div class="m-legend"></div></div>`;
document.body.appendChild(wrap);
const cv = wrap.querySelector("canvas") as HTMLCanvasElement;
const ctx = cv.getContext("2d")!;
const legend = wrap.querySelector(".m-legend") as HTMLElement;
// le fond préparé une fois (voir bakeBackground)
const bg = document.createElement("canvas");
bg.width = cv.width; bg.height = cv.height;
const bctx = bg.getContext("2d")!;

// couleurs du plan
const PAPER = "#eadcb6", PAPER_DARK = "#d9c89c", INK = "#2b1f16", RED = "#b3261e";

// passage des coordonnées du jeu (x, z) aux pixels du canvas : x vers la droite, z vers le haut.
// La mine occupe la partie gauche ; une colonne de 200 px reste libre à droite pour la rose des vents et le cartouche.
const PAD = 44, SIDE = 200;
const SX = (cv.width - SIDE - 2 * PAD) / (MINE.x1 + 6 - MINE.x0);   // (+6 m à droite : la sortie)
const SZ = (cv.height - 2 * PAD) / (MINE.z1 - MINE.z0);
const S = Math.min(SX, SZ);
const px = (x: number) => PAD + (x - MINE.x0) * S;
const OFFZ = (cv.height - 2 * PAD - (MINE.z1 - MINE.z0) * S) / 2;   // la mine est centrée en hauteur sur la feuille
const pz = (z: number) => cv.height - PAD - OFFZ - (z - MINE.z0) * S;

let open = false;
export const mapOpen = (): boolean => open;
/** Ouvre ou ferme la carte. */
export function toggleMap(force?: boolean): void {
    open = force ?? !open;
    wrap.hidden = !open;
    if (open) requestAnimationFrame(draw);
}

/* ---------- petits outils de dessin ---------- */

/** Nombre pseudo-aléatoire fixe (toujours le même pour une même graine) : les bords irréguliers ne tremblent pas. */
const rnd = (n: number): number => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/** Trace un rectangle au bord irrégulier, comme taillé dans la roche (un point tous les 12 px, décalé de ±2,5 px). */
function roughRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number): void {
    const pts: [number, number][] = [];
    const edge = (x0: number, y0: number, x1: number, y1: number, k: number) => {
        const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 12));
        for (let i = 0; i < n; i++) {
            const t = i / n, j = (rnd(seed * 31 + k * 7 + i) - 0.5) * 5;
            // le décalage est perpendiculaire au bord
            const nx = -(y1 - y0), ny = x1 - x0, l = Math.hypot(nx, ny) || 1;
            pts.push([x0 + (x1 - x0) * t + nx / l * j, y0 + (y1 - y0) * t + ny / l * j]);
        }
    };
    edge(x, y, x + w, y, 1); edge(x + w, y, x + w, y + h, 2); edge(x + w, y + h, x, y + h, 3); edge(x, y + h, x, y, 4);
    c.beginPath();
    pts.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b)));
    c.closePath();
}

/** Hachures parallèles dans la zone déjà découpée (clip) : espacement « gap », angle à 45°. */
function hatch(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, gap: number, color: string, width: number): void {
    c.strokeStyle = color; c.lineWidth = width;
    c.beginPath();
    for (let k = -h; k < w; k += gap) { c.moveTo(x + k, y + h); c.lineTo(x + k + h, y); }
    c.stroke();
}

/** Texte centré sur un petit fond de papier, pour rester lisible par-dessus les traits. */
function tag(c: CanvasRenderingContext2D, text: string, x: number, y: number, size = 13, color = INK, bold = true): void {
    c.font = `${bold ? "bold " : ""}${size}px Georgia, serif`;
    const w = c.measureText(text).width + 10;
    c.fillStyle = "rgba(234,220,182,.88)"; c.fillRect(x - w / 2, y - size + 1, w, size + 6);
    c.fillStyle = color; c.textAlign = "center"; c.fillText(text, x, y + 2);
}

/** Pixels d'une galerie (rectangle du jeu → rectangle du canvas). */
const zoneBox = (r: Rect) => ({ x: px(r.x0), y: pz(r.z1), w: (r.x1 - r.x0) * S, h: (r.z1 - r.z0) * S });

/* ---------- le fond : papier, roche, galeries ---------- */

let bakedFor = "";   // liste des galeries ouvertes pour laquelle le fond a été dessiné
function bakeBackground(): void {
    const c = bctx, W = bg.width, H = bg.height;
    // papier jauni, plus sombre sur les bords
    c.fillStyle = PAPER; c.fillRect(0, 0, W, H);
    const vign = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.65);
    vign.addColorStop(0, "rgba(0,0,0,0)"); vign.addColorStop(1, "rgba(90,60,20,.28)");
    c.fillStyle = vign; c.fillRect(0, 0, W, H);
    // taches du papier
    for (let i = 0; i < 40; i++) {
        c.fillStyle = `rgba(120,90,40,${0.03 + rnd(i) * 0.05})`;
        c.beginPath(); c.arc(rnd(i + 100) * W, rnd(i + 200) * H, 6 + rnd(i + 300) * 30, 0, Math.PI * 2); c.fill();
    }
    // quadrillage fin tous les 5 m
    c.strokeStyle = "rgba(60,90,110,.13)"; c.lineWidth = 1;
    c.beginPath();
    for (let x = Math.ceil(MINE.x0 / 5) * 5; x <= MINE.x1 + 6; x += 5) { c.moveTo(px(x), PAD - 20); c.lineTo(px(x), H - PAD + 20); }
    for (let z = Math.ceil(MINE.z0 / 5) * 5; z <= MINE.z1; z += 5) { c.moveTo(PAD - 20, pz(z)); c.lineTo(W - SIDE - 10, pz(z)); }
    c.stroke();

    // la roche : un grand bloc hachuré à l'encre autour de toute la mine
    const rx = px(MINE.x0) - 16, ry = pz(MINE.z1) - 16, rw = (MINE.x1 - MINE.x0) * S + 32, rh = (MINE.z1 - MINE.z0) * S + 32;
    c.save();
    roughRect(c, rx, ry, rw, rh, 99);
    c.fillStyle = "#cdb98c"; c.fill();
    c.clip();
    hatch(c, rx, ry, rw, rh, 7, "rgba(43,31,22,.32)", 1.2);
    c.restore();
    roughRect(c, rx, ry, rw, rh, 99);
    c.strokeStyle = INK; c.lineWidth = 2; c.stroke();

    // les galeries, creusées dans la roche
    for (const z of ZONES) {
        const { x, y, w, h } = zoneBox(z.rect);
        const gx = x + 5, gy = y + 5, gw = w - 10, gh = h - 10;
        const isOpen = zoneOpen(z.id);
        c.save();
        roughRect(c, gx, gy, gw, gh, z.id + 1);
        c.fillStyle = isOpen ? PAPER : PAPER_DARK; c.fill();
        if (!isOpen) { c.clip(); hatch(c, gx, gy, gw, gh, 9, "rgba(43,31,22,.22)", 1); }
        c.restore();
        roughRect(c, gx, gy, gw, gh, z.id + 1);
        c.strokeStyle = INK; c.lineWidth = isOpen ? 2.6 : 1.6;
        c.setLineDash(isOpen ? [] : [7, 5]);   // fermée : contour en tirets (pas encore relevée par le géomètre)
        c.stroke(); c.setLineDash([]);
        // nom de la galerie, en petites capitales
        c.font = "bold 14px Georgia, serif"; c.textAlign = "center";
        c.fillStyle = isOpen ? INK : "rgba(43,31,22,.6)";
        // (en bas de la galerie quand son éboulis est sur son bord du haut : la caisse de dynamite cacherait le nom)
        const labelY = z.plug && z.plug.axis === "x" ? y + h - 16 : y + 26;
        c.fillText(z.name.toUpperCase(), x + w / 2, labelY);
        // tampon rouge « FERMÉE » penché, au milieu des galeries encore bouchées
        if (!isOpen) {
            c.save(); c.translate(x + w / 2, y + h / 2 + 6); c.rotate(-0.18);
            c.strokeStyle = "rgba(179,38,30,.75)"; c.lineWidth = 3;
            c.strokeRect(-58, -17, 116, 34);
            c.font = "bold 20px Impact, 'Arial Black', sans-serif"; c.fillStyle = "rgba(179,38,30,.75)";
            c.fillText("FERMÉE", 0, 8);
            c.restore();
        }
    }

    // la voie du convoi : deux rails et leurs traverses, jusqu'à la sortie (hors de la roche)
    const y0 = pz(RAIL_Z), xa = px(EXTR_X + 1), xb = px(MINE.x1 + 5);
    c.strokeStyle = "#6a4a2a"; c.lineWidth = 2;
    c.beginPath();
    for (let x = xa; x <= xb; x += 7) { c.moveTo(x, y0 - 5); c.lineTo(x, y0 + 5); }
    c.stroke();
    c.strokeStyle = INK; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(xa, y0 - 3); c.lineTo(xb, y0 - 3); c.moveTo(xa, y0 + 3); c.lineTo(xb, y0 + 3); c.stroke();
    // flèche de sortie
    c.fillStyle = INK; c.beginPath(); c.moveTo(xb + 14, y0); c.lineTo(xb + 2, y0 - 7); c.lineTo(xb + 2, y0 + 7); c.closePath(); c.fill();
    tag(c, "SORTIE", xb - 6, y0 - 14, 12);

    // rails des bennes suspendues (seulement ceux des galeries ouvertes)
    c.strokeStyle = "rgba(179,38,30,.7)"; c.lineWidth = 1.8; c.setLineDash([6, 3, 1.5, 3]);
    for (const [zone, pts] of Object.entries(ROUTES)) {
        if (!zoneOpen(+zone)) continue;
        c.beginPath();
        pts.forEach(([x, z], i) => (i ? c.lineTo(px(x), pz(z)) : c.moveTo(px(x), pz(z))));
        c.stroke();
    }
    c.setLineDash([]);

    // colonne de droite : rose des vents, légende, échelle, cartouche
    const cx = W - SIDE / 2;
    compass(c, cx, 78);
    legendBox(c, W - SIDE + 14, 150);
    scaleBar(c, W - SIDE + 24, H - 150);
    cartouche(c, W - SIDE + 10, H - 122, SIDE - 24, 100);
    // cadre double autour de la feuille
    c.strokeStyle = INK; c.lineWidth = 2; c.strokeRect(10, 10, W - 20, H - 20);
    c.lineWidth = 0.8; c.strokeRect(16, 16, W - 32, H - 32);
}

/** Rose des vents : une aiguille noire et blanche, « С » (Sever, le nord en russe) en haut. */
function compass(c: CanvasRenderingContext2D, x: number, y: number): void {
    c.strokeStyle = INK; c.lineWidth = 1.2;
    c.beginPath(); c.arc(x, y, 34, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(x, y, 28, 0, Math.PI * 2); c.stroke();
    for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        // chaque branche : une moitié noire, une moitié claire
        for (const s of [-1, 1]) {
            c.beginPath(); c.moveTo(x, y);
            c.lineTo(x + Math.sin(a) * 30, y - Math.cos(a) * 30);
            c.lineTo(x + Math.sin(a + s * 0.5) * 8, y - Math.cos(a + s * 0.5) * 8);
            c.closePath();
            c.fillStyle = s > 0 ? INK : PAPER; c.fill(); c.stroke();
        }
    }
    c.font = "bold 15px Georgia, serif"; c.fillStyle = RED; c.textAlign = "center";
    c.fillText("С", x, y - 40);
    c.font = "11px Georgia, serif"; c.fillStyle = INK; c.fillText("(nord)", x, y + 50);
}

/** Légende : ce que veut dire chaque symbole. */
function legendBox(c: CanvasRenderingContext2D, x: number, y: number): void {
    c.font = "bold 13px Georgia, serif"; c.fillStyle = INK; c.textAlign = "left";
    c.fillText("LÉGENDE", x, y);
    c.strokeStyle = INK; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y + 5); c.lineTo(x + 170, y + 5); c.stroke();
    const rows: [string, (yy: number) => void][] = [
        ["Galerie ouverte", (yy) => { c.fillStyle = PAPER; c.fillRect(x, yy - 9, 22, 12); c.strokeStyle = INK; c.lineWidth = 1.6; c.strokeRect(x, yy - 9, 22, 12); }],
        ["Galerie fermée", (yy) => { c.fillStyle = PAPER_DARK; c.fillRect(x, yy - 9, 22, 12); c.setLineDash([4, 3]); c.strokeRect(x, yy - 9, 22, 12); c.setLineDash([]); }],
        ["Voie du convoi", (yy) => { c.strokeStyle = INK; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x, yy - 6); c.lineTo(x + 22, yy - 6); c.moveTo(x, yy); c.lineTo(x + 22, yy); c.stroke(); }],
        ["Bennes suspendues", (yy) => { c.strokeStyle = "rgba(179,38,30,.8)"; c.lineWidth = 1.8; c.setLineDash([6, 3, 1.5, 3]); c.beginPath(); c.moveTo(x, yy - 3); c.lineTo(x + 22, yy - 3); c.stroke(); c.setLineDash([]); }],
        ["Éboulis à dynamiter", (yy) => { c.fillStyle = RED; for (const d of [4, 10, 16]) c.fillRect(x + d, yy - 11, 4, 14); }],
    ];
    rows.forEach(([name, icon], i) => {
        const yy = y + 28 + i * 24;
        icon(yy);
        c.font = "12px Georgia, serif"; c.fillStyle = INK; c.textAlign = "left";
        c.fillText(name, x + 32, yy);
    });
}

/** Échelle graphique : 10 m, en cases noires et blanches de 2,5 m. */
function scaleBar(c: CanvasRenderingContext2D, x: number, y: number): void {
    const seg = 2.5 * S;
    for (let i = 0; i < 4; i++) {
        c.fillStyle = i % 2 ? PAPER : INK; c.fillRect(x + i * seg, y, seg, 6);
    }
    c.strokeStyle = INK; c.lineWidth = 1; c.strokeRect(x, y, 4 * seg, 6);
    c.font = "11px Georgia, serif"; c.fillStyle = INK; c.textAlign = "center";
    c.fillText("0", x, y - 4); c.fillText("10 m", x + 4 * seg, y - 4);
}

/** Cartouche du plan, comme sur les documents de l'époque. */
function cartouche(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    c.strokeStyle = INK; c.lineWidth = 1.6; c.strokeRect(x, y, w, h);
    c.lineWidth = 0.8;
    c.beginPath(); c.moveTo(x, y + 30); c.lineTo(x + w, y + 30); c.moveTo(x, y + 62); c.lineTo(x + w, y + 62); c.stroke();
    c.textAlign = "center"; c.fillStyle = INK;
    c.font = "bold 15px Impact, 'Arial Black', sans-serif"; c.fillText("ШАХТА № 7", x + w / 2, y + 21);
    c.font = "11px Georgia, serif";
    c.fillText("План горных выработок", x + w / 2, y + 44);
    c.fillText("(plan des galeries)", x + w / 2, y + 57);
    c.font = "italic 11px Georgia, serif";
    c.fillText("Комбинат « Урал » · 1957", x + w / 2, y + 80);
    c.fillStyle = RED; c.font = "bold 10px Georgia, serif";
    c.fillText("СЕКРЕТНО", x + w / 2, y + 94);
}

/* ---------- éléments qui bougent ---------- */

/** Repère : rond blanc cerclé d'encre, avec une couleur au centre et son nom dessous. */
function mark(x: number, z: number, color: string, name: string, dy = 22): void {
    const X = px(x), Y = pz(z);
    ctx.fillStyle = PAPER; ctx.beginPath(); ctx.arc(X, Y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(X, Y, 5, 0, Math.PI * 2); ctx.fill();
    tag(ctx, name, X, Y + dy, 12);
}
/** Caisse de dynamite (trois bâtons rouges) ; « on » : on peut faire sauter, sinon grisée avec un cadenas. */
function dynamite(x: number, y: number, on: boolean, t: number): void {
    const k = on ? 1 + 0.12 * Math.sin(t * 6) : 1;
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
    if (on) { ctx.fillStyle = "rgba(220,40,20,.25)"; ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = on ? "#c0281c" : "#8a8580";
    for (const dx of [-9, 0, 9]) ctx.fillRect(dx - 4, -12, 8, 24);
    ctx.fillStyle = INK; ctx.fillRect(-14, -2, 28, 4);
    if (!on) { ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.strokeRect(-6, 13, 12, 9); ctx.beginPath(); ctx.arc(0, 13, 4, Math.PI, 0); ctx.stroke(); }
    ctx.restore();
}

function draw(now: number): void {
    if (!open) return;
    const t = now / 1000;
    // le fond n'est redessiné que si une galerie s'est ouverte depuis
    const key = ZONES.map(z => (zoneOpen(z.id) ? 1 : 0)).join("");
    if (key !== bakedFor) { bakeBackground(); bakedFor = key; }
    ctx.drawImage(bg, 0, 0);
    // repères
    mark(0.6, -2.7, RED, "Bureau (registre)");
    // poêle : il clignote quand on a une lettre secrète à brûler
    if (state.secretNote) { ctx.fillStyle = `rgba(255,130,30,${0.35 + 0.25 * Math.sin(t * 6)})`; ctx.beginPath(); ctx.arc(px(STOVE.x), pz(STOVE.z), 18, 0, Math.PI * 2); ctx.fill(); }
    mark(STOVE.x, STOVE.z, "#ff8a30", state.secretNote ? "Poêle : brûlez la lettre" : "Poêle", -16);
    mark(X_LOAD - 2, RAIL_Z, "#e0b020", "Convoi à quai", -16);
    mark(EXTR_X, RAIL_Z, "#5a7a50", "Extracteur");
    // éboulis : où poser la dynamite
    const ready: string[] = [];
    for (const z of ZONES) {
        if (!z.plug || zoneOpen(z.id)) continue;
        const ok = canBlast(z.id);
        dynamite(px(z.plug.x), pz(z.plug.z), ok && state.dynamite > 0, t);
        if (ok) ready.push(z.name);
    }
    // le mineur : cercle qui pulse, flèche rouge dans la direction où il regarde
    const p = charPos(), a = charYaw();
    const cx = px(p.x), cy = pz(p.z);
    const pulse = (t * 0.8) % 1;
    ctx.strokeStyle = `rgba(212,42,26,${1 - pulse})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, 8 + pulse * 22, 0, Math.PI * 2); ctx.stroke();
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a + Math.PI);
    ctx.fillStyle = "#d42a1a"; ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, 15); ctx.lineTo(9, -8); ctx.lineTo(0, -3); ctx.lineTo(-9, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    tag(ctx, "VOUS", cx, cy - 20, 12, "#b3261e");
    // légende sous la carte
    const n = state.dynamite;
    legend.innerHTML = ready.length
        ? (n > 0
            ? `<b>${n} caisse${n > 1 ? "s" : ""} de dynamite.</b> Les caisses rouges qui clignotent montrent les éboulis à faire sauter : ${ready.join(", ")}. Allez-y et cliquez sur le panneau vert.`
            : `<b>Pas de dynamite.</b> Livrez du minerai : le Parti en enverra. Éboulis à ouvrir ensuite : ${ready.join(", ")}.`)
        : (ZONES.every(z => zoneOpen(z.id)) ? "Toutes les galeries sont ouvertes." : "Ouvrez d'abord les galeries voisines (cadenas gris).");
    requestAnimationFrame(draw);
}
