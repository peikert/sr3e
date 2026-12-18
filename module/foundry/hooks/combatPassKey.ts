type CombatLike = { round?: number; getFlag?: (scope: string, key: string) => unknown };

// Identifies one initiative pass of one combat round; per-pass state (actions, movement) resets when it changes.
export function readCombatPassKey(combat: CombatLike): { key: string; pass: number } {
    const pass = Number(combat.getFlag?.("sr3e", "initiativePass") ?? 1);
    return { key: `${combat.round ?? 0}:${pass}`, pass };
}
