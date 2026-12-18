import { describe, expect, it } from "vitest";
import { createMatrixHost, createMatrixRun } from "./matrixData";
import {
    addRunParticipant, approveMove, forgetNetworkNode, playerView, reachableHosts, readMatrixFile, revealHost,
    revealLink, revealNetworkNode, setEntryLocation, setJackpointEntryLocation,
} from "./matrixNavigation";
import { buildMatrixMap, nodeKey } from "./matrixMap";
import { isMatrixRunData } from "./matrixStorage";

const host = (id: string) => createMatrixHost(id, id, "easy", "blue", () => 1);
function fixture() {
    const a = host("a"), b = host("b"), c = host("c");
    a.linkedHostIds = ["b"];
    b.linkedHostIds = ["c"];
    let run = createMatrixRun("run", "Run", ["a", "b", "c"]);
    run = revealHost(revealHost(run, "a"), "b");
    run = revealLink(run, [a, b, c], "a", "b");
    run = setEntryLocation(run, "actor1", "a");
    run = setEntryLocation(run, "actor2", "a");
    return { run, hosts: [a, b, c] };
}

describe("Matrix navigation", () => {
    it("only exposes explicitly revealed host names and directed links", () => {
        const { run, hosts } = fixture();
        const view = playerView(run, hosts, "actor1")!;
        expect(view.hosts).toEqual([
            { id: "a", name: "a", subsystems: { access: 8, control: 8, index: 8, file: 8, periphery: 8 }, subsystemBonus: 0 },
            { id: "b", name: "b", subsystems: { access: 8, control: 8, index: 8, file: 8, periphery: 8 }, subsystemBonus: 0 },
        ]);
        expect(reachableHosts(view)).toEqual([view.hosts[1]]);
        expect(JSON.stringify(view)).not.toContain("gmNotes");
        expect(isMatrixRunData(run)).toBe(true);
    });

    it("requires a real revealed directed link and validates stale requests", () => {
        const { run, hosts } = fixture();
        expect(() => revealLink(run, hosts, "b", "a")).toThrow();
        expect(() => approveMove(run, hosts, "actor1", { id: "1", runId: "run", from: "a", to: "c" })).toThrow();
        const moved = approveMove(run, hosts, "actor1", { id: "1", runId: "run", from: "a", to: "b" });
        expect(moved.navigation?.locations).toEqual({ actor1: "b", actor2: "a" });
        expect(() => approveMove(moved, hosts, "actor1", { id: "1", runId: "run", from: "a", to: "b" })).toThrow();
        expect(reachableHosts(playerView(moved, hosts, "actor1")!)).toEqual([]);
    });

    it("reveals and allows travel in both directions for a bidirectional host connection", () => {
        const a = host("a"), b = host("b");
        a.linkedHostIds = ["b"];
        b.linkedHostIds = ["a"];
        let run = createMatrixRun("run", "Run", ["a", "b"]);
        run = revealHost(revealHost(run, "a"), "b");
        run = revealLink(run, [a, b], "a", "b");
        run = setEntryLocation(run, "actor", "a");

        expect(run.navigation?.knownLinks).toEqual([{ from: "a", to: "b" }, { from: "b", to: "a" }]);
        const toB = approveMove(run, [a, b], "actor", { id: "1", runId: "run", from: "a", to: "b" });
        const toA = approveMove(toB, [a, b], "actor", { id: "2", runId: "run", from: "b", to: "a" });
        expect(toA.navigation?.locations.actor).toBe("a");
    });

    it("does not publish completed runs or unassigned characters", () => {
        const { run, hosts } = fixture();
        expect(playerView(run, hosts, "unknown")).toBeNull();
        expect(playerView({ ...run, status: "completed" }, hosts, "actor1")).toBeNull();
    });

    it("assigns a decker before login and records a hidden host after a successful Jackpoint entry", () => {
        const hidden = host("hidden");
        hidden.name = "Secret host";
        hidden.networkNodes = [{
            id: "jackpoint", kind: "access", name: "Jackpoint", description: "",
            securityNotes: "", hiddenFromPlayers: false,
        }];
        const hosts = [hidden];
        let run = addRunParticipant(createMatrixRun("run", "Run", ["hidden"]), "actor");
        const beforeLogin = playerView(run, hosts, "actor");
        expect(beforeLogin).toMatchObject({
            currentHostId: "",
            loggedIn: false,
            hosts: [],
            nodes: [{ hostId: "hidden", nodeId: "jackpoint", name: "Jackpoint", kind: "access" }],
        });
        expect(JSON.stringify(beforeLogin)).not.toContain("Secret host");

        run = setJackpointEntryLocation(run, hosts, "actor", "hidden", "jackpoint");
        expect(run.navigation?.locations.actor).toBe("hidden");
        expect(run.navigation?.knownHostIds).toEqual([]);
        const afterLogin = playerView(run, hosts, "actor");
        expect(afterLogin).toMatchObject({ currentHostId: "", loggedIn: true, hosts: [] });
        expect(JSON.stringify(afterLogin)).not.toContain("Secret host");
        expect(isMatrixRunData(run)).toBe(true);
    });

    it("shows a visible device without revealing its controlling host", () => {
        const hidden = host("hidden");
        hidden.name = "Secret host";
        hidden.networkNodes = [
            { id: "camera", kind: "device", name: "Camera", description: "", securityNotes: "", hiddenFromPlayers: false },
            { id: "private", kind: "device", name: "Private device", description: "", securityNotes: "", hiddenFromPlayers: true },
        ];
        let run = addRunParticipant(createMatrixRun("run", "Run", [hidden.id]), "actor");
        const view = playerView(run, [hidden], "actor")!;
        expect(view.nodes).toEqual([{ hostId: "hidden", nodeId: "camera", name: "Camera", kind: "device" }]);
        expect(view.hosts).toEqual([]);
        expect(JSON.stringify(view)).not.toContain("Secret host");
        expect(JSON.stringify(view)).not.toContain("Private device");

        run = revealNetworkNode(run, [hidden], { hostId: "hidden", nodeId: "private" });
        expect(playerView(run, [hidden], "actor")!.nodes).toContainEqual({
            hostId: "hidden", nodeId: "private", name: "Private device", kind: "device",
        });
        expect(run.navigation?.knownHostIds).toEqual([]);
    });

    it("reveals and forgets resources per run without changing host defaults", () => {
        const shared = host("shared");
        shared.networkNodes = [
            { id: "device", kind: "device", name: "Alarm", description: "", securityNotes: "", hiddenFromPlayers: true },
            { id: "file", kind: "file", name: "Plan", description: "", securityNotes: "", hiddenFromPlayers: true },
            { id: "public", kind: "device", name: "Public", description: "", securityNotes: "", hiddenFromPlayers: false },
        ];
        const device = { hostId: "shared", nodeId: "device" };
        const file = { hostId: "shared", nodeId: "file" };
        let run = revealHost(createMatrixRun("first", "First", ["shared"]), "shared");
        const other = revealHost(createMatrixRun("second", "Second", ["shared"]), "shared");
        run = revealNetworkNode(revealNetworkNode(run, [shared], device), [shared], file);
        run = readMatrixFile(run, [shared], file);
        expect(buildMatrixMap(run, [shared]).nodes.map((node) => node.id)).toEqual(["device", "file", "public"]);
        expect(buildMatrixMap(other, [shared]).nodes.map((node) => node.id)).toEqual(["public"]);
        run = forgetNetworkNode(run, file);
        expect(run.navigation?.knownNetworkNodes).toEqual([device]);
        expect(run.navigation?.readFiles).toEqual([]);
        expect(isMatrixRunData(run)).toBe(true);
        run = forgetNetworkNode(run, device);
        expect(buildMatrixMap(run, [shared]).nodes.map((node) => node.id)).toEqual(["public"]);
        expect(shared.networkNodes.map((node) => node.hiddenFromPlayers)).toEqual([true, true, false]);
        expect(() => forgetNetworkNode(run, device)).toThrow();
    });

    it("publishes entry-device capability and access ratings without exposing the host name", () => {
        const hidden = host("hidden");
        hidden.name = "Secret host";
        hidden.networkNodes = [
            { id: "entry", kind: "device", name: "Console", description: "", securityNotes: "", hiddenFromPlayers: false, directHostEntry: true },
            { id: "plain", kind: "device", name: "Camera", description: "", securityNotes: "", hiddenFromPlayers: false },
        ];
        const run = addRunParticipant(createMatrixRun("run", "Run", [hidden.id]), "actor");
        const view = playerView(run, [hidden], "actor")!;
        expect(view.nodes).toContainEqual({
            hostId: "hidden", nodeId: "entry", name: "Console", kind: "device", directHostEntry: true,
            subsystems: { access: 8, index: 8 }, subsystemBonus: 0,
        });
        expect(view.nodes).toContainEqual({ hostId: "hidden", nodeId: "plain", name: "Camera", kind: "device" });
        expect(JSON.stringify(view)).not.toContain("Secret host");
    });

    it("distinguishes a file link only after File and connects the target after Index and File", () => {
        const sourceHost = host("a");
        const targetHost = host("b");
        sourceHost.networkNodes = [{
            id: "plan-link", kind: "file", name: "Building plan", description: "", securityNotes: "",
            hiddenFromPlayers: false, fileLinkTarget: { hostId: "b", nodeId: "real-plan" },
        }];
        targetHost.networkNodes = [{
            id: "real-plan", kind: "file", name: "Actual plan", description: "", securityNotes: "",
            hiddenFromPlayers: true,
        }];
        let run = createMatrixRun("run", "Run", ["a", "b"]);
        run = revealHost(revealHost(run, "a"), "b");
        run = revealNetworkNode(run, [sourceHost, targetHost], { hostId: "a", nodeId: "plan-link" });
        const beforeFileTest = buildMatrixMap(run, [sourceHost, targetHost]);
        expect(beforeFileTest.nodes.find((node) => node.id === "plan-link")?.fileLink).toBeUndefined();
        expect(() => readMatrixFile({
            ...run,
            navigation: { ...(run.navigation ?? { knownHostIds: [], knownLinks: [], locations: {} }), knownNetworkNodes: [] },
        }, [sourceHost, targetHost], {
            hostId: "a", nodeId: "plan-link",
        })).toThrow(/Index/);

        run = readMatrixFile(run, [sourceHost, targetHost], { hostId: "a", nodeId: "plan-link" });
        const afterFileTest = buildMatrixMap(run, [sourceHost, targetHost]);
        expect(afterFileTest.nodes.find((node) => node.id === "plan-link")?.fileLink).toBe(true);
        expect(afterFileTest.edges).not.toContainEqual({
            from: nodeKey("a", "plan-link"), to: nodeKey("b", "real-plan"),
        });

        run = revealNetworkNode(run, [sourceHost, targetHost], { hostId: "b", nodeId: "real-plan" });
        expect(buildMatrixMap(run, [sourceHost, targetHost]).edges).not.toContainEqual({
            from: nodeKey("a", "plan-link"), to: nodeKey("b", "real-plan"),
        });
        run = readMatrixFile(run, [sourceHost, targetHost], { hostId: "b", nodeId: "real-plan" });
        const afterIndexTest = buildMatrixMap(run, [sourceHost, targetHost]);
        expect(afterIndexTest.edges).toContainEqual({
            from: nodeKey("a", "plan-link"), to: nodeKey("b", "real-plan"),
        });
    });
});
