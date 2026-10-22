import { describe, expect, it } from "vitest";
import { computeDerivedDicePoolValue } from "./poolCalculation";

describe("computeDerivedDicePoolValue", () => {
    it("computes athletics as floor((quickness + strength) / 2)", () => {
        expect(computeDerivedDicePoolValue("athletics", {
            intelligence: 4,
            quickness: 6,
            strength: 5,
            willpower: 3,
            charisma: 2,
            magic: 1,
        })).toBe(5);
    });

    it("computes astral as the initiation grade, 0 for non-initiates", () => {
        const attrs = { intelligence: 6, quickness: 6, strength: 5, willpower: 6, charisma: 6, magic: 6 };
        expect(computeDerivedDicePoolValue("astral", { ...attrs, initiationGrade: 3 })).toBe(3);
        expect(computeDerivedDicePoolValue("astral", attrs)).toBe(0);
    });

    it("computes astral combat as floor((intelligence + willpower + charisma) / 2)", () => {
        expect(computeDerivedDicePoolValue("astralCombat", {
            intelligence: 4,
            quickness: 6,
            strength: 5,
            willpower: 3,
            charisma: 4,
            magic: 1,
        })).toBe(5);
    });

    it("computes social as floor((charisma + intelligence) / 2)", () => {
        expect(computeDerivedDicePoolValue("social", {
            intelligence: 2,
            quickness: 6,
            strength: 5,
            willpower: 3,
            charisma: 4,
            magic: 1,
        })).toBe(3);
    });
});
