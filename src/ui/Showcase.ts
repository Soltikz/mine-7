import { Vector3 } from "@babylonjs/core";
import { bus } from "../core/EventBus.ts";
import { state } from "../core/GameState.ts";
import { camera } from "../scene/MineScene.ts";
import { charPos } from "../scene/Character.ts";
import { cartX } from "../scene/CartController.ts";
import { EXTR_X, RAIL_Z } from "../scene/EnvironmentBuilder.ts";
import type { UpgradeId } from "../gameplay/Upgrades.ts";
import { closeBook } from "./UpgradeModal.ts";
import { notice } from "./Notice.ts";

/* Présentation d'un achat : juste après une réquisition au registre, la caméra va montrer pendant
   quelques secondes ce qui vient d'être acheté (l'extracteur au fond de la galerie, le convoi, le mineur…),
   avec un grand message qui explique à quoi ça sert. Le joueur n'a rien à faire ; il reprend la main ensuite.
   Pendant la présentation, la partie est en pause (main.ts n'appelle que updateShowcase et le décor). */

type Where = "miner" | "cart" | "extractor";
/** Pour chaque achat : ce que la caméra montre, et l'explication. */
const SHOW: Record<UpgradeId, { where: Where; title: string; text: string }> = {
    pick: { where: "miner", title: "Pioche en acier trempé", text: "Chaque coup de pioche rapporte un minerai de plus." },
    auto: { where: "miner", title: "Marteau-piqueur", text: "Restez immobile à côté d'un gisement : le mineur frappe tout seul, sans cliquer." },
    sack: { where: "miner", title: "Sac à dos renforcé", text: "Votre sac contient plus de minerai avant d'être plein." },
    drill: { where: "extractor", title: "Extracteur automatique", text: "Installé tout au fond de la galerie : il extrait le minerai tout seul. Venez vider sa trémie (clic), ou achetez le convoi automatique." },
    bin: { where: "cart", title: "Un wagon de plus", text: "Le convoi emporte plus de minerai à chaque voyage." },
    planks: { where: "cart", title: "Rehausses en planches", text: "Chaque wagon contient 4 minerais de plus." },
    loco: { where: "cart", title: "Locotracteur électrique", text: "Le convoi roule plus vite : les livraisons reviennent plus tôt." },
    relay: { where: "extractor", title: "Convoi automatique", text: "Le convoi va tout seul chercher le minerai de l'extracteur, puis part livrer." },
    sort: { where: "cart", title: "Triage du minerai", text: "Le minerai trié est payé plus cher à chaque livraison." },
    boots: { where: "miner", title: "Bottes cloutées", text: "Le mineur marche plus vite." },
    rich: { where: "miner", title: "Prospection géologique", text: "Les gisements donnent plus de minerai et repoussent plus vite." },
    drill2: { where: "extractor", title: "Foreuse pneumatique", text: "L'extracteur du fond produit beaucoup plus de minerai." },
    brigade: { where: "miner", title: "Brigade de choc", text: "Des ouvriers remplissent votre sac à dos tout seuls, même quand vous ne piochez pas." },
};

const DUR = 4.5;                       // durée de la présentation (secondes)
let t = -1;                            // temps écoulé (-1 : pas de présentation)
let target = Vector3.Zero();           // ce que la caméra regarde
let saved: { a: number; b: number; r: number; tgt: Vector3 } | null = null;

export const showcaseActive = (): boolean => t >= 0;

/** Point regardé pour chaque cas (le mineur, le convoi à quai, l'extracteur au fond). */
function where(w: Where): Vector3 {
    if (w === "extractor") return new Vector3(EXTR_X, 1.3, RAIL_Z);
    if (w === "cart") return new Vector3(cartX() - 1.5, 0.9, RAIL_Z);
    const p = charPos();
    return new Vector3(p.x, p.y + 1.1, p.z);
}

bus.on("UPGRADED", (id) => {
    if (state.ending) return;
    const s = SHOW[id as UpgradeId];
    if (!s) return;
    closeBook();
    // on garde la place de la caméra du jeu, pour l'y remettre à la fin
    saved = { a: camera.alpha, b: camera.beta, r: camera.radius, tgt: camera.target.clone() };
    target = where(s.where);
    t = 0;
    notice(s.title, s.text, "info", DUR - 0.4);
});

/** Appelé à chaque image pendant la présentation : la caméra tourne lentement autour de l'objet. */
export function updateShowcase(dt: number): void {
    if (t < 0) return;
    t += dt;
    const k = Math.min(1, t / DUR);
    const ang = -Math.PI / 2 - 0.5 + k * 0.9;          // petit arc de cercle devant l'objet
    const r = 5.2 - k * 0.8;
    camera.target.copyFrom(target);
    camera.setPosition(new Vector3(target.x + Math.cos(ang) * r, target.y + 1.6, target.z + Math.sin(ang) * r));
    if (t >= DUR) {
        t = -1;
        if (saved) {
            camera.target.copyFrom(saved.tgt);
            camera.alpha = saved.a; camera.beta = saved.b; camera.radius = saved.r;
            saved = null;
        }
    }
}
bus.on("RESET", () => { t = -1; saved = null; });
