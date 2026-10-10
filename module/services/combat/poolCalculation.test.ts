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
