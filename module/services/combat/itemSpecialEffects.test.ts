import { describe, expect, it } from "vitest";
import { getDamageDistribution, hasItemSpecialEffect, improvedReflexesLevel, improvedSkillDice, ITEM_SPECIAL_EFFECTS, killingHandsStep } from "./itemSpecialEffects";

const item = (type: string, effects: string[], isActive = true, extra: Record<string, unknown> = {}) => ({
    type,
    system: { specialEffects: effects, isActive, ...extra },
});

describe("adept power effects", () => {
    it("uses the highest active Improved Reflexes level, capped at 3", () => {
        const actor = { items: [
            item("adeptpower", [ITEM_SPECIAL_EFFECTS.improvedReflexes], true, { rating: 1 }),
            item("adeptpower", [ITEM_SPECIAL_EFFECTS.improvedReflexes], true, { rating: 5 }),
            item("adeptpower", [ITEM_SPECIAL_EFFECTS.improvedReflexes], false, { rating: 2 }),
        ] };
        expect(improvedReflexesLevel(actor)).toBe(3);
        expect(improvedReflexesLevel({ items: [] })).toBe(0);
    });

    it("caps Improved Ability dice by skill rating and Magic", () => {
        const actor = { items: [item("adeptpower", [ITEM_SPECIAL_EFFECTS.improvedSkill], true, { skillDiceBonuses: [{ targetId: "s1", dice: 6 }] })] };
        expect(improvedSkillDice(actor, "s1", 4, 5)).toBe(4);
        expect(improvedSkillDice(actor, "s1", 6, 3)).toBe(3);
        expect(improvedSkillDice(actor, "other", 4, 5)).toBe(0);
    });

    it("maps Killing Hands rating to a damage step", () => {
        const actor = { items: [item("adeptpower", [ITEM_SPECIAL_EFFECTS.killingHands], true, { rating: 3 })] };
        expect(killingHandsStep(actor)).toBe("s");
        expect(killingHandsStep({ items: [] })).toBeNull();
    });
});

describe("item special effects", () => {
    it("does not activate effects on inactive adept powers", () => {
        const actor = { items: [item("adeptpower", [ITEM_SPECIAL_EFFECTS.traumaDampener], false)] };
        expect(hasItemSpecialEffect(actor, ITEM_SPECIAL_EFFECTS.traumaDampener)).toBe(false);
    });

    it("recognizes augmentation effects regardless of the actor's magic archetype", () => {
        const actor = { items: { contents: [item("augmentation", [ITEM_SPECIAL_EFFECTS.smartgunConnection])] } };
        expect(hasItemSpecialEffect(actor, ITEM_SPECIAL_EFFECTS.smartgunConnection)).toBe(true);
    });

    it("reduces stun damage by one box without changing its track", () => {
        const actor = { items: [item("augmentation", [ITEM_SPECIAL_EFFECTS.traumaDampener])] };
        expect(getDamageDistribution(actor, "stun", 3)).toEqual({ stunBoxes: 2, physicalBoxes: 0 });
        expect(getDamageDistribution(actor, "stun", 1)).toEqual({ stunBoxes: 0, physicalBoxes: 0 });
    });

    it("converts one physical box to stun and reduces physical damage by one", () => {
        const actor = { items: [item("augmentation", [ITEM_SPECIAL_EFFECTS.traumaDampener])] };
        expect(getDamageDistribution(actor, "physical", 6)).toEqual({ stunBoxes: 1, physicalBoxes: 5 });
        expect(getDamageDistribution(actor, "physical", 1)).toEqual({ stunBoxes: 1, physicalBoxes: 0 });
    });
});
