import { describe, expect, it } from "vitest";
import { deckMemoryUsage, memoryAdmission, programSize } from "./deckMemory";

describe("deck memory", () => {
    it("counts assigned programs in storage and only loaded programs in active memory", () => {
        const programs = [
            { id: "a", system: { deckId: "deck", size: 12, loaded: true } },
            { id: "b", system: { deckId: "deck", size: 8, loaded: false } },
            { id: "c", system: { deckId: "other", size: 100, loaded: true } },
            { id: "d", system: { size: 5, loaded: true } },
        ];
        expect(deckMemoryUsage(programs, "deck")).toEqual({ storage: 20, active: 12 });
    });

    it("treats missing or invalid sizes as zero", () => {
        expect(programSize({ id: "a", system: {} })).toBe(0);
        expect(programSize({ id: "a", system: { size: -2 } })).toBe(0);
        expect(programSize({ id: "a", system: { size: 1.5 } })).toBe(0);
    });

    it("allows an exact fit but rejects unknown sizes and overflow", () => {
        expect(memoryAdmission(5, 5, 10)).toBe("ok");
        expect(memoryAdmission(6, 5, 10)).toBe("capacity");
        expect(memoryAdmission(0, 0, 10)).toBe("size");
        expect(memoryAdmission(1.5, 0, 10)).toBe("size");
    });
});
