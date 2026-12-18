import { describe, expect, it } from "vitest";
import { availableActorPoolDice, availableSorceryDice, readMagicDefense } from "./magicDefenseAccess";

const state = {
    spellDefense: { tokenUuids: ["Scene.a.Token.one"], sorcery: 3, spellPool: 2 },
    shielding: null,
    sorcerySpent: 0,
};

describe("magic defense access", () => {
    it("uses the same reservation for spell pool and sorcery availability", () => {
        const actor = {
            system: { dicePools: { spell: { value: 5, mod: 1, spent: 1 } } },
            getFlag: () => state,
        };
        expect(availableSorceryDice(actor, { type: "skill", name: "Hexerei" }, 8)).toBe(5);
        expect(availableActorPoolDice(actor, "spell", true)).toBe(3);
        expect(availableActorPoolDice(actor, "spell", false)).toBe(4);
    });

    it("does not alter another skill or the pool when no defense is stored", () => {
        const actor = { system: { dicePools: { spell: { value: 6, spent: 1 } } }, getFlag: () => undefined };
        expect(availableSorceryDice(actor, { type: "skill", name: "Pistols" }, 8)).toBe(8);
        expect(availableActorPoolDice(actor, "spell", true)).toBe(5);
    });

    it("includes the spell pool modifier when there is no defense reservation", () => {
        const actor = { system: { dicePools: { spell: { value: 6, mod: 1, spent: 0 } } }, getFlag: () => undefined };
        expect(availableActorPoolDice(actor, "spell", true)).toBe(7);
    });

    it("rejects malformed dice while ignoring obsolete eligibility confirmations", () => {
        expect(() => readMagicDefense({ getFlag: () => ({ ...state, sorcerySpent: -1 }) })).toThrow("Invalid");
        expect(() => readMagicDefense({ getFlag: () => ({ ...state, spellDefense: { ...state.spellDefense, spellPoolUsed: -1 } }) })).toThrow("Invalid");
        expect(readMagicDefense({ getFlag: () => ({ ...state, eligibility: "obsolete" }) }).spellDefense).toEqual(state.spellDefense);
    });
});
