import { describe, it, expect } from "vitest";
import { renderRollSummary, renderSimpleRollSummary, renderAdvancedRollSummary } from "./renderRollSummary";
import { renderContestOutcome } from "./renderContestOutcome";
import { renderResistancePrompt } from "./renderResistancePrompt";
import { renderResistanceOutcome } from "./renderResistanceOutcome";
import { renderDefenderPrompt } from "./renderDefenderPrompt";
import type { RollSnapshot } from "../../../services/combat/engine/types";
import type { ResistancePrep } from "../../../services/combat/engine/types";

function snap(results: number[], tn: number | null = 4, overrides: Record<string, unknown> = {}): RollSnapshot {
    return {
        terms: [{ results: results.map(r => ({ result: r, active: true })) }],
        options: { targetNumber: tn, tnBase: tn ?? undefined, tnMods: [], baseDice: results.length, poolDice: 0, karmaDice: 0, ...overrides },
        meta: { flavor: "Pistols", procedureKind: "firearm" },
    };
}

const actor = { name: "Deckard" };
const target = { name: "Ganger" };

const BOX_MAP: Record<string, number> = { l: 2, m: 4, s: 6, d: 10 };
const prep = (tnBase = 4, stage = "m", track = "physical"): ResistancePrep => ({
    familyKey: "firearm", weaponId: null, weaponName: "Predator",
    tnBase, tnMods: [], stagedStepBeforeResist: stage as never, trackKey: track as never,
    boxesIfUnresisted: BOX_MAP[stage] ?? 4,
});

