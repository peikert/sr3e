import { describe, expect, it } from "vitest";
import { createMatrixHost, createMatrixRun } from "./matrixData";
import { addRunParticipant, revealHost, revealLink, setEntryLocation } from "./matrixNavigation";
import { resolveDirectHostLogin, resolveHostTransition, resolveMatrixSystemTest, updateDirectHostLoginAfterReroll, updateHostTransitionAfterReroll } from "./matrixSystemTest";

function fixture(mode: "manual" | "supported" | "automatic" = "manual") {
    const host = createMatrixHost("host", "Secret host", "easy", "blue", () => 1);
    host.networkNodes = [{
        id: "jackpoint", kind: "access", name: "Jackpoint", description: "",
        securityNotes: "", hiddenFromPlayers: false,
    }];
    host.triggers = [{ id: "alarm", threshold: 2, description: "", alarmState: "passive", activateIcIds: [] }];
    const run = addRunParticipant(createMatrixRun("run", "Run", [host.id], mode), "actor");
    const input = {
        eventId: "test-1", actorId: "actor", actorName: "Decker", hostId: host.id,
        nodeId: "jackpoint", deckerSuccesses: 2, systemSuccesses: 2,
    };
    return { host, run, input };
}

describe("Matrix system-test outcomes", () => {
    it("requires a decker success and wins a nonzero tie", () => {
        expect(resolveMatrixSystemTest(0, 0).successful).toBe(false);
        expect(resolveMatrixSystemTest(2, 2).successful).toBe(true);
        expect(resolveMatrixSystemTest(1, 2).successful).toBe(false);
        expect(resolveMatrixSystemTest(3, 2).successful).toBe(true);
    });

    describe("connected host transition", () => {
        function setup() {
            const from = createMatrixHost("from", "Source", "easy", "blue", () => 1);
            const to = createMatrixHost("to", "Destination", "easy", "blue", () => 1);
            from.linkedHostIds = [to.id];
            const hosts = [from, to];
            let run = createMatrixRun("run", "Run", ["from", "to"], "supported");
            run = revealLink(revealHost(revealHost(run, "from"), "to"), hosts, "from", "to");
            run = setEntryLocation(run, "actor", "from");
            const input = {
                eventId: "message", actorId: "actor", actorName: "Decker", fromHostId: "from", hostId: "to",
                deckerSuccesses: 1, systemSuccesses: 2,
            };
            return { hosts, run, input };
        }

        it("books security on failure and moves on a successful karma reroll without another charge", () => {
            const { run, hosts, input } = setup();
            const first = resolveHostTransition(run, hosts, input);
            expect(first.run.navigation?.locations.actor).toBe("from");
            expect(first.run.hostStates.to?.accounts.actor).toBe(2);
            const second = updateHostTransitionAfterReroll(first.run, hosts, { ...input, deckerSuccesses: 2 });
            expect(second.navigation?.locations.actor).toBe("to");
            expect(second.hostStates.to?.accounts.actor).toBe(2);
            expect(second.events).toHaveLength(1);
            expect(updateHostTransitionAfterReroll(second, hosts, { ...input, deckerSuccesses: 3 })).toBe(second);
        });

        it("rejects stale paths on both initial rolls and rerolls", () => {
            const { run, hosts, input } = setup();
            expect(() => resolveHostTransition(run, hosts, { ...input, fromHostId: "other" })).toThrow();
            const first = resolveHostTransition(run, hosts, input);
            expect(() => updateHostTransitionAfterReroll(first.run, hosts, { ...input, fromHostId: "other" })).toThrow();
            const unlinked = { ...first.run, navigation: { ...first.run.navigation!, knownLinks: [] } };
            expect(() => updateHostTransitionAfterReroll(unlinked, hosts, { ...input, deckerSuccesses: 2 })).toThrow();
        });

        it("does not apply an obsolete reroll after another login attempt", () => {
            const { run, hosts, input } = setup();
            const first = resolveHostTransition(run, hosts, input).run;
            const second = resolveHostTransition(first, hosts, { ...input, eventId: "later" }).run;
            expect(updateHostTransitionAfterReroll(second, hosts, { ...input, deckerSuccesses: 2 })).toBe(second);
        });
    });

    it("rejects invalid success counts", () => {
        expect(() => resolveMatrixSystemTest(-1, 0)).toThrow();
        expect(() => resolveMatrixSystemTest(1, 1.5)).toThrow();
        expect(() => resolveMatrixSystemTest(NaN, 0)).toThrow();
    });
});

