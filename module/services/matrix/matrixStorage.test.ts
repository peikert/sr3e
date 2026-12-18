import { afterEach, describe, expect, it, vi } from "vitest";
import {
    createMatrixHost,
    createMatrixRun,
    createMatrixRunDraft,
    createMatrixSecurityProfile,
    setMatrixRunHosts,
    startMatrixRun,
} from "./matrixData";
import {
    isMatrixHostData,
    isMatrixGridData,
    isMatrixRunData,
    isMatrixSecurityProfileData,
    createMatrixHostDocument,
    organizeMatrixHostItems,
} from "./matrixStorage";

afterEach(() => vi.unstubAllGlobals());

describe("Matrix host Item folders", () => {
    it("creates hosts in a new Matrix Item folder", async () => {
        const host = createMatrixHost("host-1", "Test Host", "easy", "blue", () => 1);
        const createFolder = vi.fn().mockResolvedValue({ id: "matrix", name: "Matrix", type: "Item", folder: null });
        const createItem = vi.fn().mockResolvedValue({ id: "item-1" });
        vi.stubGlobal("game", {
            user: { id: "gm", isGM: true }, folders: { contents: [] },
            items: { contents: [] }, journal: { contents: [] },
        });
        vi.stubGlobal("Folder", { create: createFolder });
        vi.stubGlobal("Item", { create: createItem });

        await createMatrixHostDocument(host);

        expect(createFolder).toHaveBeenCalledWith({ name: "Matrix", type: "Item" });
        expect(createItem).toHaveBeenCalledWith(expect.objectContaining({
            name: "Test Host", type: "matrixhost", folder: "matrix", system: { host },
            ownership: { default: 0, gm: 3 },
        }));
    });

    it("reuses only a root Matrix Item folder and moves unfiled hosts without changing other items", async () => {
        const unfiled = { type: "matrixhost", folder: null, update: vi.fn().mockResolvedValue(undefined) };
        const filed = { type: "matrixhost", folder: { id: "custom" }, update: vi.fn() };
        const other = { type: "weapon", folder: null, update: vi.fn() };
        const createFolder = vi.fn();
        vi.stubGlobal("game", {
            user: { id: "gm", isGM: true }, users: { activeGM: { id: "gm" } },
            folders: { contents: [
                { id: "journal", name: "Matrix", type: "JournalEntry", folder: null },
                { id: "nested", name: "Matrix", type: "Item", folder: { id: "parent" } },
                { id: "matrix", name: "Matrix", type: "Item", folder: null },
            ] },
            items: { contents: [unfiled, filed, other] },
        });
        vi.stubGlobal("Folder", { create: createFolder });

        await organizeMatrixHostItems();

        expect(unfiled.update).toHaveBeenCalledWith({ folder: "matrix" });
        expect(filed.update).not.toHaveBeenCalled();
        expect(other.update).not.toHaveBeenCalled();
        expect(createFolder).not.toHaveBeenCalled();
    });

    it("does not organize for a player or a non-active GM", async () => {
        const update = vi.fn();
        const currentGame = {
            user: { id: "gm", isGM: false }, users: { activeGM: { id: "other" } },
            folders: { contents: [] }, items: { contents: [{ type: "matrixhost", folder: null, update }] },
        };
        vi.stubGlobal("game", currentGame);
        await organizeMatrixHostItems();
        currentGame.user.isGM = true;
        await organizeMatrixHostItems();
        expect(update).not.toHaveBeenCalled();
    });

    it("reports folder creation failure instead of creating an unfiled host", async () => {
        vi.stubGlobal("game", {
            user: { id: "gm", isGM: true }, folders: { contents: [] },
            items: { contents: [] }, journal: { contents: [] },
        });
        vi.stubGlobal("Folder", { create: vi.fn().mockResolvedValue(null) });
        const createItem = vi.fn();
        vi.stubGlobal("Item", { create: createItem });

        await expect(createMatrixHostDocument(createMatrixHost("host-1", "Host", "easy", "blue", () => 1)))
            .rejects.toThrow('Foundry did not create the "Matrix" Item folder.');
        expect(createItem).not.toHaveBeenCalled();
    });
});

