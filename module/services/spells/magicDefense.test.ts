import { describe, expect, it } from "vitest";
import {
    availableMagicDefenseResources, refreshMagicDefense, shieldingEffect, useSpellDefense,
    validateMagicDefense, type MagicDefenseResources, type MagicDefenseState,
} from "./magicDefense";
import { readMagicDefense } from "./magicDefenseAccess";

const resources: MagicDefenseResources = {
    sorcery: 8, sorceryRating: 6, spellPoolAvailable: 6, initiationGrade: 2, hasShielding: true,
};

describe("magic defense reservations", () => {
    const state: MagicDefenseState = {
        spellDefense: { tokenUuids: ["one", "two"], sorcery: 3, spellPool: 2 },
        shielding: { tokenUuids: ["three"], sorcery: 2, spellPool: 1 },
        sorcerySpent: 0,
    };

    it("reserves each shared pool only once across targets", () => {
        expect(() => validateMagicDefense(state, resources)).not.toThrow();
        expect(availableMagicDefenseResources(state, resources)).toEqual({ sorcery: 3, spellPool: 3 });
    });

    it("uses a shared pool regardless of which target is attacked and refreshes it", () => {
        const used = useSpellDefense(state, "two", { sorcery: 2, spellPool: 1 });
        expect(used.state.spellDefense).toMatchObject({ sorcery: 1, spellPool: 1, tokenUuids: ["one", "two"] });
        expect(() => useSpellDefense(used.state, "one", { sorcery: 2, spellPool: 0 })).toThrow();
        expect(() => useSpellDefense(state, "other", { sorcery: 1, spellPool: 0 })).toThrow();
        expect(refreshMagicDefense(used.state).spellDefense).toMatchObject({ sorcery: 3, spellPool: 2 });
    });

    it("rejects overlapping targets, excessive targets, and over-allocation", () => {
        expect(() => validateMagicDefense({ ...state, shielding: { ...state.shielding!, tokenUuids: ["one"] } }, resources)).toThrow("Duplicate");
        expect(() => validateMagicDefense(state, { ...resources, sorceryRating: 1 })).toThrow("Sorcery rating");
        expect(() => validateMagicDefense(state, { ...resources, sorcery: 4 })).toThrow("Insufficient Sorcery");
        expect(() => validateMagicDefense(state, { ...resources, hasShielding: false })).toThrow("metamagic");
    });

    it("allows reserving the full spell pool including its modifier", () => {
        const allocation = { spellDefense: { tokenUuids: ["one"], sorcery: 0, spellPool: 7 }, shielding: null, sorcerySpent: 0 };
        expect(() => validateMagicDefense(allocation, { ...resources, spellPoolAvailable: 7 })).not.toThrow();
        expect(() => validateMagicDefense(allocation, { ...resources, spellPoolAvailable: 6 })).toThrow("Insufficient Spell Pool");
    });

    it("applies reusable shielding to all targets and caps the modifier", () => {
        const shielding = { ...state, shielding: { tokenUuids: ["three", "four"], sorcery: 2, spellPool: 1 } };
        expect(shieldingEffect(shielding, "three", 2)).toEqual({ resistanceDice: 3, targetNumberModifier: 2 });
        expect(shieldingEffect(shielding, "four", 2)).toEqual({ resistanceDice: 3, targetNumberModifier: 2 });
    });

    it("does not require plane, visibility, or range confirmations", () => {
        expect(() => validateMagicDefense(state, resources)).not.toThrow();
        expect(useSpellDefense(state, "one", { sorcery: 1, spellPool: 0 }).state.spellDefense?.sorcery).toBe(2);
        expect(shieldingEffect(state, "three", 2)).toEqual({ resistanceDice: 3, targetNumberModifier: 2 });
    });

    it("migrates existing per-target allocations without losing reserved or used dice", () => {
        const legacy = { spellDefense: [
            { tokenUuid: "one", sorcery: 1, spellPool: 2, sorceryUsed: 1 },
            { tokenUuid: "two", sorcery: 2, spellPool: 1, spellPoolUsed: 1 },
        ], shielding: null, sorcerySpent: 1 };
        expect(readMagicDefense({ getFlag: () => legacy }).spellDefense).toEqual({
            tokenUuids: ["one", "two"], sorcery: 3, spellPool: 3, sorceryUsed: 1, spellPoolUsed: 1,
        });
    });
});
