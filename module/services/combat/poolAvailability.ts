import { isCombatActive } from "./combatState";

export function availablePoolDice(value: unknown, spent: unknown, combatActive = isCombatActive()): number {
    const total = Number(value ?? 0);
    const used = combatActive ? Number(spent ?? 0) : 0;
    return Math.max(0, total - used);
}
