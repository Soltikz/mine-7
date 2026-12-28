/** Dimensions de la mine, partagées par tous les modules de la scène. */
export const MINE = { x0: -46, x1: 3.1, z0: -16, z1: 9.5 };
export const RAIL_Z = 1.2;

/* ---------- tracé de la voie ----------
   La voie va de l'extracteur (x = -27.4) jusqu'à la sortie (x = 9.2). Entre x = -23 et x = -11 elle serpente
   en deux grandes courbes ; elle repasse au centre (décalage nul) sous chaque portique de boisage (-23, -17, -11).
   L'enveloppe « env » s'annule avec une pente nulle aux deux bouts : la courbe se raccorde sans cassure aux
   parties droites. Le tracé est une fonction de x, ce qui permet au wagon de garder une simple abscisse. */
export const TRACK_X0 = -27.4, TRACK_X1 = 9.2;
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const AMP = 1.6;
export function trackZ(x: number): number {
    if (x <= -23 || x >= -11) return RAIL_Z;
    const env = smooth(-23, -19.3, x) * smooth(-11, -14.7, x);
    return RAIL_Z + AMP * Math.sin(Math.PI * (x + 23) / 6) * env;
}
/** Pente dz/dx du tracé (différence centrée), pour orienter le wagon et les traverses. */
export const trackSlope = (x: number): number => (trackZ(x + 0.01) - trackZ(x - 0.01)) / 0.02;
