import { afterEach, describe, expect, it, vi } from "vitest";
import { createMatrixHost, createMatrixRun } from "./matrixData";
import { readMatrixFile, revealHost, revealNetworkNode } from "./matrixNavigation";
import { nodeKey } from "./matrixMap";
import { rebindMatrixMap, syncMatrixMap } from "./matrixMapScene";

afterEach(() => vi.unstubAllGlobals());

describe("Matrix map scene synchronization", () => {
    it("restores a reset-hidden manual host and its resources once the host is revealed again", async () => {
        vi.stubGlobal("game", { user: { isGM: true }, settings: { get: () => "" } });
        const host = createMatrixHost("a", "A", "easy", "blue", () => 1);
        host.networkNodes = [{ id: "file", name: "File", kind: "file", description: "", securityNotes: "", hiddenFromPlayers: false }];
        const run = revealHost(createMatrixRun("r", "Run", ["a"]), "a");
        const scene = {
            id: "scene", grid: { size: 100 }, tokens: { contents: [
                { id: "host", x: 0, y: 0, width: 1, height: 1, w: 100, h: 100, hidden: true,
                    getFlag: (_scope: string, key: string) => key === "matrixHostToken" ? { runId: "r", hostId: "a" }
                        : key === "matrixResetHidden" ? true : undefined },
                { id: "file", x: 0, y: 0, width: 1, height: 1, w: 100, h: 100, hidden: true,
                    getFlag: (_scope: string, key: string) => key === "matrixMapNode" ? { runId: "r", key: nodeKey("a", "file") } : undefined },
            ] },
            getFlag: () => undefined,
            setFlag: vi.fn().mockResolvedValue(undefined),
            createEmbeddedDocuments: vi.fn().mockResolvedValue([]),
            updateEmbeddedDocuments: vi.fn().mockResolvedValue([]),
        };
        await syncMatrixMap(run, [host], scene);
        expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [
            { _id: "host", hidden: false, "flags.sr3e.-=matrixResetHidden": null },
            { _id: "file", hidden: false, name: "File" },
        ]);
        scene.updateEmbeddedDocuments.mockClear();
        await syncMatrixMap(run, [host], scene, undefined, undefined, false);
        expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [
            { _id: "file", hidden: true, name: "File" },
        ]);
    });

    it("removes only old run tokens and clears the public map when rebinding", async () => {
        vi.stubGlobal("game", { user: { isGM: true } });
        const token = (id: string, marker: string, runId: string) => ({
            id, x: 0, y: 0, width: 1, height: 1, w: 100, h: 100, hidden: false,
            getFlag: (_scope: string, key: string) => key === marker ? { runId } : undefined,
        });
        const scene = {
            id: "scene", grid: { size: 100 }, tokens: { contents: [
                token("host", "matrixHostToken", "old-map"),
                token("node", "matrixMapNode", "old-layout"),
                token("persona", "matrixPersonaToken", "old-map"),
                token("new", "matrixHostToken", "new"),
                token("unrelated", "other", "old-map"),
                token("other-run", "matrixMapNode", "other"),
            ] },
            getFlag: (_scope: string, key: string) => key === "matrixMap"
                ? { runId: "old-map", edges: [{ from: "a", to: "b" }], excludedNodeKeys: ["secret"] }
                : key === "matrixPersonaLinks" ? { runId: "old-map", links: [{ tokenId: "free", hostId: "a" }] } : undefined,
            setFlag: vi.fn().mockResolvedValue(undefined),
            unsetFlag: vi.fn().mockResolvedValue(undefined),
            deleteEmbeddedDocuments: vi.fn().mockResolvedValue(undefined),
            updateEmbeddedDocuments: vi.fn(), createEmbeddedDocuments: vi.fn(),
        };
        await rebindMatrixMap(scene, "new", "old-layout");
        expect(scene.deleteEmbeddedDocuments).toHaveBeenCalledWith("Token", ["host", "node", "persona"]);
        expect(scene.unsetFlag).toHaveBeenCalledWith("sr3e", "matrixMap");
        expect(scene.unsetFlag).toHaveBeenCalledWith("sr3e", "matrixPersonaLinks");
    });

    it("leaves a scene already bound to the selected run untouched", async () => {
        vi.stubGlobal("game", { user: { isGM: true } });
        const scene = {
            id: "scene", grid: { size: 100 }, tokens: { contents: [] },
            getFlag: () => ({ runId: "run", edges: [] }),
            setFlag: vi.fn(), unsetFlag: vi.fn(), deleteEmbeddedDocuments: vi.fn(),
            updateEmbeddedDocuments: vi.fn(), createEmbeddedDocuments: vi.fn(),
        };
        await rebindMatrixMap(scene, "run", "run");
        expect(scene.deleteEmbeddedDocuments).not.toHaveBeenCalled();
        expect(scene.unsetFlag).not.toHaveBeenCalled();
    });
    it("persists scene-local resource exclusions across later map syncs", async () => {
        vi.stubGlobal("game", { user: { isGM: true }, settings: { get: () => "" } });
        const host = createMatrixHost("a", "A", "easy", "blue", () => 1);
        host.networkNodes = [
            { id: "n1", name: "File", kind: "file", description: "", securityNotes: "", hiddenFromPlayers: false },
        ];
        const run = revealHost(createMatrixRun("r", "Run", ["a"]), "a");
        const key = nodeKey("a", "n1");
        const hostToken = {
            id: "host", x: 100, y: 100, width: 1, height: 1, hidden: false,
            getFlag: (_scope: string, name: string) => name === "matrixHostToken" ? { runId: "r", hostId: "a" } : undefined,
        };
        const nodeToken = {
            id: "node", x: 100, y: 100, width: 1, height: 1, hidden: false,
            getFlag: (_scope: string, name: string) => name === "matrixMapNode" ? { runId: "r", key } : undefined,
        };
        let flag: unknown;
        const scene = {
            id: "scene", grid: { size: 100 }, tokens: { contents: [hostToken, nodeToken] },
            getFlag: (_scope: string, name: string) => name === "matrixMap" ? flag : undefined,
            setFlag: vi.fn(async (_scope: string, _key: string, value: unknown) => { flag = value; }),
            createEmbeddedDocuments: vi.fn().mockResolvedValue([]),
            updateEmbeddedDocuments: vi.fn().mockResolvedValue([]),
        };
        await syncMatrixMap(run, [host], scene, [key]);
        expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [{ _id: "node", hidden: true }]);
        expect(flag).toMatchObject({ runId: "r", excludedNodeKeys: [key] });

        scene.updateEmbeddedDocuments.mockClear();
        await syncMatrixMap(run, [host], scene);
        expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [{ _id: "node", hidden: true }]);
        expect(scene.createEmbeddedDocuments).not.toHaveBeenCalled();
    });

    it("publishes only visible free personas at their revealed current host and follows host changes", async () => {
        vi.stubGlobal("game", { user: { isGM: true }, settings: { get: () => "" } });
        const hostA = createMatrixHost("a", "A", "easy", "blue", () => 1);
        const hostB = createMatrixHost("b", "B", "easy", "blue", () => 1);
        let run = revealHost(revealHost(createMatrixRun("r", "Run", ["a", "b"]), "a"), "b");
        run = { ...run, navigation: { ...run.navigation!, locations: { actor: "a" } } };
        const token = (id: string, key: string, value: unknown, actorId?: string, hidden = false) => ({
            id, x: 0, y: 0, width: 1, height: 1, w: 100, h: 100, actorId, hidden,
            getFlag: (_scope: string, flag: string) => flag === key ? value : undefined,
        });
        const a = token("a-token", "matrixHostToken", { runId: "r", hostId: "a" });
        const b = token("b-token", "matrixHostToken", { runId: "r", hostId: "b" });
        const persona = token("persona", "matrixFreePersonaToken", { actorId: "actor", deckId: "deck" }, "actor");
        const hidden = token("hidden", "matrixFreePersonaToken", { actorId: "actor" }, "actor", true);
        const mismatch = token("mismatch", "matrixFreePersonaToken", { actorId: "actor" }, "other");
        const flags: Record<string, unknown> = {};
        const scene = {
            id: "scene-personas", grid: { size: 100 }, tokens: { contents: [a, b, persona, hidden, mismatch] },
            getFlag: (_scope: string, key: string) => flags[key],
            setFlag: vi.fn(async (_scope: string, key: string, value: unknown) => { flags[key] = value; }),
            createEmbeddedDocuments: vi.fn(), updateEmbeddedDocuments: vi.fn(),
        };
        await syncMatrixMap(run, [hostA, hostB], scene);
        expect(flags.matrixPersonaLinks).toEqual({ runId: "r", links: [{ tokenId: "persona", hostId: "a" }] });

        run = { ...run, navigation: { ...run.navigation!, locations: { actor: "b" } } };
        await syncMatrixMap(run, [hostA, hostB], scene);
        expect(flags.matrixPersonaLinks).toEqual({ runId: "r", links: [{ tokenId: "persona", hostId: "b" }] });

        b.hidden = true;
        await syncMatrixMap(run, [hostA, hostB], scene);
        expect(flags.matrixPersonaLinks).toEqual({ runId: "r", links: [] });
        b.hidden = false;
        await syncMatrixMap(run, [hostA, hostB], scene);
        expect(flags.matrixPersonaLinks).toEqual({ runId: "r", links: [{ tokenId: "persona", hostId: "b" }] });
        await syncMatrixMap({ ...run, status: "completed" }, [hostA, hostB], scene);
        expect(flags.matrixPersonaLinks).toEqual({ runId: "r", links: [] });
    });

    it("creates only visible resources, preserves custom textures, and hides obsolete tokens", async () => {
        vi.stubGlobal("game", { user: { isGM: true }, settings: { get: () => "" } });
        const host = createMatrixHost("a", "A", "easy", "blue", () => 1);
        host.networkNodes = [
            { id: "n1", name: "File", kind: "file", description: "", securityNotes: "", hiddenFromPlayers: false },
            { id: "n2", name: "Secret", kind: "device", description: "", securityNotes: "", hiddenFromPlayers: true },
        ];
        const run = revealHost(createMatrixRun("r", "Run", ["a"]), "a");
        const mkToken = (id: string, flag: string, data: unknown) => ({
            id, x: 100, y: 100, width: 1, height: 1, hidden: false,
            getFlag: (_scope: string, key: string) => key === flag ? data : undefined,
        });

        const scene = {
            id: "scene", grid: { size: 100 },
            tokens: { contents: [
                mkToken("host", "matrixHostToken", { runId: "r", hostId: "a" }),
                mkToken("old", "matrixMapNode", { runId: "r", key: nodeKey("a", "n2") }),
            ] },
            getFlag: () => undefined,
            setFlag: vi.fn().mockResolvedValue(undefined),
            createEmbeddedDocuments: vi.fn().mockResolvedValue([]),
            updateEmbeddedDocuments: vi.fn().mockResolvedValue([]),
        };
        await syncMatrixMap(run, [host], scene);
        expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [{ _id: "old", hidden: true }]);
        expect(scene.createEmbeddedDocuments).toHaveBeenCalledWith("Token", [
            expect.objectContaining({ name: "File", hidden: false }),
        ]);
        expect(JSON.stringify(scene.setFlag.mock.calls)).not.toContain("n2");

        scene.tokens.contents.push(mkToken("custom", "matrixMapNode", { runId: "r", key: nodeKey("a", "n1") }));
        await syncMatrixMap(run, [host], scene);
        expect(scene.updateEmbeddedDocuments).toHaveBeenLastCalledWith("Token", [
            { _id: "old", hidden: true }, { _id: "custom", hidden: false, name: "File" },
        ]);
    });

    it("publishes a visible access point at its prepared position without revealing its host", async () => {
        vi.stubGlobal("game", { user: { isGM: true }, settings: { get: () => "" } });
        const host = createMatrixHost("hidden-host", "Secret host", "easy", "blue", () => 1);
        host.networkNodes = [
            { id: "jackpoint", name: "Jackpoint", kind: "access", description: "", securityNotes: "", hiddenFromPlayers: false },
        ];
        const run = createMatrixRun("run", "Run", [host.id]);
        const scene = {
            id: "scene", grid: { size: 100 }, tokens: { contents: [] },
            getFlag: () => undefined,
            setFlag: vi.fn().mockResolvedValue(undefined),
            createEmbeddedDocuments: vi.fn().mockResolvedValue([]),
            updateEmbeddedDocuments: vi.fn().mockResolvedValue([]),
        };

        await syncMatrixMap(run, [host], scene, undefined, new Map([
            [nodeKey(host.id, "jackpoint"), { x: 300, y: 200 }],
        ]));

        expect(scene.createEmbeddedDocuments).toHaveBeenCalledWith("Token", [
            expect.objectContaining({ name: "Jackpoint", x: 268, y: 168, hidden: false }),
        ]);
        expect(JSON.stringify(scene.setFlag.mock.calls)).not.toContain("Secret host");
    });

    it("applies explicit images to existing host and resource tokens while preserving untracked custom images", async () => {
        vi.stubGlobal("game", { user: { isGM: true }, settings: { get: () => "assets/sr3e/matrix_token" } });
        const host = createMatrixHost("a", "A", "easy", "blue", () => 1);
        host.image = "assets/custom-host.png";
        host.networkNodes = [
            { id: "n1", name: "File", kind: "file", image: "assets/custom-file.png", description: "", securityNotes: "", hiddenFromPlayers: false },
            { id: "n2", name: "Other", kind: "other", description: "", securityNotes: "", hiddenFromPlayers: false },
        ];
        const run = revealHost(createMatrixRun("r", "Run", ["a"]), "a");
        const mkToken = (id: string, flag: string, data: unknown) => ({
            id, x: 100, y: 100, width: 1, height: 1, hidden: false,
            texture: { src: "assets/manual.png" },
            getFlag: (_scope: string, key: string) => key === flag ? data : undefined,
        });
        const scene = {
            id: "scene", grid: { size: 100 },
            tokens: { contents: [
                mkToken("host", "matrixHostToken", { runId: "r", hostId: "a" }),
                mkToken("file", "matrixMapNode", { runId: "r", key: nodeKey("a", "n1") }),
                mkToken("other", "matrixMapNode", { runId: "r", key: nodeKey("a", "n2") }),
            ] },
            getFlag: () => undefined,
            setFlag: vi.fn().mockResolvedValue(undefined),
            createEmbeddedDocuments: vi.fn().mockResolvedValue([]),
            updateEmbeddedDocuments: vi.fn().mockResolvedValue([]),
        };
        await syncMatrixMap(run, [host], scene);
        expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [
            { _id: "host", "texture.src": "assets/custom-host.png", "flags.sr3e.matrixManagedImage": "assets/custom-host.png" },
            { _id: "file", name: "File", hidden: false, "texture.src": "assets/custom-file.png", "flags.sr3e.matrixManagedImage": "assets/custom-file.png" },
            { _id: "other", name: "Other", hidden: false },
        ]);
    });

    it("updates managed and legacy default images when switching packs or resetting an override", async () => {
        vi.stubGlobal("game", { user: { isGM: true }, settings: { get: () => "assets/sr3e/matrix_token" } });
        const host = createMatrixHost("a", "A", "easy", "blue", () => 1);
        host.networkNodes = [
            { id: "n1", name: "File", kind: "file", description: "", securityNotes: "", hiddenFromPlayers: false },
        ];
        const run = revealHost(createMatrixRun("r", "Run", ["a"]), "a");
        const token = (id: string, marker: string, data: unknown, src: string, managed?: string) => ({
            id, x: 100, y: 100, width: 1, height: 1, hidden: false, texture: { src },
            getFlag: (_scope: string, key: string) => key === marker ? data : key === "matrixManagedImage" ? managed : undefined,
        });
        const scene = {
            id: "scene", grid: { size: 100 }, tokens: { contents: [
                token("host", "matrixHostToken", { runId: "r", hostId: "a" }, "systems/sr3e/textures/matrix/host.svg"),
                token("file", "matrixMapNode", { runId: "r", key: nodeKey("a", "n1") }, "assets/custom-file.png", "assets/custom-file.png"),
            ] },
            getFlag: () => undefined,
            setFlag: vi.fn().mockResolvedValue(undefined),
            createEmbeddedDocuments: vi.fn().mockResolvedValue([]),
            updateEmbeddedDocuments: vi.fn().mockResolvedValue([]),
        };
        await syncMatrixMap(run, [host], scene);
        expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [
            { _id: "host", "texture.src": "assets/sr3e/matrix_token/HOST-NODO_2.png", "flags.sr3e.matrixManagedImage": "assets/sr3e/matrix_token/HOST-NODO_2.png" },
            { _id: "file", name: "File", hidden: false, "texture.src": "assets/sr3e/matrix_token/ICON-ICONE_16.png", "flags.sr3e.matrixManagedImage": "assets/sr3e/matrix_token/ICON-ICONE_16.png" },
        ]);
    });

    it("marks a file as a link and draws its reference only after both files are read", async () => {
        vi.stubGlobal("game", { user: { isGM: true }, settings: { get: () => "" } });
        const host = createMatrixHost("a", "A", "easy", "blue", () => 1);
        host.networkNodes = [
            { id: "link", name: "Building plan", kind: "file", description: "", securityNotes: "",
                hiddenFromPlayers: false, fileLinkTarget: { hostId: "a", nodeId: "target" } },
            { id: "target", name: "Actual plan", kind: "file", description: "", securityNotes: "",
                hiddenFromPlayers: true },
        ];
        let run = revealHost(createMatrixRun("r", "Run", ["a"]), "a");
        run = revealNetworkNode(run, [host], { hostId: "a", nodeId: "link" });
        run = readMatrixFile(run, [host], { hostId: "a", nodeId: "link" });
        run = revealNetworkNode(run, [host], { hostId: "a", nodeId: "target" });
        run = readMatrixFile(run, [host], { hostId: "a", nodeId: "target" });
        const hostToken = {
            id: "host", x: 100, y: 100, width: 1, height: 1, hidden: false,
            getFlag: (_scope: string, key: string) => key === "matrixHostToken" ? { runId: "r", hostId: "a" } : undefined,
        };
        const scene = {
            id: "scene", grid: { size: 100 }, tokens: { contents: [hostToken] },
            getFlag: () => undefined,
            setFlag: vi.fn().mockResolvedValue(undefined),
            createEmbeddedDocuments: vi.fn().mockResolvedValue([]),
            updateEmbeddedDocuments: vi.fn().mockResolvedValue([]),
        };
        await syncMatrixMap(run, [host], scene);
        expect(scene.createEmbeddedDocuments).toHaveBeenCalledWith("Token", expect.arrayContaining([
            expect.objectContaining({ name: "Building plan ↗" }),
            expect.objectContaining({ name: "Actual plan" }),
        ]));
        expect(scene.setFlag).toHaveBeenCalledWith("sr3e", "matrixMap", expect.objectContaining({
            edges: expect.arrayContaining([{ from: nodeKey("a", "link"), to: nodeKey("a", "target") }]),
        }));
    });
});
