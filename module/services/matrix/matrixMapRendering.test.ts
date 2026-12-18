import { afterEach, describe, expect, it, vi } from "vitest";
import { hostKey } from "./matrixMap";
import { registerMatrixMapHooks } from "./matrixMapScene";
import { createMatrixRun } from "./matrixData";
import { revealHost } from "./matrixNavigation";

afterEach(() => vi.unstubAllGlobals());

describe("Matrix map rendering", () => {
    it("redraws visible connections when tokens move and clears them for hidden endpoints", () => {
        const hooks = new Map<string, () => void>();
        vi.stubGlobal("Hooks", { on: (name: string, callback: () => void) => hooks.set(name, callback) });
        const graphics = {
            eventMode: "", lineStyle: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), destroy: vi.fn(),
        };
        graphics.lineStyle.mockReturnValue(graphics);
        graphics.moveTo.mockReturnValue(graphics);
        graphics.lineTo.mockReturnValue(graphics);
        const overlay = {
            destroyed: false, parent: null as unknown, eventMode: "",
            removeChildren: vi.fn(() => []), addChild: vi.fn(), destroy: vi.fn(),
        };
        class Text {
            eventMode = ""; rotation = 0; anchor = { set() {} }; position = { set() {} };
        }
        vi.stubGlobal("PIXI", { Graphics: class { constructor() { return graphics; } }, Container: class { constructor() { return overlay; } }, Text });
        vi.stubGlobal("window", { devicePixelRatio: 1 });
        vi.stubGlobal("ui", { notifications: { error: vi.fn() } });
        const token = (id: string, x: number) => ({
            x, y: 0, w: 100, h: 100, visible: true,
            document: { hidden: false, getFlag: (_scope: string, key: string) => key === "matrixHostToken" ? { runId: "run", hostId: id } : undefined },
        });
        const a = token("a", 0), b = token("b", 200);
        const layer = { placeables: [a, b], addChildAt: vi.fn(() => { overlay.parent = layer; }) };
        const scene = { getFlag: (_scope: string, key: string) => key === "matrixMap" ? { runId: "run", edges: [{ from: hostKey("a"), to: hostKey("b") }] } : undefined };
        vi.stubGlobal("game", { user: null });
        vi.stubGlobal("canvas", { ready: true, scene, tokens: layer });
        registerMatrixMapHooks();
        hooks.get("canvasReady")!();
        expect(graphics.moveTo).toHaveBeenCalledWith(50, 50);
        expect(graphics.lineTo).toHaveBeenCalledWith(250, 50);
        expect(graphics.lineTo).toHaveBeenCalledTimes(3);
        b.x = 400;
        hooks.get("refreshToken")!();
        expect(graphics.lineTo).toHaveBeenCalledWith(450, 50);
        graphics.lineTo.mockClear();
        b.visible = false;
        hooks.get("refreshToken")!();
        expect(graphics.lineTo).not.toHaveBeenCalled();
        hooks.get("canvasTearDown")!();
        expect(overlay.destroy).toHaveBeenCalledWith({ children: true });
    });

    it("draws the persona band in a distinct color and follows both endpoints and the host link", () => {
        const hooks = new Map<string, () => void>();
        vi.stubGlobal("Hooks", { on: (name: string, callback: () => void) => hooks.set(name, callback) });
        const graphics = { eventMode: "", lineStyle: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), destroy: vi.fn() };
        graphics.lineStyle.mockReturnValue(graphics);
        graphics.moveTo.mockReturnValue(graphics);
        graphics.lineTo.mockReturnValue(graphics);
        const overlay = {
            destroyed: false, parent: null as unknown, eventMode: "",
            removeChildren: vi.fn(() => []), addChild: vi.fn(), destroy: vi.fn(),
        };
        class Text { anchor = { set() {} }; position = { set() {} }; }
        vi.stubGlobal("PIXI", { Graphics: class { constructor() { return graphics; } }, Container: class { constructor() { return overlay; } }, Text });
        vi.stubGlobal("window", { devicePixelRatio: 1 });
        vi.stubGlobal("game", { user: null });
        const host = (id: string, x: number) => ({
            x, y: 0, w: 100, h: 100, visible: true,
            document: { id, hidden: false, getFlag: (_scope: string, key: string) => key === "matrixHostToken" ? { runId: "run", hostId: id } : undefined },
        });
        const persona = {
            x: 0, y: 200, w: 100, h: 100, visible: true,
            document: { id: "persona", hidden: false, getFlag: (_scope: string, key: string) => key === "matrixFreePersonaToken" ? { actorId: "actor" } : undefined },
        };
        const a = host("a", 200), b = host("b", 400);
        const layer = { placeables: [persona, a, b], addChildAt: vi.fn(() => { overlay.parent = layer; }) };
        let hostId = "a";
        const scene = { getFlag: (_scope: string, key: string) =>
            key === "matrixMap" ? { runId: "run", edges: [] }
                : key === "matrixPersonaLinks" ? { runId: "run", links: [{ tokenId: "persona", hostId }] } : undefined };
        vi.stubGlobal("canvas", { ready: true, scene, tokens: layer });
        registerMatrixMapHooks();
        hooks.get("canvasReady")!();
        expect(graphics.lineStyle).toHaveBeenCalledWith(12, 0x176f87, 1);
        expect(graphics.moveTo).toHaveBeenCalledWith(50, 250);
        expect(graphics.lineTo).toHaveBeenCalledWith(250, 50);

        persona.x = 100;
        hostId = "b";
        hooks.get("refreshToken")!();
        expect(graphics.moveTo).toHaveBeenLastCalledWith(150, 250);
        expect(graphics.lineTo).toHaveBeenLastCalledWith(450, 50);
        graphics.lineTo.mockClear();
        b.visible = false;
        hooks.get("refreshToken")!();
        expect(graphics.lineTo).not.toHaveBeenCalled();
        hooks.get("canvasTearDown")!();
    });

    it("publishes and removes the connection when a persona is placed or hidden after login", async () => {
        const hooks = new Map<string, (...args: unknown[]) => void>();
        vi.stubGlobal("Hooks", { on: (name: string, callback: (...args: unknown[]) => void) => hooks.set(name, callback) });
        const run = revealHost(createMatrixRun("run", "Run", ["a"]), "a");
        run.navigation!.locations.actor = "a";
        const document = { name: "Run", getFlag: (_scope: string, key: string) => key === "matrixRun" ? run : undefined };
        const journal = { contents: [document] };
        const gameState = { user: { id: "gm", isGM: true }, users: { activeGM: { id: "gm" } }, journal, scenes: { contents: [] as unknown[] } };
        vi.stubGlobal("game", gameState);
        vi.stubGlobal("canvas", { ready: false });
        const host = {
            id: "host", actorId: null, hidden: false,
            getFlag: (_scope: string, key: string) => key === "matrixHostToken" ? { runId: "run", hostId: "a" } : undefined,
        };
        const persona = {
            id: "persona", actorId: "actor", hidden: false,
            getFlag: (_scope: string, key: string) => key === "matrixFreePersonaToken" ? { actorId: "actor", deckId: "deck" } : undefined,
        };
        const flags: Record<string, unknown> = { matrixMap: { runId: "run", edges: [] } };
        const scene = {
            id: "hook-scene", tokens: { contents: [host, persona] },
            getFlag: (_scope: string, key: string) => flags[key],
            setFlag: vi.fn(async (_scope: string, key: string, value: unknown) => { flags[key] = value; }),
        };
        gameState.scenes.contents.push(scene);
        registerMatrixMapHooks();
        hooks.get("createToken")!({ parent: scene });
        await vi.waitFor(() => expect(flags.matrixPersonaLinks).toEqual({ runId: "run", links: [{ tokenId: "persona", hostId: "a" }] }));
        persona.hidden = true;
        hooks.get("updateToken")!({ parent: scene }, { hidden: true });
        await vi.waitFor(() => expect(flags.matrixPersonaLinks).toEqual({ runId: "run", links: [] }));
        persona.hidden = false;
        hooks.get("updateToken")!({ parent: scene }, { hidden: false });
        await vi.waitFor(() => expect(flags.matrixPersonaLinks).toEqual({ runId: "run", links: [{ tokenId: "persona", hostId: "a" }] }));
        journal.contents = [];
        hooks.get("deleteJournalEntry")!(document);
        await vi.waitFor(() => expect(flags.matrixPersonaLinks).toEqual({ runId: "run", links: [] }));
    });
});
