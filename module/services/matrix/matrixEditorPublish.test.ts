import { afterEach, describe, expect, it, vi } from "vitest";
import { createMatrixHost, createMatrixRun } from "./matrixData";
import { revealHost } from "./matrixNavigation";
import { publishMatrixEditorLayout } from "./matrixEditorPublish";
import { rebindMatrixMap } from "./matrixMapScene";

afterEach(() => vi.unstubAllGlobals());

describe("publishing a prepared Matrix scene", () => {
    it("publishes the new run after removing the previous run's scene data", async () => {
        vi.stubGlobal("game", { user: { isGM: true }, settings: { get: () => "" } });
        const host = createMatrixHost("a", "Host", "easy", "blue", () => 1);
        const run = revealHost(createMatrixRun("new", "New run", ["a"]), "a");
        const layout = { sceneId: "s", runId: "new", positions: [{ hostId: "a", x: 200, y: 200 }] };
        const token = (id: string, flags: Record<string, unknown>) => ({
            id, x: 0, y: 0, width: 1, height: 1, w: 100, h: 100, hidden: false,
            getFlag: (_scope: string, key: string) => flags[key],
        });
        const contents = [
            token("old-host", { matrixHostToken: { runId: "deleted", hostId: "a" } }),
            token("old-persona", { matrixPersonaToken: { runId: "deleted", actorId: "actor" } }),
            token("ordinary", {}),
        ];
        let map: unknown = { runId: "deleted", edges: [], excludedNodeKeys: ["old"] };
        const scene = {
            id: "s", grid: { size: 100 }, tokens: { contents },
            getFlag: (_scope: string, key: string) => key === "matrixMap" ? map : undefined,
            unsetFlag: vi.fn(async () => { map = undefined; }),
            setFlag: vi.fn(async (_scope: string, _key: string, value: unknown) => { map = value; }),
            deleteEmbeddedDocuments: vi.fn(async (_type: string, ids: string[]) => {
                for (let i = contents.length - 1; i >= 0; i--) {
                    if (ids.includes(contents[i]!.id)) contents.splice(i, 1);
                }
            }),
            createEmbeddedDocuments: vi.fn(async (_type: string, entries: Record<string, unknown>[]) => {
                for (const entry of entries) {
                    const flags = (entry.flags as { sr3e: Record<string, unknown> }).sr3e;
                    contents.push(token("created", flags));
                }
            }),
            updateEmbeddedDocuments: vi.fn().mockResolvedValue(undefined),
        };
        await rebindMatrixMap(scene, run.id, "deleted");
        await publishMatrixEditorLayout(layout, run, [host], scene);
        expect(contents.map((entry) => entry.id)).toEqual(["ordinary", "created"]);
        expect(contents[1]!.getFlag("sr3e", "matrixHostToken")).toEqual({ runId: "new", hostId: "a" });
        expect(map).toEqual({ runId: "new", edges: [] });
    });

    it("publishes only revealed hosts and visible resources at their prepared positions", async () => {
        vi.stubGlobal("game", { user: { isGM: true }, settings: { get: () => "" } });
        const a = createMatrixHost("a", "Visible", "easy", "blue", () => 1);
        const b = createMatrixHost("b", "Secret host", "easy", "blue", () => 1);
        a.networkNodes = [
            { id: "n1", name: "Visible file", kind: "file", description: "", securityNotes: "", hiddenFromPlayers: false },
            { id: "n2", name: "Secret file", kind: "file", description: "", securityNotes: "", hiddenFromPlayers: true },
        ];
        b.networkNodes = [
            { id: "jackpoint", name: "Jackpoint", kind: "access", description: "", securityNotes: "", hiddenFromPlayers: false },
            { id: "camera", name: "Camera", kind: "device", description: "", securityNotes: "", hiddenFromPlayers: false },
            { id: "secret", name: "Hidden device", kind: "device", description: "", securityNotes: "", hiddenFromPlayers: true },
        ];
        const run = revealHost(createMatrixRun("r", "Run", ["a", "b"]), "a");
        const layout = { sceneId: "s", runId: "r", positions: [
            { hostId: "a", x: 200, y: 200 }, { hostId: "b", x: 400, y: 400 },
            { hostId: "a", nodeId: "n1", x: 300, y: 200 }, { hostId: "a", nodeId: "n2", x: 500, y: 200 },
            { hostId: "b", nodeId: "jackpoint", x: 600, y: 400 }, { hostId: "b", nodeId: "camera", x: 700, y: 400 },
            { hostId: "b", nodeId: "secret", x: 800, y: 400 },
        ] };
        type Token = { id: string; x: number; y: number; width: number; height: number; hidden: boolean; texture: { src: string }; getFlag: (scope: string, key: string) => unknown };
        const contents: Token[] = [];
        const created: Record<string, unknown>[] = [];
        const scene = {
            id: "s", grid: { size: 100 }, tokens: { contents },
            getFlag: () => undefined, setFlag: vi.fn().mockResolvedValue(undefined),
            createEmbeddedDocuments: vi.fn(async (_type: string, data: Record<string, unknown>[]) => {
                for (const entry of data) {
                    created.push(entry);
                    const flags = (entry.flags as { sr3e: Record<string, unknown> }).sr3e;
                    contents.push({ id: String(contents.length), x: Number(entry.x), y: Number(entry.y), width: Number(entry.width), height: Number(entry.height), hidden: false,
                        texture: entry.texture as { src: string }, getFlag: (_scope, key) => flags[key] });
                }
            }),
            updateEmbeddedDocuments: vi.fn().mockResolvedValue(undefined),
        };
        await publishMatrixEditorLayout(layout, run, [a, b], scene);
        expect(created.map((entry) => entry.name)).toEqual(["Visible", "Visible file", "Jackpoint", "Camera"]);
        expect(created[0]).toMatchObject({ x: 150, y: 150 });
        expect(created[2]).toMatchObject({ x: 568, y: 368, hidden: false });
        expect(created[3]).toMatchObject({ x: 668, y: 368, hidden: false });
        expect(scene.updateEmbeddedDocuments).toHaveBeenLastCalledWith("Token", [
            { _id: "1", x: 268, y: 168 }, { _id: "2", x: 568, y: 368 }, { _id: "3", x: 668, y: 368 },
        ]);
        expect(JSON.stringify(scene.setFlag.mock.calls)).not.toContain("Secret");
        expect(JSON.stringify(created)).not.toContain("Secret");
    });

    it("rejects mismatched and already occupied scenes before writing", async () => {
        vi.stubGlobal("game", { user: { isGM: true } });
        const scene = {
            id: "s", grid: { size: 100 }, tokens: { contents: [] },
            getFlag: () => ({ runId: "other", edges: [] }),
            setFlag: vi.fn(), createEmbeddedDocuments: vi.fn(), updateEmbeddedDocuments: vi.fn(),
        };
        const run = createMatrixRun("r", "Run", ["h"]);
        await expect(publishMatrixEditorLayout({ sceneId: "s", runId: "r", positions: [] }, run, [], scene)).rejects.toThrow("another Matrix map");
        expect(scene.createEmbeddedDocuments).not.toHaveBeenCalled();
        await expect(publishMatrixEditorLayout({ sceneId: "other", runId: "r", positions: [] }, run, [], scene)).rejects.toThrow("linked");
    });
});
