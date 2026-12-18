export const ITEM_SPECIAL_EFFECTS = {
    traumaDampener: "traumaDampener",
    smartgunConnection: "smartgunConnection",
    improvedSkill: "improvedSkill",
    improvedReflexes: "improvedReflexes",
    killingHands: "killingHands",
} as const;

export type ItemSpecialEffect = typeof ITEM_SPECIAL_EFFECTS[keyof typeof ITEM_SPECIAL_EFFECTS];

type EffectItem = {
    type?: string;
    system?: {
        specialEffects?: string[];
        isActive?: boolean;
        rating?: number;
        skillDiceBonuses?: { targetId: string; dice: number }[];
    };
};

type ActorWithEffectItems = {
    items?: EffectItem[] | { contents?: EffectItem[] };
};

function ownedItems(actor: ActorWithEffectItems): EffectItem[] {
    if (Array.isArray(actor.items)) return actor.items;
    return actor.items?.contents ?? [];
}

function itemsWithEffect(actor: ActorWithEffectItems, effect: ItemSpecialEffect): EffectItem[] {
    return ownedItems(actor).filter((item) => {
        if (item.type === "adeptpower" && !item.system?.isActive) return false;
        return item.system?.specialEffects?.includes(effect) ?? false;
    });
}

export function hasItemSpecialEffect(actor: ActorWithEffectItems, effect: ItemSpecialEffect): boolean {
    return itemsWithEffect(actor, effect).length > 0;
}

export const IMPROVED_REFLEXES_MAX_LEVEL = 3;

// Improved Reflexes levels don't stack — the highest owned level applies.
export function improvedReflexesLevel(actor: ActorWithEffectItems): number {
    return itemsWithEffect(actor, ITEM_SPECIAL_EFFECTS.improvedReflexes).reduce(
        (best, item) => Math.max(best, Math.min(IMPROVED_REFLEXES_MAX_LEVEL, Math.trunc(Number(item.system?.rating ?? 0)))),
        0,
    );
}

const KILLING_HANDS_STEPS = ["l", "m", "s", "d"] as const;
export type KillingHandsStep = typeof KILLING_HANDS_STEPS[number];

// Highest owned Killing Hands level (rating 1-4 → L/M/S/D); null when the
// actor has none, i.e. unarmed attacks stay stun.
export function killingHandsStep(actor: ActorWithEffectItems): KillingHandsStep | null {
    const level = itemsWithEffect(actor, ITEM_SPECIAL_EFFECTS.killingHands).reduce(
        (best, item) => Math.max(best, Math.min(KILLING_HANDS_STEPS.length, Math.trunc(Number(item.system?.rating ?? 0)))),
        0,
    );
    return level > 0 ? (KILLING_HANDS_STEPS[level - 1] ?? null) : null;
}

// Extra dice from Improved Ability for one skill (specializations share the
// base skill's id). Capped by both the unmodified skill rating and Magic.
export function improvedSkillDice(
    actor: ActorWithEffectItems,
    skillId: string,
    unmodifiedRating: number,
    magic: number,
): number {
    let dice = 0;
    for (const item of itemsWithEffect(actor, ITEM_SPECIAL_EFFECTS.improvedSkill)) {
        for (const entry of item.system?.skillDiceBonuses ?? []) {
            if (entry.targetId === skillId) dice += Math.max(0, Number(entry.dice) || 0);
        }
    }
    return Math.max(0, Math.min(dice, unmodifiedRating, magic));
}

export function getDamageDistribution(
    actor: ActorWithEffectItems,
    track: "stun" | "physical",
    boxes: number,
): { stunBoxes: number; physicalBoxes: number } {
    if (boxes <= 0) return { stunBoxes: 0, physicalBoxes: 0 };

    if (!hasItemSpecialEffect(actor, ITEM_SPECIAL_EFFECTS.traumaDampener)) {
        return track === "stun"
            ? { stunBoxes: boxes, physicalBoxes: 0 }
            : { stunBoxes: 0, physicalBoxes: boxes };
    }

    if (track === "stun") return { stunBoxes: Math.max(0, boxes - 1), physicalBoxes: 0 };
    return { stunBoxes: 1, physicalBoxes: Math.max(0, boxes - 1) };
}
