import { describe, expect, it } from "vitest";
import { karmaPoolCeiling, recalculateKarmaPoolForMetatype } from "./karmaPoolMath";

describe("karmaPoolCeiling", () => {
    it("calculates the human pool from total karma", () => {
        expect(karmaPoolCeiling(61, 0.1, 0)).toBe(6);
    });

    it("subtracts burned karma from the available pool", () => {
        expect(karmaPoolCeiling(61, 0.1, 2)).toBe(4);
    });

    it("uses the metahuman rate when supplied", () => {
        expect(karmaPoolCeiling(61, 0.05, 0)).toBe(3);
    });

    it("recalculates the pool when switching a character from metahuman to human", () => {
        expect(recalculateKarmaPoolForMetatype(
            { lifetimeKarma: 21, karmaPoolCeiling: 1, burnedKarma: 0 },
            0.05,
            0.1,
        )).toEqual({
            burnedKarma: 0,
            karmaPoolCeiling: 2,
            karmaPoolValue: 2,
        });
    });

    it("preserves burned karma when recalculating for a new metatype", () => {
        expect(recalculateKarmaPoolForMetatype(
            { lifetimeKarma: 61, karmaPoolCeiling: 4, burnedKarma: 2 },
            0.1,
            0.05,
        )).toEqual({
            burnedKarma: 2,
            karmaPoolCeiling: 1,
            karmaPoolValue: 1,
        });
    });
});
