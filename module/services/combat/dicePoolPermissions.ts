export const DICE_POOL_KEYS = [
    "combat",
    "astral",
    "astralCombat",
    "hacking",
    "control",
    "spell",
    "athletics",
    "social",
    "task",
] as const;

export type DicePoolKey = (typeof DICE_POOL_KEYS)[number];

export function isDicePoolKey(value: string): value is DicePoolKey {
    return DICE_POOL_KEYS.some((key) => key === value);
}

export function getDisabledDicePools(value: unknown): DicePoolKey[] {
    if (!Array.isArray(value)) return [];
    return DICE_POOL_KEYS.filter((key) => value.includes(key));
}

export function isDicePoolAllowed(disabledPools: unknown, poolKey: DicePoolKey): boolean {
    return !getDisabledDicePools(disabledPools).includes(poolKey);
}
