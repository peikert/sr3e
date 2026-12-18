import { describe, expect, it } from "vitest";
import { createMatrixHost, createMatrixRun } from "./matrixData";
import { readMatrixFile, revealHost, revealLink, revealNetworkNode } from "./matrixNavigation";
import { buildMatrixMap, hostKey, nodeKey } from "./matrixMap";

describe("player-visible Matrix map", () => {
    it("excludes hidden hosts, hidden resources, and edges touching them", () => {
        const a = createMatrixHost("a", "Entry", "easy", "blue", () => 1);
        const b = createMatrixHost("b", "Visible", "easy", "blue", () => 1);
        const c = createMatrixHost("c", "Secret", "easy", "blue", () => 1);
        a.linkedHostIds = ["b", "c"];
        c.networkNodes = [
            { id: "jackpoint", name: "Jackpoint", kind: "access", description: "", securityNotes: "", hiddenFromPlayers: false },
            { id: "hidden-access", name: "Hidden access", kind: "access", description: "", securityNotes: "", hiddenFromPlayers: true },
            { id: "device", name: "Camera", kind: "device", description: "", securityNotes: "", hiddenFromPlayers: false },
            { id: "hidden-device", name: "Hidden device", kind: "device", description: "", securityNotes: "", hiddenFromPlayers: true },
        ];
        a.networkNodes = [
            { id: "n1", name: "Files", kind: "file", description: "private", securityNotes: "secret", hiddenFromPlayers: false },
            { id: "n2", name: "Hidden", kind: "device", description: "", securityNotes: "", hiddenFromPlayers: true },
            { id: "n3", name: "Device", kind: "device", description: "", securityNotes: "", hiddenFromPlayers: false },
        ];
        a.networkConnections = [
            { id: "edge-hidden", fromNodeId: "n1", toNodeId: "n2", label: "secret" },
            { id: "edge-visible", fromNodeId: "n1", toNodeId: "n3", label: "" },
        ];
        let run = createMatrixRun("run", "Run", ["a", "b", "c"]);
        run = revealHost(revealHost(run, "a"), "b");
        run = revealLink(run, [a, b, c], "a", "b");
        const map = buildMatrixMap(run, [a, b, c]);
        expect(map.nodes).toEqual([
            { key: nodeKey("a", "n1"), hostId: "a", id: "n1", name: "Files", kind: "file" },
            { key: nodeKey("a", "n3"), hostId: "a", id: "n3", name: "Device", kind: "device" },
            { key: nodeKey("c", "jackpoint"), hostId: "c", id: "jackpoint", name: "Jackpoint", kind: "access", standalone: true },
            { key: nodeKey("c", "device"), hostId: "c", id: "device", name: "Camera", kind: "device", standalone: true },
        ]);
        expect(map.edges).toEqual([
            { from: hostKey("a"), to: hostKey("b") },
            { from: hostKey("a"), to: nodeKey("a", "n1") },
            { from: nodeKey("a", "n1"), to: hostKey("a") },
            { from: hostKey("a"), to: nodeKey("a", "n3") },
            { from: nodeKey("a", "n3"), to: hostKey("a") },
            { from: nodeKey("a", "n1"), to: nodeKey("a", "n3") },
            { from: nodeKey("a", "n3"), to: nodeKey("a", "n1") },
        ]);
        expect(JSON.stringify(map)).not.toContain("secret");
        expect(JSON.stringify(map)).not.toContain("Hidden");
        const revealedDevice = revealNetworkNode(run, [a, b, c], { hostId: "c", nodeId: "hidden-device" });
        const revealedMap = buildMatrixMap(revealedDevice, [a, b, c]);
        expect(revealedMap.nodes).toContainEqual({
            key: nodeKey("c", "hidden-device"), hostId: "c", id: "hidden-device",
            name: "Hidden device", kind: "device", standalone: true,
        });
        expect(revealedMap.edges.some((edge) => edge.from === hostKey("c") || edge.to === hostKey("c"))).toBe(false);
    });

    it("omits unlinked connections and finished runs", () => {
        const a = createMatrixHost("a", "A", "easy", "blue", () => 1);
        const b = createMatrixHost("b", "B", "easy", "blue", () => 1);
        a.linkedHostIds = ["b"];
        let run = createMatrixRun("r", "Run", ["a", "b"]);
        run = revealLink(revealHost(revealHost(run, "a"), "b"), [a, b], "a", "b");
        a.linkedHostIds = [];
        expect(buildMatrixMap(run, [a, b]).edges).toEqual([]);
        expect(buildMatrixMap({ ...run, status: "completed" }, [a, b])).toEqual({ nodes: [], edges: [] });
    });

    it("publishes file-link relationships after the File result and linked file Index result", () => {
        const host = createMatrixHost("a", "A", "easy", "blue", () => 1);
        host.networkNodes = [
            { id: "link", name: "Plan", kind: "file", description: "", securityNotes: "", hiddenFromPlayers: false, fileLinkTarget: { hostId: "a", nodeId: "target" } },
            { id: "target", name: "Actual plan", kind: "file", description: "", securityNotes: "", hiddenFromPlayers: true },
        ];
        let run = revealHost(createMatrixRun("r", "Run", ["a"]), "a");
        run = revealNetworkNode(run, [host], { hostId: "a", nodeId: "link" });
        run = readMatrixFile(run, [host], { hostId: "a", nodeId: "link" });
        expect(buildMatrixMap(run, [host]).edges).not.toContainEqual({
            from: nodeKey("a", "link"), to: nodeKey("a", "target"),
        });
        run = revealNetworkNode(run, [host], { hostId: "a", nodeId: "target" });
        expect(buildMatrixMap(run, [host]).edges).not.toContainEqual({
            from: nodeKey("a", "link"), to: nodeKey("a", "target"),
        });
        run = readMatrixFile(run, [host], { hostId: "a", nodeId: "target" });
        expect(buildMatrixMap(run, [host]).edges).toContainEqual({
            from: nodeKey("a", "link"), to: nodeKey("a", "target"),
        });
    });
});
