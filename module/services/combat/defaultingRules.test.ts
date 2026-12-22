import { describe, it, expect } from "vitest";
import { computeDefaulting } from "./defaultingRules";

const actor = (intValue = 4, total?: number) => ({
    system: { attributes: { intelligence: { value: intValue, total } } },
});

// Matches the real SkillModel shape (module/models/items/SkillModel.ts):
// the rating lives nested under activeSkill/knowledgeSkill/languageSkill
// per skillType, not as a flat .value — this is the exact shape mismatch
// that caused defaulting to silently roll 0 dice for skill/specialization
// modes in live testing while the old (flat) fixtures here still passed.
const skill = (value = 3, specs: number[] = []) => ({
    system: {
        skillType: "active",
        activeSkill: {
            value,
            linkedAttribute: "quickness",
            specializations: specs.map(v => ({ value: v })),
        },
    },
});

describe("computeDefaulting", () => {
    it("attribute defaulting — no skill", () => {
        const r = computeDefaulting(null, null, "intelligence", actor(), 4, []);
        expect(r.mode).toBe("attribute");
        expect(r.dice).toBe(4);
        expect(r.mods[0]?.value).toBe(4);
        expect(r.mods[0]?.forbidPool).toBe(true);
    });

    it("attribute defaulting uses .total (value+mod), not just .value", () => {
        const r = computeDefaulting(null, null, "intelligence", actor(4, 6), 4, []);
        expect(r.dice).toBe(6);
    });

    it("uses value plus modifier when the attribute has no total", () => {
        const character = { system: { attributes: { charisma: { value: 4, mod: 2 } } } };
        expect(computeDefaulting(null, null, "charisma", character, 4, []).dice).toBe(6);
    });

    it("blocks defaulting when the linked attribute is missing", () => {
        expect(computeDefaulting(null, null, "charisma", actor(), 4, [])).toEqual({ mode: "none", dice: 0, mods: [] });
    });

    it("skill defaulting reads the nested activeSkill.value, not a flat .value", () => {
        const r = computeDefaulting(skill(4), null, null, actor(), 4, []);
        expect(r.mode).toBe("skill");
        expect(r.dice).toBe(4);
        expect(r.mods[0]?.value).toBe(2);
        expect(r.mods[0]?.poolCap).toBe(2); // floor(4/2)
    });

    it("specialization defaulting — rolls the specialization's own rating, pool capped by the base skill's", () => {
        const r = computeDefaulting(skill(4, [6]), 0, null, actor(), 4, []);
        expect(r.mode).toBe("specialization");
        expect(r.dice).toBe(6); // the specialization's own rating, not the base skill's (4)
        expect(r.mods[0]?.value).toBe(3);
        expect(r.mods[0]?.poolCap).toBe(2); // floor(base skill rating 4 / 2)
    });

    it("does not use reserved sorcery dice when defaulting to sorcery or a specialization", () => {
        const mage = {
            ...actor(),
            getFlag: () => ({
                spellDefense: [{ tokenUuid: "token", sorcery: 3, spellPool: 2 }],
                shielding: null,
                sorcerySpent: 0,
            }),
        };
        const sorcery = { ...skill(8, [10]), type: "skill", name: "Sorcery" };
        expect(computeDefaulting(sorcery, null, null, mage, 4, []).dice).toBe(5);
        expect(computeDefaulting(sorcery, 0, null, mage, 4, []).dice).toBe(7);
    });

    it("pre-default TN ≥ 8 guard → none", () => {
        const r = computeDefaulting(skill(4), null, null, actor(), 8, []);
        expect(r.mode).toBe("none");
    });

    it("allows open tests without a target number even when the stored TN is 8", () => {
        const r = computeDefaulting(skill(4), null, null, actor(), 8, [], true);
        expect(r.mode).toBe("skill");
        expect(r.mods[0]?.value).toBe(2);
    });

    it("none when no skill and no linkedAttr", () => {
        const r = computeDefaulting(null, null, null, actor(), 4, []);
        expect(r.mode).toBe("none");
    });
});
