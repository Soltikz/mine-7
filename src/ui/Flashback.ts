import { bus } from "../core/EventBus.ts";
import { KEEPSAKES } from "../data/ExtraTexts.ts";
import { closeModal, openDocument } from "./LetterModal.ts";
import { speak } from "./Voice.ts";
import { chord, typeClick } from "./IntroSound.ts";

/* Flashback : quand on trouve un objet caché dans les décombres, l'écran passe en sépia.
   On voit d'abord l'objet trouvé, puis le souvenir qu'il réveille, tapé lettre par lettre comme à la machine,
   et lu par Volkov. Le jeu est en pause pendant ce temps (comme pour une lettre).
   La même fenêtre sert à relire un souvenir depuis le registre (chapitre « Souvenirs »). */

let typing = 0;            // minuterie de la machine à écrire (pour l'arrêter si on ferme avant la fin)

/** Ouvre le souvenir « key ». first : c'est la découverte (on l'annonce « Trouvé dans les décombres »). */
export function showKeepsake(key: string, first: boolean): void {
    const k = KEEPSAKES[key];
    if (!k) return;
    clearInterval(typing);
    openDocument((el) => {
        const head = document.createElement("div");
        head.className = "fb-head";
        head.textContent = first ? (k.memory ? "Trouvé dans les décombres" : "Reçu de la maison") : "Souvenir";
        const h = document.createElement("h2");
        h.textContent = k.name;
        const found = document.createElement("p");
        found.className = "fb-found";
        found.textContent = k.found;
        el.append(head, h, found);
        if (k.memory) {
            const when = document.createElement("div");
            when.className = "fb-when";
            when.textContent = k.when ?? "";
            const mem = document.createElement("p");
            mem.className = "fb-mem";
            el.append(when, mem);
            // le souvenir s'écrit lettre par lettre (bruit de touche une lettre sur trois), pendant que Volkov le lit
            let i = 0;
            typing = window.setInterval(() => {
                i++;
                mem.textContent = k.memory!.slice(0, i);
                if (i % 3 === 0) typeClick();
                if (i >= k.memory!.length) clearInterval(typing);
            }, 38);
            speak("volkov", k.memory);
        }
        const btn = document.createElement("button");
        btn.className = "r-go";
        btn.textContent = first ? "Ranger dans le registre" : "Refermer";
        btn.onclick = () => { clearInterval(typing); closeModal(); };
        el.appendChild(btn);
    }, "flashback");
    if (first) chord(3);
}

bus.on("FOUND", (key) => setTimeout(() => showKeepsake(key as string, true), 700));   // laisse le tas s'effondrer d'abord
// cadeau de la famille gardé (choix d'une lettre) : un simple message, l'objet est dans le registre
bus.on("KEEPSAKE", (key) => bus.emit("NOTICE", { t: KEEPSAKES[key as string]?.name ?? "Souvenir", s: "Rangé dans le registre, au chapitre « Souvenirs ».", kind: "info" }));
