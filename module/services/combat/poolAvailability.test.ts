import { afterEach, describe, expect, it, vi } from "vitest";
import { availablePoolDice } from "./poolAvailability";

afterEach(() => vi.unstubAllGlobals());

describe("availablePoolDice", () => {
    it("does not deduct spent dice outside an active combat", () => {
        vi.stubGlobal("game", { combat: { started: false } });
        expect(availablePoolDice(5, 3)).toBe(5);
    });

    it("deducts spent dice during an active combat", () => {
        vi.stubGlobal("game", { combat: { started: true } });
        expect(availablePoolDice(5, 3)).toBe(2);
    });

    it("never returns a negative number of dice", () => {
        vi.stubGlobal("game", { combat: { started: true } });
        expect(availablePoolDice(2, 4)).toBe(0);
    });
});
