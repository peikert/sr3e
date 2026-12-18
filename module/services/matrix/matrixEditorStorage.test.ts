import { afterEach, describe, expect, it, vi } from "vitest";
import {
    findMatrixEditorLayout,
    isMatrixEditorLayout,
    removeMatrixHostFromEditorLayouts,
    saveMatrixEditorLayout,
} from "./matrixEditorStorage";

afterEach(() => vi.unstubAllGlobals());

describe("private Matrix scene layouts", () => {
    it("validates coordinates and rejects duplicate objects", () => {
        const position = { hostId: "h", x: 100, y: 200 };
        expect(isMatrixEditorLayout({ sceneId: "s", runId: "", positions: [position] })).toBe(true);
        expect(isMatrixEditorLayout({ sceneId: "s", runId: "", positions: [position, position] })).toBe(false);
        expect(isMatrixEditorLayout({ sceneId: "s", runId: "", positions: [{ ...position, x: Infinity }] })).toBe(false);
    });

    it("stores layouts in a GM-only journal rather than scene flags", async () => {
        const create = vi.fn().mockResolvedValue({});
        vi.stubGlobal("game", { user: { id: "gm", isGM: true }, journal: { contents: [] } });
        vi.stubGlobal("JournalEntry", { create });
        const layout = { sceneId: "s", runId: "", positions: [{ hostId: "secret", x: 10, y: 20 }] };
        await saveMatrixEditorLayout(layout);
        expect(create).toHaveBeenCalledWith(expect.objectContaining({
            ownership: { default: 0, gm: 3 },
            flags: { sr3e: { matrixEditorLayout: layout } },
        }));
    });

    it("updates the existing scene layout without creating another journal", async () => {
        const layout = { sceneId: "s", runId: "r", positions: [{ hostId: "h", x: 10, y: 20 }] };
        const update = vi.fn().mockResolvedValue(undefined);
        const create = vi.fn();
        const document = { name: "layout", getFlag: () => layout, update, ownership: { default: 0, gm: 3 } };
        vi.stubGlobal("game", { user: { id: "gm", isGM: true }, users: { get: () => ({ isGM: true }) }, journal: { contents: [document] } });
        vi.stubGlobal("JournalEntry", { create });
        const next = { ...layout, positions: [] };
        await saveMatrixEditorLayout(next);
        expect(update).toHaveBeenCalledWith({ "flags.sr3e.matrixEditorLayout": next });
        expect(create).not.toHaveBeenCalled();
    });

    it("removes a deleted host and its resources from every private scene layout", async () => {
        const layout = {
            sceneId: "s",
            runId: "",
            positions: [
                { hostId: "deleted", x: 10, y: 20 },
                { hostId: "deleted", nodeId: "resource", x: 30, y: 40 },
                { hostId: "kept", x: 50, y: 60 },
            ],
            excludedNodeKeys: ['node:["deleted","resource"]', 'node:["kept","resource"]'],
        };
        const update = vi.fn().mockResolvedValue(undefined);
        const document = {
            name: "layout",
            getFlag: () => layout,
            update,
            ownership: { default: 0, gm: 3 },
        };
        vi.stubGlobal("game", {
            user: { id: "gm", isGM: true },
            users: { get: () => ({ isGM: true }) },
            journal: { contents: [document] },
        });

        await removeMatrixHostFromEditorLayouts("deleted");

        expect(update).toHaveBeenCalledWith({
            "flags.sr3e.matrixEditorLayout": {
                ...layout,
                positions: [{ hostId: "kept", x: 50, y: 60 }],
                excludedNodeKeys: ['node:["kept","resource"]'],
            },
        });
    });

    it("rejects access by players and duplicate scene layouts", () => {
        vi.stubGlobal("game", { user: { isGM: false }, journal: { contents: [] } });
        expect(() => findMatrixEditorLayout("s")).toThrow("Only the GM");
        const data = { sceneId: "s", runId: "", positions: [] };
        const document = { name: "layout", getFlag: () => data, ownership: { default: 0 } };
        vi.stubGlobal("game", { user: { isGM: true }, users: { get: () => undefined }, journal: { contents: [document, document] } });
        expect(() => findMatrixEditorLayout("s")).toThrow("More than one");
    });

    it("refuses to write layouts to journals accessible to players", async () => {
        const layout = { sceneId: "s", runId: "", positions: [] };
        const update = vi.fn();
        const document = { name: "public", getFlag: () => layout, update, ownership: { default: 0, player: 2 } };
        vi.stubGlobal("game", {
            user: { id: "gm", isGM: true },
            users: { get: () => ({ isGM: false }) },
            journal: { contents: [document] },
        });
        await expect(saveMatrixEditorLayout(layout)).rejects.toThrow("not private to GMs");
        expect(update).not.toHaveBeenCalled();
    });
});
