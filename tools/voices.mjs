/* Fabrique les voix du jeu avec le service fish.audio (https://fish.audio).
   Utilisation (dans le dossier du projet) :
     node tools/voices.mjs            → fabrique les fichiers manquants dans public/voices/
     node tools/voices.mjs search fr  → cherche des voix publiques (ici en français), pour choisir les identifiants
   La clé de l'API n'est jamais dans le jeu ni sur GitHub : elle est lue dans le fichier .env.local
   (une ligne « FISH_API_KEY=... »), que .gitignore exclut.
   Les voix choisies pour chaque personnage sont dans tools/voices.json.
   La liste des répliques vient de src/data/VoiceLines.ts (chargé avec Vite, qui sait lire le TypeScript). */
import fs from "node:fs";
import path from "node:path";
import { createServer } from "vite";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "public", "voices");

// clé de l'API : variable d'environnement, sinon fichier .env.local
let key = process.env.FISH_API_KEY;
const envFile = path.join(root, ".env.local");
if (!key && fs.existsSync(envFile)) key = (fs.readFileSync(envFile, "utf8").match(/FISH_API_KEY\s*=\s*(\S+)/) || [])[1];
if (!key) { console.error("Clé manquante : créez .env.local avec la ligne FISH_API_KEY=votre_clé"); process.exit(1); }
const auth = { Authorization: "Bearer " + key };

// recherche de voix : node tools/voices.mjs search <langue> [mot]
if (process.argv[2] === "search") {
    const q = new URLSearchParams({ language: process.argv[3] || "fr", page_size: "40", sort_by: "task_count" });
    if (process.argv[4]) q.set("title", process.argv[4]);
    const r = await fetch("https://api.fish.audio/model?" + q, { headers: auth });
    const j = await r.json();
    for (const m of j.items ?? []) console.log(m._id, "|", m.title, "|", (m.languages || []).join(","), "|", (m.tags || []).join(","), "|", m.task_count);
    process.exit(0);
}

const cfg = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "voices.json"), "utf8"));
const vite = await createServer({ root, server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
const { allLines, voiceKey, spoken } = await vite.ssrLoadModule("/src/data/VoiceLines.ts");
await vite.close();

fs.mkdirSync(outDir, { recursive: true });
const lines = allLines();
const wanted = new Set();
let made = 0, failed = 0;
// répliques à fabriquer (celles dont le fichier n'existe pas encore)
const todo = [];
for (const { who, text } of lines) {
    const k = voiceKey(who, text);
    wanted.add(k + ".mp3");
    const file = path.join(outDir, k + ".mp3");
    if (!fs.existsSync(file) && !todo.some(t => t.file === file)) todo.push({ who, text, file });
}
console.log(`${todo.length} voix à fabriquer…`);
/** Fabrique une réplique (une requête au service). */
async function makeOne({ who, text, file }) {
    const v = cfg.voices[who];
    if (!v?.id) { console.warn("Pas de voix pour", who); return; }
    const r = await fetch("https://api.fish.audio/v1/tts", {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json", model: cfg.model },
        body: JSON.stringify({ text: spoken(text), reference_id: v.id, format: "mp3", mp3_bitrate: 64, latency: "normal",
            ...(v.speed ? { prosody: { speed: v.speed } } : {}) }),
    });
    if (!r.ok) { failed++; console.error("Échec", r.status, who, spoken(text).slice(0, 50), await r.text()); return; }
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    made++;
    console.log(`✓ ${made}/${todo.length}`, who, spoken(text).slice(0, 60));
}
// plusieurs requêtes en même temps (le service est lent pour une seule) : « PARALLEL » ouvriers qui se partagent la liste
const PARALLEL = Number(process.env.PARALLEL || 6);
let next = 0;
await Promise.all(Array.from({ length: PARALLEL }, async () => { while (next < todo.length) await makeOne(todo[next++]); }));
// fichiers qui ne servent plus (texte modifié) : supprimés
for (const f of fs.readdirSync(outDir)) if (f.endsWith(".mp3") && !wanted.has(f)) fs.unlinkSync(path.join(outDir, f));
console.log(`${lines.length} répliques, ${made} fabriquées, ${failed} échecs.`);
