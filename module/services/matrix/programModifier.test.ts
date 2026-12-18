import { describe, expect, it } from "vitest";
import { programTargetNumberModifier } from "./programModifier";

describe("programTargetNumberModifier", () => {
    it.each([
        [{ value: 3 }, -3],
        [{ value: -3 }, -3],
        [{ value: 3, mod: 2 }, -5],
        [{ value: -3, mod: 1 }, -2],
        [{ value: 0 }, 0],
        [undefined, 0],
    ])("converts %o to a TN reduction of %i", (source, expected) => {
        expect(programTargetNumberModifier(source)).toBe(expected);
    });
});
