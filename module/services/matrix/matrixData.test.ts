import { describe, expect, it } from "vitest";
import {
    applyMatrixSecurityProfile,
    completeMatrixRun,
    confirmMatrixSecurityReaction,
    createMatrixGrid,
    createMatrixHost,
    createMatrixRun,
    createMatrixRunDraft,
    createMatrixSecurityProfile,
    ensureMatrixSecurityAccount,
    fireMatrixTrigger,
    setMatrixAccountOverride,
    recordMatrixSecurityEvent,
    matrixSecurityAccounts,
    linkMatrixHosts,
    removeNetworkNode,
    resetMatrixHostRunState,
    resetMatrixRun,
    setMatrixAlarmStateOverride,
    setMatrixIcActive,
    setMatrixRunHosts,
    startMatrixRun,
    unlinkMatrixHost,
} from "./matrixData";
import { manualRatedValue } from "./matrixRules";
import type { MatrixHost, MatrixNetworkNode } from "./matrixTypes";

function makeHost(): MatrixHost {
    return createMatrixHost("host-1", "Test Host", "easy", "blue", () => 1);
}

describe("Matrix host data", () => {
    it("resets the entire active run while retaining all assigned deckers and configuration", () => {
        const run = createMatrixRun("run", "Run", ["a", "b"], "supported");
        run.hostStates.a = {
            alarmState: "active", subsystemBonus: 2, accounts: { actor: 5 },
            activeIcIds: ["ic"], pendingReactions: [{ accountKey: "actor", triggerId: "trigger" }],
        };
        run.gridAccounts = { grid: { actor: 7 } };
        run.navigation = {
            knownHostIds: ["a", "b"], knownLinks: [{ from: "a", to: "b" }],
            locations: { actor: "a", legacy: "b" }, participantActorIds: ["actor", "waiting"],
            knownNetworkNodes: [{ hostId: "a", nodeId: "secret" }],
            readFiles: [{ hostId: "a", nodeId: "secret" }],
        };
        run.events = [{
            id: "event", timestamp: 1, round: "", hostId: "a", accountKey: "actor",
            userName: "Decker", matrixAction: "Test", result: "", securityImpact: 5, reaction: "",
            icId: "", alarmStateAfter: "active", gmNote: "",
        }];

        const reset = resetMatrixRun(run, 100);

        expect(reset).toMatchObject({
            status: "active", hostIds: ["a", "b"], reactionMode: "supported", resetAt: 100,
            gridAccounts: {}, events: [],
            navigation: {
                knownHostIds: [], knownLinks: [], locations: {},
                participantActorIds: ["actor", "waiting", "legacy"],
            },
        });
        expect(reset.navigation?.knownNetworkNodes).toBeUndefined();
        expect(reset.navigation?.readFiles).toBeUndefined();
        for (const hostId of run.hostIds) expect(reset.hostStates[hostId]).toEqual({
            alarmState: "none", subsystemBonus: 0, accounts: {}, activeIcIds: [], pendingReactions: [],
        });
        expect(run.navigation?.locations.actor).toBe("a");
        expect(() => resetMatrixRun({ ...run, status: "completed" })).toThrow();
    });

    it("creates a host with generated values and empty editable network/security data", () => {
        const host = makeHost();

        expect(host.ratings.securityValue.value).toBe(4);
        expect(host.ratings.subsystems.access.value).toBe(8);
        expect(host.networkNodes).toEqual([]);
        expect(host.triggers).toEqual([]);
    });

    it("applies profile defaults while preserving manually overridden ratings", () => {
        const host = makeHost();
        host.ratings.securityValue = manualRatedValue(15);
        const profile = {
            ...createMatrixSecurityProfile("profile-1", "High Security"),
            entryClass: "difficult" as const,
            securityCode: "red" as const,
        };

        const updated = applyMatrixSecurityProfile(host, profile);

        expect(updated.entryClass).toBe("difficult");
        expect(updated.securityCode).toBe("red");
        expect(updated.ratings.securityValue).toEqual(manualRatedValue(15));
        expect(updated.ratings.subsystems.access.value).toBeGreaterThan(0);
    });

    it("removes a network node and its connections", () => {
        const node: MatrixNetworkNode = {
            id: "node-1",
            kind: "host",
            name: "Main host",
            description: "",
            securityNotes: "",
            hiddenFromPlayers: true,
        };
        const host = {
            ...makeHost(),
            networkNodes: [node],
            networkConnections: [{ id: "edge-1", fromNodeId: node.id, toNodeId: "node-2", label: "" }],
        };

        const updated = removeNetworkNode(host, node.id);

        expect(updated.networkNodes).toEqual([]);
        expect(updated.networkConnections).toEqual([]);
    });

    it("rejects deletion of a network node that does not exist", () => {
        expect(() => removeNetworkNode(makeHost(), "missing")).toThrow(/does not exist/);
    });

    it("stores outgoing host connections as editable links", () => {
        const host = makeHost();
        const linked = linkMatrixHosts(host, "host-2");

        expect(linked.linkedHostIds).toEqual(["host-2"]);
        expect(unlinkMatrixHost(linked, "host-2").linkedHostIds).toEqual([]);
    });
});

