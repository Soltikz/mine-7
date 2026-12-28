import { defineConfig, type Plugin } from "vite";

/* Le rendu doit se lancer en ouvrant simplement build/index.html (adresse file://, sans serveur).
   Or, en file://, le navigateur refuse les scripts « module » et les fichiers .js chargés à part.
   Ce petit plugin recopie donc tout le JavaScript et le CSS à l'intérieur d'index.html, dans des balises
   <script> et <style> ordinaires, puis supprime les fichiers séparés : il ne reste qu'un seul fichier. */
function singleFile(): Plugin {
    return {
        name: "fichier-unique",
        apply: "build",
        enforce: "post",
        generateBundle(_options, bundle) {
            const html = Object.values(bundle).find(f => f.type === "asset" && f.fileName.endsWith(".html"));
            if (!html || html.type !== "asset") return;
            let page = String(html.source);
            let js = "", css = "";
            for (const [name, f] of Object.entries(bundle)) {
                if (f.type === "chunk") { js += f.code; delete bundle[name]; }
                else if (f.fileName.endsWith(".css")) { css += String(f.source); delete bundle[name]; }
            }
            // on retire les anciennes balises qui pointaient vers les fichiers séparés
            page = page.replace(/<script[^>]*src="[^"]*"[^>]*><\/script>\s*/g, "")
                       .replace(/<link[^>]*rel="(modulepreload|stylesheet)"[^>]*>\s*/g, "");
            // « </script » dans le code fermerait la balise trop tôt : on l'échappe
            const safe = js.replace(/<\/script/gi, "<\\/script");
            page = page.replace("</head>", () => `<style>${css}</style>\n</head>`)
                       .replace("</body>", () => `<script>${safe}</script>\n</body>`);   // en fin de page : le HTML est déjà prêt
            html.source = page;
        },
    };
}

export default defineConfig({
    base: "./",
    build: {
        target: "esnext",
        outDir: "build",           // le dossier « build » demandé dans le rendu
        chunkSizeWarningLimit: 20000,
        // un seul bloc de code, au format « script classique » (iife) plutôt que « module »
        rolldownOptions: { output: { format: "iife", codeSplitting: false } },
    },
    // les modèles 3D .glb sont des fichiers à importer tels quels (ex. « Bat.glb?inline » → data URL intégrée au build)
    assetsInclude: ["**/*.glb"],
    plugins: [singleFile()],
});
