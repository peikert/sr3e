import { describe, it, expect } from "vitest";
import { buildResistance, resolveResistance } from "./resistanceEngine";
import type { DamagePacket } from "./damagePacket";

const basePacket = (overrides: Partial<DamagePacket> = {}): DamagePacket => ({
    power: 8, damageType: "m", levelDelta: 0,
    attackTNAdd: 0, resistTNAdd: 0,
    armorUse: "ballistic",
    armorMult: { ballistic: 1, impact: 1 },
    notes: [],
    ...overrides,
});

const defender = (ballistic = 0, impact = 0) => ({
    items: {
        contents: ballistic === 0 && impact === 0 ? [] : [
            { type: "wearable", flags: { sr3e: { isEquipped: true } }, system: { ballistic, impact } },
        ],
    },
});

describe("buildResistance", () => {
    it("standard physical — correct TN and track", () => {
        const build = buildResistance(defender(4), basePacket(), 0);
        expect(build.trackKey).toBe("physical");
        expect(build.tn).toBe(4); // max(2, 8 - 4)
    });

    it("stun track from damageType", () => {
        const build = buildResistance(defender(4), basePacket({ damageType: "mstun" }), 0);
        expect(build.trackKey).toBe("stun");
    });

    it("TN floor at 2", () => {
        const build = buildResistance(defender(20), basePacket(), 0);
        expect(build.tn).toBe(2);
    });

    it("flechette unarmored — step staged up", () => {
        const build = buildResistance(defender(0, 0), basePacket({ notes: ["flechette"] }), 0);
        expect(build.armor.armorType).toBe("flechette-unarmored");
        expect(build.stagedStepBeforeResist).toBe("s"); // m staged up by 1 → s
    });

    it("flechette armored — max(ballistic, 2×impact)", () => {
        // ballistic=4, impact=3 → max(4, 6) = 6
        const build = buildResistance(defender(4, 3), basePacket({ notes: ["flechette"] }), 0);
        expect(build.armor.armorType).toBe("flechette");
        expect(build.armor.effective).toBe(6);
    });

    it("hollow point unarmored — power +2 more (total +3)", () => {
        const build = buildResistance(defender(0, 0), basePacket({ power: 9, notes: ["hollowPoint"] }), 0);
        expect(build.tn).toBe(11);
    });

    it("hollow point armored — ballistic + impact reduce power", () => {
        const build = buildResistance(defender(4, 3), basePacket({ power: 9, notes: ["hollowPoint"] }), 0);
        expect(build.tn).toBe(2); // 9 - 7
    });
});

describe("buildResistance vs vehicles", () => {
    const vehicle = (armor: number) => ({ type: "mechanical", system: { armor: { value: armor, mod: 0 } }, items: { contents: [] } });

    it("normal weapon: power halved, level lowered, armor subtracted", () => {
        const build = buildResistance(vehicle(2), basePacket({ power: 12, damageType: "s" }), 0);
        expect(build.stagedStepBeforeResist).toBe("m");
        expect(build.tn).toBe(4); // 12/2 - 2
        expect(build.noEffect).toBe(false);
    });

    it("light weapon has no effect", () => {
        const build = buildResistance(vehicle(0), basePacket({ damageType: "l" }), 0);
        expect(build.noEffect).toBe(true);
        expect(resolveResistance(build, 0).applied).toBe(false);
    });

    it("power not above armor has no effect", () => {
        expect(buildResistance(vehicle(5), basePacket({ power: 10 }), 0).noEffect).toBe(true);
    });

    it("AV: power and level unchanged, half armor (rounded down)", () => {
        const build = buildResistance(vehicle(5), basePacket({ power: 12, damageType: "s", notes: ["av"] }), 0);
        expect(build.stagedStepBeforeResist).toBe("s");
        expect(build.tn).toBe(10); // 12 - floor(5/2)
    });
});

describe("resolveResistance", () => {
    it("staged off returns applied=false, boxes=0", () => {
        const build = buildResistance(defender(4), basePacket({ damageType: "l" }), 0);
        const result = resolveResistance(build, 6); // 6 body → −3 stages, staged off
        expect(result.applied).toBe(false);
        expect(result.boxes).toBe(0);
    });

    it("surviving damage returns correct boxes", () => {
        const build = buildResistance(defender(0), basePacket({ damageType: "s" }), 0);
        const result = resolveResistance(build, 0);
        expect(result.applied).toBe(true);
        expect(result.boxes).toBe(6);
    });
});
