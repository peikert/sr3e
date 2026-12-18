import { availablePoolDice } from "../combat/poolAvailability";
import { isCombatActive } from "../combat/combatState";
import { reservedDefenseDice, type MagicDefenseState } from "./magicDefense";
import { isSorcerySkill } from "./sorcerySkill";

export const MAGIC_DEFENSE_FLAG = "magicDefense";

type ActorWithDefense = {
    getFlag?: (scope: string, key: string) => unknown;
};

const EMPTY_STATE: MagicDefenseState = { spellDefense: null, shielding: null, sorcerySpent: 0 };

function isDice(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function readMagicDefense(actor: ActorWithDefense): MagicDefenseState {
    const raw = actor.getFlag?.("sr3e", MAGIC_DEFENSE_FLAG);
    if (raw == null) return EMPTY_STATE;
    if (typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid magic defense data");
    const data = raw as Record<string, unknown>;
    if (!isDice(data.sorcerySpent)) throw new Error("Invalid magic defense data");
    const validAllocation = (entry: unknown): boolean => {
        if (!entry || typeof entry !== "object") return false;
        const allocation = entry as Record<string, unknown>;
        return isDice(allocation.sorcery) && isDice(allocation.spellPool)
            && (allocation.sorceryUsed === undefined || isDice(allocation.sorceryUsed))
            && (allocation.spellPoolUsed === undefined || isDice(allocation.spellPoolUsed));
    };
    let spellDefense: MagicDefenseState["spellDefense"];
    if (Array.isArray(data.spellDefense)) {
        if (!data.spellDefense.every(entry => validAllocation(entry) && typeof entry.tokenUuid === "string" && entry.tokenUuid.length > 0)) {
            throw new Error("Invalid spell defense allocations");
        }
        spellDefense = data.spellDefense.length ? data.spellDefense.reduce((group, entry) => ({
            tokenUuids: [...group.tokenUuids, entry.tokenUuid],
            sorcery: group.sorcery + entry.sorcery,
            spellPool: group.spellPool + entry.spellPool,
            sorceryUsed: group.sorceryUsed + (entry.sorceryUsed ?? 0),
            spellPoolUsed: group.spellPoolUsed + (entry.spellPoolUsed ?? 0),
        }), { tokenUuids: [], sorcery: 0, spellPool: 0, sorceryUsed: 0, spellPoolUsed: 0 }) : null;
    } else if (data.spellDefense === null) {
        spellDefense = null;
    } else {
        const allocation = data.spellDefense as Record<string, unknown> | undefined;
        if (!validAllocation(allocation) || !Array.isArray(allocation?.tokenUuids)
            || !allocation.tokenUuids.every(uuid => typeof uuid === "string" && uuid.length > 0)) {
            throw new Error("Invalid spell defense allocation");
        }
        spellDefense = allocation as MagicDefenseState["spellDefense"];
    }
    if (data.shielding !== null) {
        if (!validAllocation(data.shielding) || typeof data.shielding !== "object" || data.shielding === null) {
            throw new Error("Invalid shielding allocation");
        }
        const shielding = data.shielding as Record<string, unknown>;
        if (!Array.isArray(shielding.tokenUuids) || !shielding.tokenUuids.every(uuid => typeof uuid === "string" && uuid.length > 0)) {
            throw new Error("Invalid shielding targets");
        }
    }
    return {
        spellDefense,
        shielding: data.shielding as MagicDefenseState["shielding"],
        sorcerySpent: data.sorcerySpent,
    };
}

export function availableSorceryDice(actor: ActorWithDefense, skill: { type: string; name?: string }, rating: number): number {
    if (!isSorcerySkill(skill)) return rating;
    const state = readMagicDefense(actor);
    return Math.max(0, rating - state.sorcerySpent - reservedDefenseDice(state).sorcery);
}

export function availableActorPoolDice(
    actor: ActorWithDefense & { system?: Record<string, unknown> },
    key: string,
    combatActive = isCombatActive(),
): number {
    const pools = actor.system?.dicePools as Record<string, { value?: number; mod?: number; total?: number; spent?: number }> | undefined;
    const pool = pools?.[key];
    if (key !== "spell") return availablePoolDice(pool?.value, pool?.spent, combatActive);
    const state = readMagicDefense(actor);
    const value = pool?.total ?? ((pool?.value ?? 0) + (pool?.mod ?? 0));
    return availablePoolAfterDefense(value, pool?.spent, key, state, combatActive);
}

export function availablePoolAfterDefense(
    value: unknown,
    spent: unknown,
    key: string,
    state: MagicDefenseState,
    combatActive = isCombatActive(),
): number {
    const reserved = key === "spell" ? reservedDefenseDice(state).spellPool : 0;
    return Math.max(0, availablePoolDice(value, spent, combatActive) - reserved);
}
