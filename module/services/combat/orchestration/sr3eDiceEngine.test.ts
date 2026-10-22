import { describe, it, expect, vi, afterEach } from "vitest";
import * as engine from "./sr3eDiceEngine";

function mockRoll(...faces: number[]) {
    let i = 0;
    vi.spyOn(Math, "random").mockImplementation(() => (faces[i++ % faces.length]! - 1) / 6);
}

afterEach(() => vi.restoreAllMocks());

describe("accumulate", () => {
    it("pool=0 returns empty array", () => {
        expect(engine.accumulate(0)).toEqual([]);
    });

    it("non-6 first roll never explodes", () => {
        mockRoll(3);
        const [r] = engine.accumulate(1);
        expect(r).toEqual({ result: 3, total: 3, active: true, exploded: false });
    });

    it("6?6?3 accumulates to 15, exploded=true", () => {
        mockRoll(6, 6, 3);
        const [r] = engine.accumulate(1);
        expect(r).toEqual({ result: 3, total: 15, active: true, exploded: true });
    });

    it("a 6 is always rerolled, regardless of the target number", () => {
        mockRoll(6, 2);
        const [r] = engine.accumulate(1);
        expect(r).toEqual({ result: 2, total: 8, active: true, exploded: true });
    });
    it("returns one result per die in pool", () => {
        mockRoll(3, 5, 2);
        const results = engine.accumulate(3);
        expect(results).toHaveLength(3);
        expect(results.every(r => r.active === true)).toBe(true);
    });

    it("active is always true", () => {
        mockRoll(1, 2, 3, 4, 5);
        const results = engine.accumulate(5);
        expect(results.every(r => r.active)).toBe(true);
    });
});
