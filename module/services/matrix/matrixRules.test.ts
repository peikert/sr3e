import { describe, expect, it } from "vitest";
import {
    addSecuritySuccesses,
    applySecurityImpact,
    getReachedTriggers,
    manualRatedValue,
    recalculateAutomaticRatings,
    rollMatrixRatings,
} from "./matrixRules";
import type { MatrixHost, MatrixHostRunState, MatrixSecurityTrigger } from "./matrixTypes";

const triggers: MatrixSecurityTrigger[] = [
    { id: "trigger-3", threshold: 3, activateIcIds: ["ic-1"], description: "Probe" },
    { id: "trigger-7", threshold: 7, alarmState: "passive", activateIcIds: [], description: "Passive alarm" },
    { id: "trigger-12", threshold: 12, alarmState: "active", activateIcIds: [], description: "Active alarm" },
];

const host = {
    ic: [{ id: "ic-1", name: "Probe", rating: 5, category: "white", activation: "", notes: "" }],
    triggers,
} as MatrixHost;

const emptyState = (): MatrixHostRunState => ({
    alarmState: "none",
    subsystemBonus: 0,
    accounts: {},
    activeIcIds: [],
    pendingReactions: [],
});

describe("Matrix host ratings", () => {
    it("rolls Easy ratings with the documented formulas", () => {
        const ratings = rollMatrixRatings("easy", (sides) => sides);

        expect(ratings.securityValue).toEqual({ value: 6, source: "rolled", formula: "1d3+3" });
        expect(Object.values(ratings.subsystems)).toHaveLength(5);
        expect(Object.values(ratings.subsystems).every((rating) => rating.value === 10 && rating.formula === "1d3+7")).toBe(true);
    });

    it("rolls Average and Difficult ratings with the documented dice counts", () => {
        expect(rollMatrixRatings("average", () => 1).securityValue.value).toBe(7);
        expect(rollMatrixRatings("average", () => 1).subsystems.access.value).toBe(11);
        expect(rollMatrixRatings("difficult", () => 1).securityValue.value).toBe(8);
        expect(rollMatrixRatings("difficult", () => 1).subsystems.access.value).toBe(13);
    });

    it("rejects invalid injected die results", () => {
        expect(() => rollMatrixRatings("easy", () => 0)).toThrow(/expected an integer/);
    });

    it("marks manual values separately from generated ratings", () => {
        expect(manualRatedValue(20)).toEqual({ value: 20, source: "manual", formula: "Manual" });
    });

    it("recalculates generated ratings without overwriting manual overrides", () => {
        const current = rollMatrixRatings("easy", () => 1);
        current.securityValue = manualRatedValue(13);

        const recalculated = recalculateAutomaticRatings("difficult", current, () => 1);

        expect(recalculated.securityValue).toEqual({ value: 13, source: "manual", formula: "Manual" });
        expect(recalculated.subsystems.access).toEqual({ value: 13, source: "rolled", formula: "1d6+12" });
    });
});

describe("Matrix security account triggers", () => {
    it("adds all host successes, not only net successes", () => {
        expect(addSecuritySuccesses(4, 3)).toBe(7);
    });

    it("returns every trigger crossed by one event in ascending order", () => {
        expect(getReachedTriggers(2, 12, triggers).map((trigger) => trigger.id)).toEqual([
            "trigger-3",
            "trigger-7",
            "trigger-12",
        ]);
    });

    it("manual mode records account increases without applying trigger reactions", () => {
        const result = applySecurityImpact(host, emptyState(), "decker-1", 8, "manual");

        expect(result.state.accounts["decker-1"]).toBe(8);
        expect(result.state.alarmState).toBe("none");
        expect(result.state.activeIcIds).toEqual([]);
        expect(result.state.pendingReactions).toEqual([]);
    });

    it("supported mode queues crossed triggers for GM confirmation", () => {
        const result = applySecurityImpact(host, emptyState(), "decker-1", 8, "supported");

        expect(result.state.pendingReactions).toEqual([
            { accountKey: "decker-1", triggerId: "trigger-3" },
            { accountKey: "decker-1", triggerId: "trigger-7" },
        ]);
        expect(result.state.alarmState).toBe("none");
    });

    it("automatic mode applies all crossed triggers and the passive alarm modifier", () => {
        const result = applySecurityImpact(host, emptyState(), "decker-1", 8, "automatic");

        expect(result.state.alarmState).toBe("passive");
        expect(result.state.subsystemBonus).toBe(2);
        expect(result.state.activeIcIds).toEqual(["ic-1"]);
    });

    it("rejects negative security-account changes", () => {
        expect(() => addSecuritySuccesses(2, -1)).toThrow(/non-negative integer/);
    });
});
