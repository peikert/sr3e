export type DefenseDice = {
    sorcery: number;
    spellPool: number;
};

export type SpellDefenseAllocation = DefenseDice & {
    tokenUuids: string[];
    sorceryUsed?: number;
    spellPoolUsed?: number;
};

export type ShieldingAllocation = DefenseDice & {
    tokenUuids: string[];
};

export type MagicDefenseState = {
    spellDefense: SpellDefenseAllocation | null;
    shielding: ShieldingAllocation | null;
    sorcerySpent: number;
};

export type MagicDefenseResources = {
    sorcery: number;
    spellPoolAvailable: number;
    initiationGrade: number;
    hasShielding: boolean;
    sorceryRating: number;
};

function assertDice(value: number, name: string): void {
    if (!Number.isSafeInteger(value) || value < 0) {
        throw new Error(`${name} must be a non-negative integer`);
    }
}

function assertTokenUuid(value: string): void {
    if (typeof value !== "string" || !value.trim()) {
        throw new Error("A protected token must have a UUID");
    }
}

export function reservedDefenseDice(state: MagicDefenseState): DefenseDice {
    const result = { sorcery: 0, spellPool: 0 };
    if (state.spellDefense) {
        result.sorcery += state.spellDefense.sorcery;
        result.spellPool += state.spellDefense.spellPool;
    }
    if (state.shielding) {
        result.sorcery += state.shielding.sorcery;
        result.spellPool += state.shielding.spellPool;
    }
    return result;
}

export function validateMagicDefense(state: MagicDefenseState, resources: MagicDefenseResources): void {
    assertDice(resources.sorcery, "Sorcery");
    assertDice(resources.spellPoolAvailable, "Available Spell Pool");
    assertDice(resources.initiationGrade, "Initiation Grade");
    assertDice(resources.sorceryRating, "Sorcery rating");
    assertDice(state.sorcerySpent, "Spent Sorcery");

    const protectedTokens = new Set<string>();
    if (state.spellDefense) {
        const allocation = state.spellDefense;
        assertDice(allocation.sorcery, "Spell Defense Sorcery");
        assertDice(allocation.spellPool, "Spell Defense Spell Pool");
        assertDice(allocation.sorceryUsed ?? 0, "Used Spell Defense Sorcery");
        assertDice(allocation.spellPoolUsed ?? 0, "Used Spell Defense Spell Pool");
        if (allocation.tokenUuids.length > resources.sorceryRating) throw new Error("Spell Defense exceeds Sorcery rating");
        for (const tokenUuid of allocation.tokenUuids) {
            assertTokenUuid(tokenUuid);
            if (protectedTokens.has(tokenUuid)) throw new Error("Duplicate protected token");
            protectedTokens.add(tokenUuid);
        }
    }
    if (state.shielding) {
        if (!resources.hasShielding) throw new Error("Shielding metamagic is required");
        assertDice(state.shielding.sorcery, "Shielding Sorcery");
        assertDice(state.shielding.spellPool, "Shielding Spell Pool");
        if (state.shielding.tokenUuids.length > resources.initiationGrade) {
            throw new Error("Shielding exceeds initiation grade");
        }
        for (const tokenUuid of state.shielding.tokenUuids) {
            assertTokenUuid(tokenUuid);
            if (protectedTokens.has(tokenUuid)) throw new Error("Duplicate protected token");
            protectedTokens.add(tokenUuid);
        }
    }

    const reserved = reservedDefenseDice(state);
    const recordedSorceryUse = state.spellDefense?.sorceryUsed ?? 0;
    if (recordedSorceryUse > state.sorcerySpent) throw new Error("Inconsistent spent Sorcery dice");
    if (reserved.sorcery + state.sorcerySpent > resources.sorcery) {
        throw new Error("Insufficient Sorcery dice");
    }
    if (reserved.spellPool > resources.spellPoolAvailable) {
        throw new Error("Insufficient Spell Pool dice");
    }
}

export function availableMagicDefenseResources(state: MagicDefenseState, resources: MagicDefenseResources): DefenseDice {
    const reserved = reservedDefenseDice(state);
    return {
        sorcery: Math.max(0, resources.sorcery - state.sorcerySpent - reserved.sorcery),
        spellPool: Math.max(0, resources.spellPoolAvailable - reserved.spellPool),
    };
}

export function useSpellDefense(
    state: MagicDefenseState,
    tokenUuid: string,
    dice: DefenseDice,
): { state: MagicDefenseState; spellPoolSpent: number } {
    assertDice(dice.sorcery, "Sorcery dice used");
    assertDice(dice.spellPool, "Spell Pool dice used");
    const allocation = state.spellDefense;
    if (!allocation?.tokenUuids.includes(tokenUuid)) throw new Error("Token has no spell defense");
    if (dice.sorcery > allocation.sorcery || dice.spellPool > allocation.spellPool) {
        throw new Error("Insufficient allocated spell defense dice");
    }
    const spellDefense = {
        ...allocation,
        sorcery: allocation.sorcery - dice.sorcery,
        spellPool: allocation.spellPool - dice.spellPool,
        sorceryUsed: (allocation.sorceryUsed ?? 0) + dice.sorcery,
        spellPoolUsed: (allocation.spellPoolUsed ?? 0) + dice.spellPool,
    };
    return {
        state: { ...state, spellDefense, sorcerySpent: state.sorcerySpent + dice.sorcery },
        spellPoolSpent: dice.spellPool,
    };
}

export function refreshMagicDefense(state: MagicDefenseState): MagicDefenseState {
    return {
        ...state,
        sorcerySpent: 0,
        spellDefense: state.spellDefense ? {
            ...state.spellDefense,
            sorcery: state.spellDefense.sorcery + (state.spellDefense.sorceryUsed ?? 0),
            spellPool: state.spellDefense.spellPool + (state.spellDefense.spellPoolUsed ?? 0),
            sorceryUsed: 0,
            spellPoolUsed: 0,
        } : null,
    };
}

export function shieldingEffect(state: MagicDefenseState, tokenUuid: string, initiationGrade: number): {
    resistanceDice: number;
    targetNumberModifier: number;
} {
    assertDice(initiationGrade, "Initiation Grade");
    const shielding = state.shielding;
    if (!shielding?.tokenUuids.includes(tokenUuid)) {
        return { resistanceDice: 0, targetNumberModifier: 0 };
    }
    const dice = shielding.sorcery + shielding.spellPool;
    return { resistanceDice: dice, targetNumberModifier: Math.min(dice, initiationGrade) };
}