describe("direct Matrix host login resolution", () => {
    it("records all system successes, enters and reveals the host on a tie", () => {
        const { host, run, input } = fixture("supported");
        const outcome = resolveDirectHostLogin(run, [host], input);
        expect(outcome.result.successful).toBe(true);
        expect(outcome.run.navigation?.locations.actor).toBe(host.id);
        expect(outcome.run.navigation?.knownHostIds).toEqual([host.id]);
        expect(outcome.run.hostStates.host?.accounts.actor).toBe(2);
        expect(outcome.run.hostStates.host?.pendingReactions).toEqual([{ accountKey: "actor", triggerId: "alarm" }]);
        expect(outcome.triggeredThresholds).toEqual([2]);
    });

    it("records security successes on failure without revealing or entering the host", () => {
        const { host, run, input } = fixture("automatic");
        const outcome = resolveDirectHostLogin(run, [host], { ...input, deckerSuccesses: 1 });
        expect(outcome.result.successful).toBe(false);
        expect(outcome.run.navigation?.locations.actor).toBeUndefined();
        expect(outcome.run.navigation?.knownHostIds).toEqual([]);
        expect(outcome.run.hostStates.host?.accounts.actor).toBe(2);
        expect(outcome.run.hostStates.host?.alarmState).toBe("passive");
    });

    it("does not enter on a zero-success tie, but initializes the security account", () => {
        const { host, run, input } = fixture();
        const outcome = resolveDirectHostLogin(run, [host], { ...input, deckerSuccesses: 0, systemSuccesses: 0 });
        expect(outcome.result.successful).toBe(false);
        expect(outcome.run.navigation?.locations.actor).toBeUndefined();
        expect(outcome.run.hostStates.host?.accounts.actor).toBe(0);
    });

    it("uses the existing shared grid account", () => {
        const { host, run, input } = fixture();
        host.gridId = "grid";
        run.gridAccounts = { grid: { actor: 3 } };
        const outcome = resolveDirectHostLogin(run, [host], input);
        expect(outcome.run.gridAccounts?.grid?.actor).toBe(5);
        expect(outcome.run.hostStates.host?.accounts.actor).toBeUndefined();
    });

    it("does not apply the same event twice", () => {
        const { host, run, input } = fixture();
        const outcome = resolveDirectHostLogin(run, [host], { ...input, deckerSuccesses: 0 });
        expect(() => resolveDirectHostLogin(outcome.run, [host], input)).toThrow(/already been recorded/);
    });

    it("reuses the security roll when a Karma reroll changes a failure to a success", () => {
        const { host, run, input } = fixture("supported");
        const initial = resolveDirectHostLogin(run, [host], { ...input, deckerSuccesses: 1 });
        const updated = updateDirectHostLoginAfterReroll(initial.run, [host], { ...input, deckerSuccesses: 2 });
        expect(updated.navigation?.locations.actor).toBe(host.id);
        expect(updated.hostStates.host?.accounts.actor).toBe(2);
        expect(updated.hostStates.host?.pendingReactions).toHaveLength(1);
        expect(updated.events).toHaveLength(1);
        expect(updated.events[0]?.result).toBe("2 / 2");
        expect(updateDirectHostLoginAfterReroll(updated, [host], { ...input, deckerSuccesses: 3 })).toBe(updated);
    });

    it("rejects hidden or invalid entry points and unassigned participants", () => {
        const { host, run, input } = fixture();
        host.networkNodes[0]!.hiddenFromPlayers = true;
        expect(() => resolveDirectHostLogin(run, [host], input)).toThrow(/Jackpoint/);
        host.networkNodes[0]!.hiddenFromPlayers = false;
        expect(() => resolveDirectHostLogin(run, [host], { ...input, actorId: "unknown" })).toThrow(/participant/);
        expect(() => resolveDirectHostLogin(run, [host], { ...input, nodeId: "missing" })).toThrow(/Jackpoint/);
    });

    it("allows only explicitly configured devices as direct entry points", () => {
        const { host, run, input } = fixture();
        host.networkNodes = [{
            id: "camera", kind: "device", name: "Camera", description: "", securityNotes: "",
            hiddenFromPlayers: false,
        }];
        const deviceLogin = { ...input, nodeId: "camera" };
        expect(() => resolveDirectHostLogin(run, [host], deviceLogin)).toThrow(/Jackpoint/);
        host.networkNodes[0]!.directHostEntry = true;
        const failed = resolveDirectHostLogin(run, [host], { ...deviceLogin, deckerSuccesses: 1 });
        expect(failed.run.hostStates.host?.accounts.actor).toBe(2);
        expect(failed.run.navigation?.locations.actor).toBeUndefined();
        const succeeded = updateDirectHostLoginAfterReroll(failed.run, [host], { ...deviceLogin, deckerSuccesses: 2 });
        expect(succeeded.navigation?.locations.actor).toBe("host");
        expect(succeeded.navigation?.knownHostIds).toEqual(["host"]);
        expect(succeeded.events).toHaveLength(1);
        host.networkNodes[0]!.directHostEntry = false;
        expect(() => updateDirectHostLoginAfterReroll(failed.run, [host], { ...deviceLogin, deckerSuccesses: 2 })).toThrow();
    });
});
