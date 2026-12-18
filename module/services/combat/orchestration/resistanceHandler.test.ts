import { describe, expect, it } from "vitest";
import { buildResistanceSetup } from "./resistanceHandler";
import type { ResistancePrep } from "../engine/types";

const prep = (tnBase: number, tnMods: ResistancePrep["tnMods"]): ResistancePrep => ({
    familyKey: "firearm",
    weaponId: null,
    weaponName: "Predator",
    tnBase,
    tnMods,
    stagedStepBeforeResist: "m",
    trackKey: "physical",
    boxesIfUnresisted: 3,
});

const defender = {
    system: { attributes: { body: { value: 4 } } },
};

describe("buildResistanceSetup", () => {
    it("shows armor as an editable TN modifier without pre-applying it", () => {
        const armorModifier = { name: "Armor", value: -4 };
        const resistancePrep = prep(8, [armorModifier]);

        const setup = buildResistanceSetup(defender, resistancePrep);

        expect(setup.rollState.targetNumber).toBe(8);
        expect(setup.rollState.modifiers).toEqual([{ name: "Armor", value: -4 }]);
        expect(setup.rollState.targetNumber + setup.rollState.modifiers.reduce((sum, modifier) => sum + modifier.value, 0)).toBe(4);

        setup.rollState.modifiers[0]!.value = -2;
        expect(resistancePrep.tnMods[0]?.value).toBe(-4);
    });
});