describe("renderRollSummary", () => {
    it("marks successes with sr3e-success class", () => {
        const html = renderRollSummary(actor, snap([5, 3, 6], 4));
        expect(html).toContain('class="sr3e-die sr3e-success"');
        expect(html).toContain('class="sr3e-die sr3e-rerollable"');
    });
    it("shows success count", () => {
        const html = renderRollSummary(actor, snap([5, 6, 2], 4));
        expect(html).toContain("2 successes");
    });
    it("singular success", () => {
        const html = renderRollSummary(actor, snap([5, 2, 1], 4));
        expect(html).toContain("1 success");
        expect(html).not.toContain("1 successes");
    });
    it("open roll omits success count", () => {
        const html = renderRollSummary(actor, snap([5, 9, 3], null));
        expect(html).not.toContain("success");
        expect(html).toContain("open roll");
    });
    it("shows the adjusted highest die for an open test with defaulting", () => {
        const html = renderSimpleRollSummary(actor, snap([], null, { openTestDefaultingPenalty: 4 }), [
            { result: 1 }, { result: 9 }, { result: 4 },
        ]);
        expect(html).toContain("9 − 4 = 5");
    });
    it("shows pool breakdown with pool and karma dice", () => {
        const html = renderRollSummary(actor, snap([5], 4, { baseDice: 3, poolDice: 2, karmaDice: 1 }));
        expect(html).toContain("6 dice");
        expect(html).toContain("2 pool");
        expect(html).toContain("1 karma");
    });
    it("shows additive focus dice in pool breakdown", () => {
        const html = renderRollSummary(actor, snap([5], 4, { baseDice: 3, poolDice: 2, focusDice: 1, focusKey: "focus:f1", focusLabel: "Power Focus", karmaDice: 1 }));
        expect(html).toContain("7 dice");
        expect(html).toContain("2 pool");
        expect(html).toContain("1 focus (Power Focus)");
        expect(html).toContain("1 karma");
    });
    it("highlights only pool dice in simple and advanced rolls, including rerolls", () => {
        const roll = snap([], 4, { baseDice: 2, poolDice: 2, focusDice: 1, karmaDice: 1 });
        const results = [
            { result: 5 }, { result: 3 }, { result: 6, rerolled: true },
            { result: 1 }, { result: 5 }, { result: 2 }, { result: 4, bought: true },
        ];
        for (const html of [renderSimpleRollSummary(actor, roll, results), renderAdvancedRollSummary(actor, roll, results)]) {
            const dice = [...html.matchAll(/<span class="([^"]*)" data-die-index="(\d+)"/g)];
            expect(dice.filter(match => match[1]?.includes("sr3e-pool-die")).map(match => Number(match[2]))).toEqual([2, 3]);
            expect(html).toContain('<span class="sr3e-pool-label">2 pool</span>');
        }
        expect(renderAdvancedRollSummary(actor, roll, results)).toContain('class="sr3e-die sr3e-pool-die sr3e-success" data-die-index="2"');
    });
    it("does not mark dice as pool dice without a valid breakdown", () => {
        const roll = snap([4], 4, { baseDice: undefined, poolDice: 2 });
        expect(renderRollSummary(actor, roll)).not.toContain("sr3e-pool-die");
    });
    it("separates pool dice and labels their origin without changing reroll indices", () => {
        const roll = snap([], 4, { baseDice: 2, poolDice: 2, focusDice: 1, karmaDice: 1 });
        const results = [{ result: 5 }, { result: 3 }, { result: 2 }, { result: 6 }, { result: 4 }, { result: 1 }, { result: 4, bought: true }];
        for (const html of [renderSimpleRollSummary(actor, roll, results), renderAdvancedRollSummary(actor, roll, results)]) {
            const diceHtml = html.match(/<div class="sr3e-roll-dice">(.*?)<\/div>/)?.[1] ?? "";
            const parts = diceHtml.split('<span class="sr3e-dice-break" aria-hidden="true"></span>');
            expect(parts).toHaveLength(3);
            expect([...parts[0]!.matchAll(/data-die-index="(\d+)"/g)].map(m => m[1])).toEqual(["0", "1"]);
            expect([...parts[1]!.matchAll(/data-die-index="(\d+)"/g)].map(m => m[1])).toEqual(["2", "3"]);
            expect([...parts[2]!.matchAll(/data-die-index="(\d+)"/g)].map(m => m[1])).toEqual(["4", "5", "6"]);
            expect(parts[0]!.match(/data-tooltip="sr3e.chat.baseDie"/g)).toHaveLength(2);
            expect(parts[1]!.match(/data-tooltip="sr3e.chat.poolDie"/g)).toHaveLength(2);
            expect(parts[2]).not.toContain("data-tooltip=");
        }
    });
    it("avoids empty rows when all dice or no dice come from a pool", () => {
        const allPool = snap([3, 5], 4, { baseDice: 0, poolDice: 2 });
        const noPool = snap([3, 5], 4);
        expect(renderRollSummary(actor, allPool)).not.toContain("sr3e-dice-break");
        expect(renderRollSummary(actor, noPool)).not.toContain("sr3e-dice-break");
    });
    it("shows actor name and flavor", () => {
        const html = renderRollSummary(actor, snap([5], 4));
        expect(html).toContain("Deckard");
        expect(html).toContain("Pistols");
    });
    it("shows TN mods when present", () => {
        const roll = snap([5], 6, { tnBase: 4, tnMods: [{ name: "recoil", value: 2 }], targetNumber: 6 });
        const html = renderRollSummary(actor, roll);
        expect(html).toContain("recoil");
        expect(html).toContain("TN 6");
    });
    it("shows generic spellcasting metadata", () => {
        const html = renderRollSummary(actor, snap([5], 4, {
            spell: {
                force: 5,
                type: "mana",
                category: "combat",
                exclusive: true,
                fetishLimited: true,
                targeting: { kind: "attribute", targetAttribute: "body", resistanceAttribute: "willpower" },
            },
        }));
        expect(html).toContain("Force 5");
        expect(html).toContain("TN: body; resists: willpower");
        expect(html).toContain("exclusive");
        expect(html).toContain("fetish");
    });
    it("shows a computed effect tag when present", () => {
        const html = renderRollSummary(actor, snap([5], 4, {
            spell: { force: 5, type: "mana", category: "illusion", effectTag: "TN Modifier: 3" },
        }));
        expect(html).toContain("TN Modifier: 3");
    });
});

