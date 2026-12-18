import { describe, expect, it } from "vitest";
import { getTokenResourceBars } from "./tokenResourceBars";

describe("getTokenResourceBars", () => {
    it("shows Karma Pool and remaining health boxes as current/max", () => {
        expect(getTokenResourceBars({
            system: {
                karma: { karmaPool: { value: 7 }, karmaPoolCeiling: 10 },
                health: { stun: { value: 3 }, physical: { value: 6 } },
            },
        })).toEqual([
            { value: 7, max: 10, color: 0x4b286f },
            { value: 7, max: 10, color: 0x153f75 },
            { value: 4, max: 10, color: 0x1e5a37 },
        ]);
    });

    it("clamps health damage to the ten-box track and keeps a nonnegative Karma Pool", () => {
        expect(getTokenResourceBars({
            system: {
                karma: { karmaPool: { value: -2 }, karmaPoolCeiling: 0 },
                health: { stun: { value: 12 }, physical: { value: -1 } },
            },
        })).toEqual([
            { value: 0, max: 0, color: 0x4b286f },
            { value: 0, max: 10, color: 0x153f75 },
            { value: 10, max: 10, color: 0x1e5a37 },
        ]);
    });
});
