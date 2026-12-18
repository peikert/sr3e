import { afterEach, expect, it, vi } from "vitest";
import { shieldingTargetNumberModifier } from "./shieldingTargets";

afterEach(() => vi.unstubAllGlobals());

it("adds each protector's capped shielding modifier for the target", () => {
    const mage = (grade: number, sorcery: number, spellPool: number) => ({
        system: { attributes: { initiationGrade: { total: grade } } },
        getFlag: () => ({ spellDefense: null, shielding: { tokenUuids: ["Scene.s.Token.t"], sorcery, spellPool }, sorcerySpent: 0 }),
    });
    vi.stubGlobal("game", { actors: [mage(3, 2, 2), mage(2, 1, 0)] });
    expect(shieldingTargetNumberModifier({ id: "t", scene: { id: "s" } })).toBe(4);
    expect(shieldingTargetNumberModifier({ id: "other", scene: { id: "s" } })).toBe(0);
});