describe("Matrix run data", () => {
    it("allows saving an empty draft, assigns hosts, and requires a host before starting", () => {
        const draft = createMatrixRunDraft("run-1", "Test Run", "supported");

        expect(draft.status).toBe("draft");
        expect(draft.hostIds).toEqual([]);
        expect(() => startMatrixRun(draft)).toThrow(/at least one host/);

        const withHosts = setMatrixRunHosts(draft, ["host-1", "host-1", "host-2"]);
        expect(withHosts.hostIds).toEqual(["host-1", "host-2"]);
        const started = startMatrixRun(withHosts, 123);

        expect(started.status).toBe("active");
        expect(started.startedAt).toBe(123);
        expect(started.currentHostId).toBe("host-1");
        expect(Object.keys(started.hostStates)).toEqual(["host-1", "host-2"]);
        expect(started.reactionMode).toBe("supported");
    });

    it("only allows host assignments to drafts", () => {
        const activeRun = createMatrixRun("run-1", "Test Run", ["host-1"]);
        expect(() => setMatrixRunHosts(activeRun, ["host-2"])).toThrow(/draft/);
    });

    it("records an event, tracks account successes, and records the post-event alarm state", () => {
        const host = makeHost();
        host.ic.push({ id: "ic-1", name: "Probe", rating: 4, category: "white", activation: "", notes: "" });
        host.triggers.push({
            id: "trigger-1",
            threshold: 2,
            alarmState: "passive",
            activateIcIds: ["ic-1"],
            description: "First trigger",
        });
        const run = createMatrixRun("run-1", "Test Run", [host.id], "automatic");

        const result = recordMatrixSecurityEvent(run, host, {
            id: "event-1",
            round: "2",
            accountKey: "actor-1",
            userName: "Decker",
            matrixAction: "Illegal login",
            result: "Host scored 2 successes",
            securityImpact: 2,
            reaction: "Probe IC activated",
            icId: "ic-1",
            gmNote: "Test",
        });

        expect(result.run.hostStates[host.id]?.accounts["actor-1"]).toBe(2);
        expect(result.run.hostStates[host.id]?.alarmState).toBe("passive");
        expect(result.run.hostStates[host.id]?.activeIcIds).toEqual(["ic-1"]);
        expect(result.event.alarmStateAfter).toBe("passive");
        expect(result.triggeredThresholds).toEqual([2]);
    });

    it("shares one security account across grid hosts for the duration of a run", () => {
        const firstHost = { ...makeHost(), id: "host-1", gridId: "grid-1" };
        const secondHost = { ...makeHost(), id: "host-2", gridId: "grid-1" };
        const run = createMatrixRun("run-1", "Test Run", [firstHost.id, secondHost.id]);

        const firstEvent = recordMatrixSecurityEvent(run, firstHost, {
            id: "event-1", accountKey: "actor-1", userName: "Decker", round: "1",
            matrixAction: "Illegal login", result: "", securityImpact: 2, reaction: "", icId: "", gmNote: "",
        });
        const secondEvent = recordMatrixSecurityEvent(firstEvent.run, secondHost, {
            id: "event-2", accountKey: "actor-1", userName: "Decker", round: "2",
            matrixAction: "Illegal test", result: "", securityImpact: 3, reaction: "", icId: "", gmNote: "",
        });

        expect(secondEvent.run.gridAccounts?.["grid-1"]?.["actor-1"]).toBe(5);
        expect(matrixSecurityAccounts(secondEvent.run, firstHost)["actor-1"]).toBe(5);
        expect(matrixSecurityAccounts(secondEvent.run, secondHost)["actor-1"]).toBe(5);
        expect(secondEvent.run.hostStates[firstHost.id]?.accounts).toEqual({});
        expect(secondEvent.run.hostStates[secondHost.id]?.accounts).toEqual({});
        expect(createMatrixGrid("grid-1", "Seattle LTG")).toEqual({ id: "grid-1", name: "Seattle LTG" });
    });

    it("initializes a zero security account without overwriting an existing grid account", () => {
        const host = { ...makeHost(), gridId: "grid-1" };
        const run = createMatrixRun("run-1", "Test Run", [host.id]);

        const initialized = ensureMatrixSecurityAccount(run, host, "actor-1");
        const existing = ensureMatrixSecurityAccount({
            ...initialized,
            gridAccounts: { "grid-1": { "actor-1": 3 } },
        }, host, "actor-1");

        expect(initialized.gridAccounts?.["grid-1"]).toEqual({ "actor-1": 0 });
        expect(existing.gridAccounts?.["grid-1"]).toEqual({ "actor-1": 3 });
    });

    it("resets a grid security account shared by its hosts", () => {
        const host = { ...makeHost(), gridId: "grid-1" };
        const run = createMatrixRun("run-1", "Test Run", [host.id]);
        const logged = recordMatrixSecurityEvent(run, host, {
            id: "event-1", accountKey: "actor-1", userName: "Decker", round: "1",
            matrixAction: "Illegal login", result: "", securityImpact: 4, reaction: "", icId: "", gmNote: "",
        }).run;

        const reset = resetMatrixHostRunState(logged, host.id, "event-2", host.gridId);

        expect(reset.gridAccounts?.["grid-1"]).toEqual({});
        expect(reset.events.at(-1)?.securityImpact).toBe(-4);
    });

    it("manually resets host run state and leaves a chronological audit event", () => {
        const host = makeHost();
        const run = createMatrixRun("run-1", "Test Run", [host.id]);
        const logged = recordMatrixSecurityEvent(run, host, {
            id: "event-1",
            round: "",
            accountKey: "actor-1",
            userName: "Decker",
            matrixAction: "Test",
            result: "",
            securityImpact: 4,
            reaction: "",
            icId: "",
            gmNote: "",
        }).run;

        const reset = resetMatrixHostRunState(logged, host.id, "event-2");

        expect(reset.hostStates[host.id]?.accounts).toEqual({});
        expect(reset.events.at(-1)?.securityImpact).toBe(-4);
        expect(reset.events.at(-1)?.result).toBe("GM override");
    });

    it("logs GM-confirmed reactions and applies the configured effects", () => {
        const host = makeHost();
        host.ic.push({ id: "ic-1", name: "Probe", rating: 4, category: "white", activation: "", notes: "" });
        host.triggers.push({
            id: "trigger-1",
            threshold: 1,
            alarmState: "passive",
            activateIcIds: ["ic-1"],
            description: "First trigger",
        });
        const run = createMatrixRun("run-1", "Test Run", [host.id], "supported");
        const logged = recordMatrixSecurityEvent(run, host, {
            id: "event-1",
            accountKey: "actor-1",
            userName: "Decker",
            round: "1",
            matrixAction: "Illegal login",
            result: "1 success",
            securityImpact: 1,
            reaction: "",
            icId: "",
            gmNote: "",
        }).run;

        const confirmed = confirmMatrixSecurityReaction(logged, host, "actor-1", "trigger-1", "event-2");

        expect(confirmed.hostStates[host.id]?.alarmState).toBe("passive");
        expect(confirmed.hostStates[host.id]?.activeIcIds).toEqual(["ic-1"]);
        expect(confirmed.hostStates[host.id]?.pendingReactions).toEqual([]);
        expect(confirmed.events.at(-1)?.userName).toBe("Decker");
    });

    it("logs GM alarm and IC overrides", () => {
        const host = makeHost();
        host.ic.push({ id: "ic-1", name: "Killer", rating: 4, category: "white", activation: "", notes: "" });
        const run = createMatrixRun("run-1", "Test Run", [host.id]);

        const alarmSet = setMatrixAlarmStateOverride(run, host.id, "active", "event-1");
        const icSet = setMatrixIcActive(alarmSet, host, "ic-1", true, "event-2");

        expect(icSet.hostStates[host.id]?.subsystemBonus).toBe(2);
        expect(icSet.hostStates[host.id]?.activeIcIds).toEqual(["ic-1"]);
        expect(icSet.events.map((event) => event.matrixAction)).toEqual([
            "Manual alarm-state override",
            "Manual IC activation",
        ]);
    });

    it("lets the GM lower an account and fire a trigger manually", () => {
        const host = makeHost();
        host.ic.push({ id: "ic-1", name: "Killer", rating: 4, category: "white", activation: "", notes: "" });
        host.triggers.push({ id: "trigger-1", threshold: 3, alarmState: "passive", activateIcIds: ["ic-1"], description: "" });
        const run = createMatrixRun("run-1", "Test Run", [host.id], "manual");
        const logged = recordMatrixSecurityEvent(run, host, {
            id: "event-1", round: "", accountKey: "a", userName: "A", matrixAction: "x",
            result: "", securityImpact: 2, reaction: "", icId: "", gmNote: "",
        }).run;

        const lowered = setMatrixAccountOverride(logged, host.id, "a", 1, "event-2");
        const fired = fireMatrixTrigger(lowered, host, "trigger-1", "event-3");

        expect(lowered.hostStates[host.id]?.accounts.a).toBe(1);
        expect(lowered.events.at(-1)?.securityImpact).toBe(-1);
        expect(fired.hostStates[host.id]?.alarmState).toBe("passive");
        expect(fired.hostStates[host.id]?.activeIcIds).toEqual(["ic-1"]);
    });

    it("archives a run without losing its events", () => {
        const host = makeHost();
        const run = createMatrixRun("run-1", "Test Run", [host.id]);
        const logged = recordMatrixSecurityEvent(run, host, {
            id: "event-1",
            round: "3",
            accountKey: "actor-1",
            userName: "Decker",
            matrixAction: "Illegal login",
            result: "Host scored 1 success",
            securityImpact: 1,
            reaction: "",
            icId: "",
            gmNote: "",
        }).run;
        const completed = completeMatrixRun(logged, 123);

        expect(completed.status).toBe("completed");
        expect(completed.completedAt).toBe(123);
        expect(completed.events).toEqual(logged.events);
    });
});
