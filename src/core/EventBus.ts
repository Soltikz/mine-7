/** Bus d'événements : découple l'état du jeu, la 3D et l'interface. */
type Handler = (payload?: unknown) => void;
const handlers = new Map<string, Set<Handler>>();

export const bus = {
    on(name: string, fn: Handler): void {
        if (!handlers.has(name)) handlers.set(name, new Set());
        handlers.get(name)!.add(fn);
    },
    emit(name: string, payload?: unknown): void {
        handlers.get(name)?.forEach(fn => fn(payload));
    },
};