describe("Matrix persisted data validation", () => {
    it("accepts a host with valid network links and configured trigger references", () => {
        const host = createMatrixHost("host-1", "Test Host", "easy", "blue", () => 1);
        host.networkNodes = [
            {
                id: "node-1",
                kind: "host",
                name: "Entry",
                description: "",
                securityNotes: "",
                hiddenFromPlayers: true,
            },
            {
                id: "node-2",
                kind: "database",
                name: "Data",
                description: "",
                securityNotes: "",
                hiddenFromPlayers: false,
            },
        ];
        host.networkConnections = [{ id: "edge-1", fromNodeId: "node-1", toNodeId: "node-2", label: "" }];
        host.ic = [{ id: "ic-1", name: "Probe", rating: 4, category: "white", activation: "", notes: "" }];
        host.triggers = [{
            id: "trigger-1",
            threshold: 3,
            activateIcIds: ["ic-1"],
            description: "Probe response",
        }];

        expect(isMatrixHostData(host)).toBe(true);
    });

    it("rejects hosts with dangling network or IC references", () => {
        const host = createMatrixHost("host-1", "Test Host", "easy", "blue", () => 1);
        const withDanglingConnection = {
            ...host,
            networkNodes: [{
                id: "node-1",
                kind: "host" as const,
                name: "Entry",
                description: "",
                securityNotes: "",
                hiddenFromPlayers: true,
            }],
            networkConnections: [{ id: "edge-1", fromNodeId: "node-1", toNodeId: "missing", label: "" }],
        };
        const withDanglingIc = {
            ...host,
            triggers: [{
                id: "trigger-1",
                threshold: 3,
                activateIcIds: ["missing"],
                description: "Invalid response",
            }],
        };

        expect(isMatrixHostData(withDanglingConnection)).toBe(false);
        expect(isMatrixHostData(withDanglingIc)).toBe(false);
    });

    it("validates file links as references to files", () => {
        const host = createMatrixHost("host-1", "Test Host", "easy", "blue", () => 1);
        host.networkNodes = [
            { id: "link", kind: "file", name: "Plan link", description: "", securityNotes: "", hiddenFromPlayers: false,
                fileLinkTarget: { hostId: host.id, nodeId: "target" } },
            { id: "target", kind: "file", name: "Plan", description: "", securityNotes: "", hiddenFromPlayers: false },
        ];
        expect(isMatrixHostData(host)).toBe(true);
        expect(isMatrixHostData({
            ...host,
            networkNodes: [host.networkNodes[0]],
        })).toBe(false);
        expect(isMatrixHostData({
            ...host,
            networkNodes: [
                host.networkNodes[0],
                { ...host.networkNodes[1], kind: "device" },
            ],
        })).toBe(false);
    });

    it("accepts empty drafts and validates them after host assignment and start", () => {
        const draft = createMatrixRunDraft("run-1", "Test Run");
        expect(isMatrixRunData(draft)).toBe(true);

        const assigned = setMatrixRunHosts(draft, ["host-1"]);
        expect(isMatrixRunData(assigned)).toBe(true);
        expect(isMatrixRunData(startMatrixRun(assigned, 123))).toBe(true);
    });

    it("rejects run account states that could not result from tracked successes", () => {
        const run = createMatrixRun("run-1", "Test Run", ["host-1"]);
        expect(isMatrixRunData(run)).toBe(true);
        run.gridAccounts = { "grid-1": { "actor-1": 4 } };
        expect(isMatrixRunData(run)).toBe(true);
        run.gridAccounts["grid-1"]!["actor-1"] = -1;
        expect(isMatrixRunData(run)).toBe(false);
        run.gridAccounts["grid-1"]!["actor-1"] = 4;

        run.hostStates["host-1"]!.accounts["actor-1"] = -1;

        expect(isMatrixRunData(run)).toBe(false);
    });

    it("validates grid documents and optional host membership", () => {
        const host = createMatrixHost("host-1", "Test Host", "easy", "blue", () => 1);
        expect(isMatrixHostData(host)).toBe(true);
        expect(isMatrixGridData({ id: "grid-1", name: "Seattle LTG" })).toBe(true);
        expect(isMatrixGridData({ id: "", name: "Invalid" })).toBe(false);
        expect(isMatrixHostData({ ...host, gridId: 5 })).toBe(false);
        expect(isMatrixHostData({ ...host, gridId: "grid-1" })).toBe(true);
        const legacyHost = { ...host };
        delete legacyHost.gridId;
        expect(isMatrixHostData(legacyHost)).toBe(true);
    });

    it("only accepts boolean direct-entry settings on devices", () => {
        const host = createMatrixHost("host", "Host", "easy", "blue", () => 1);
        const node = { id: "n", kind: "device", name: "Console", description: "", securityNotes: "", hiddenFromPlayers: false, directHostEntry: true };
        expect(isMatrixHostData({ ...host, networkNodes: [node] })).toBe(true);
        expect(isMatrixHostData({ ...host, networkNodes: [{ ...node, directHostEntry: "yes" }] })).toBe(false);
        expect(isMatrixHostData({ ...host, networkNodes: [{ ...node, kind: "file" }] })).toBe(false);
    });

    it("validates security profiles and rejects unknown IC references", () => {
        const profile = createMatrixSecurityProfile("profile-1", "Test Profile");
        expect(isMatrixSecurityProfileData(profile)).toBe(true);

        profile.triggers.push({
            id: "trigger-1",
            threshold: 2,
            activateIcIds: ["missing"],
            description: "Invalid response",
        });

        expect(isMatrixSecurityProfileData(profile)).toBe(false);
    });

    it("requires file resources to be found with Index before marking them read", () => {
        const run = createMatrixRun("run-1", "Test Run", ["host-1"]);
        run.navigation = {
            knownHostIds: ["host-1"],
            knownLinks: [],
            locations: {},
            knownNetworkNodes: [],
            readFiles: [{ hostId: "host-1", nodeId: "file-1" }],
        };
        expect(isMatrixRunData(run)).toBe(false);
    });
});
