import { describe, expect, it } from "vitest";
import { buildUnarmedAttack, findUnarmedSkillId } from "./unarmedAttack";

const skill = { id: "sk1", name: "Unarmed Combat", type: "skill", system: { skillType: "active", activeSkill: { value: 4, linkedAttribute: "strength" } } };
const claws = (rating: number) => ({ id: "p1", type: "adeptpower", system: { isActive: true, rating, specialEffects: ["killingHands"] } });

const actor = (extra: unknown[] = []) => {
    const contents = [skill, ...extra] as never[];
    return {
        id: "a1",
        system: { attributes: { strength: { value: 5 } } },
        items: { contents, get: (id: string) => (contents as { id: string }[]).find((i) => i.id === id) },
    } as never;
};

describe("unarmed attack", () => {
    it("finds the unarmed skill by name", () => {
        expect(findUnarmedSkillId(actor())).toBe("sk1");
    });

    it("deals (Strength)M stun by default", () => {
        const setup = buildUnarmedAttack(actor(), "stun");
        expect(setup.rollState.dice).toBe(4);
        expect(setup.exportFn?.().damage).toMatchObject({ power: 5, damageType: "mstun" });
    });

    it("deals physical damage at the Killing Hands step", () => {
        const setup = buildUnarmedAttack(actor([claws(3)]), "killing");
        expect(setup.exportFn?.().damage).toMatchObject({ power: 5, damageType: "s" });
    });

    it("falls back to stun when no Killing Hands power is owned", () => {
        const setup = buildUnarmedAttack(actor(), "killing");
        expect(setup.exportFn?.().damage).toMatchObject({ damageType: "mstun" });
    });
});