describe("renderContestOutcome", () => {
    it("shows initiator and target names", () => {
        const html = renderContestOutcome({ initiator: actor, target, weaponName: "Predator", initiatorRoll: snap([5, 5], 4), targetRoll: snap([3, 2], 4), netSuccesses: 2 });
        expect(html).toContain("Deckard");
        expect(html).toContain("Ganger");
    });
    it("attacker wins line", () => {
        const html = renderContestOutcome({ initiator: actor, target, weaponName: "Predator", initiatorRoll: snap([5], 4), targetRoll: snap([2], 4), netSuccesses: 1 });
        expect(html).toContain("Deckard wins");
        expect(html).toContain("1 net success");
    });
    it("defender wins line", () => {
        const html = renderContestOutcome({ initiator: actor, target, weaponName: "Predator", initiatorRoll: snap([2], 4), targetRoll: snap([5], 4), netSuccesses: -1 });
        expect(html).toContain("Ganger wins");
    });
    it("tie line", () => {
        const html = renderContestOutcome({ initiator: actor, target, weaponName: "Predator", initiatorRoll: snap([5], 4), targetRoll: snap([5], 4), netSuccesses: 0 });
        expect(html).toContain("Tie");
    });
});

describe("renderDefenderPrompt", () => {
    it("shows spell resistance action for spell contests", () => {
        const html = renderDefenderPrompt("c1", "Ganger", "Mage", "Manabolt", "spell-resistance");
        expect(html).toContain("Mage casts Manabolt at you");
        expect(html).toContain('data-responder="spell-resistance"');
    });
});

describe("renderResistancePrompt", () => {
    it("contains resist button", () => {
        expect(renderResistancePrompt(prep(), target, "Predator")).toContain("sr3e-resist-damage-button");
    });
    it("shows damage level label", () => {
        expect(renderResistancePrompt(prep(4, "s"), target, "Predator")).toContain("Serious");
    });
    it("shows TN", () => {
        expect(renderResistancePrompt(prep(5), target, "Predator")).toContain("TN 5");
    });
    it("shows weapon name", () => {
        expect(renderResistancePrompt(prep(), target, "AK-97")).toContain("AK-97");
    });
    it("shows TN mod breakdown when present", () => {
        const p = { ...prep(), tnMods: [{ name: "armor-pen", value: -2 }] };
        const html = renderResistancePrompt(p, target, "Predator");
        expect(html).toContain("armor-pen");
    });
});

describe("renderResistanceOutcome", () => {
    const outcome = { applied: true, finalStep: "l" as never, trackKey: "physical" as never, boxes: 1, notes: [] };
    const roll = (results: Array<{ result: number }> = [{ result: 3 }]) => ({
        actorName: "Ganger",
        options: { targetNumber: 4 },
        meta: { flavor: "Resist", procedureKind: "resistance" },
        results,
    });

    it("shows successes vs TN", () => {
        expect(renderResistanceOutcome(roll(), outcome, prep(), 2, 4)).toContain("2 successes vs TN 4");
    });
    it("shows staging arrow", () => {
        expect(renderResistanceOutcome(roll(), outcome, prep(4, "m"), 2, 4)).toContain("Moderate → Light");
    });
    it("shows takes-no-damage when staged off", () => {
        const o = { ...outcome, applied: false, finalStep: null, boxes: 0 };
        expect(renderResistanceOutcome(roll(), o, prep(), 4, 4)).toContain("takes no damage");
    });
    it("shows damage taken with defender name", () => {
        expect(renderResistanceOutcome(roll(), outcome, prep(), 2, 4)).toContain("Ganger will take 1 box");
    });
    it("includes a Done button to apply the damage", () => {
        expect(renderResistanceOutcome(roll(), outcome, prep(), 2, 4)).toContain("data-resistance-done");
    });
});
