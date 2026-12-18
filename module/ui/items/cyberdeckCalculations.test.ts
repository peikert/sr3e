import { describe, expect, it } from "vitest";
import {
    computeDetectionFactor,
    cyberdeckMetricUpdates,
    deckDetectionFactor,
    responseIncreaseMax,
} from "./cyberdeckCalculations";

describe("cyberdeckCalculations", () => {
    it("uses half Masking rounded up when Sleaze rating is zero", () => {
        expect(computeDetectionFactor(5, 0)).toBe(3);
    });

    it("uses the full loaded Sleaze rating and rounds up", () => {
        expect(computeDetectionFactor(5, 8)).toBe(7);
    });

    it("only uses loaded Sleaze programs assigned to this deck", () => {
        const deck = { id: "deck", system: { mpcp: 3, persona: { masking: 5 }, sleazeRating: 20 } } as unknown as Item;
        const program = (deckId: string, loaded: boolean, isSleaze: boolean, rating: number) =>
            ({ type: "matrixprogram", system: { deckId, loaded, isSleaze, rating } }) as unknown as Item;
        const programs = [
            program("deck", true, true, 4),
            program("deck", true, true, 8),
            program("deck", false, true, 15),
            program("other", true, true, 20),
            program("deck", true, false, 30),
        ];
        expect(deckDetectionFactor(deck, programs)).toBe(7);
        expect(deckDetectionFactor(deck, [])).toBe(3);
    });

    it("caps response increase at three and MPCP divided by four", () => {
        expect(responseIncreaseMax(6)).toBe(1);
        expect(responseIncreaseMax(12)).toBe(3);
        expect(responseIncreaseMax(20)).toBe(3);
    });

    it("builds persisted derived metric updates", () => {
        const item = { parent: { system: { attributes: { intelligence: { value: 5, mod: 1 } } } } } as Item;

        expect(cyberdeckMetricUpdates(item, 5, 6, 4)).toEqual({
            "system.derived.detectionFactor": 5,
            "system.derived.hackingPool": 4,
        });
    });
});
