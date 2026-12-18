import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MatrixEditorLayout } from "./matrixEditorStorage";
import type { MatrixHost, MatrixRun } from "./matrixTypes";

const state = vi.hoisted(() => ({
    layout: undefined as MatrixEditorLayout | undefined,
    hosts: [] as Array<{ document: { id: string }; data: MatrixHost }>,
    runs: [] as Array<{ document: { id: string }; data: MatrixRun }>,
    answers: [] as Array<Record<string, string>>,
    publish: vi.fn(),
    rebind: vi.fn(),
    confirm: vi.fn(),
    menu: [] as Array<{ label: string; action: () => void }>,
    sprites: [] as Array<{ position: { x: number; y: number; set(x: number, y: number): void } }>,
    texts: [] as Array<{ text: string; resolution: number }>,
}));

vi.mock("./matrixEditorStorage", () => ({
    findMatrixEditorLayout: () => state.layout ? { data: state.layout } : null,
    saveMatrixEditorLayout: async (layout: MatrixEditorLayout) => { state.layout = layout; },
}));
vi.mock("./matrixStorage", () => ({
    listMatrixHosts: () => state.hosts,
    listMatrixRuns: () => state.runs,
    createMatrixHostDocument: async (data: MatrixHost) => { state.hosts.push({ document: { id: data.id }, data }); },
    updateMatrixHostDocument: async (document: { id: string }, data: MatrixHost) => {
        const record = state.hosts.find((entry) => entry.document.id === document.id);
        if (!record) throw new Error("Missing host");
        record.data = data;
    },
    createMatrixRunDocument: async (data: MatrixRun) => { state.runs.push({ document: { id: data.id }, data }); },
    updateMatrixRunDocument: async (document: { id: string }, data: MatrixRun) => {
        const record = state.runs.find((entry) => entry.document.id === document.id);
        if (!record) throw new Error("Missing run");
        record.data = data;
    },
}));
vi.mock("./matrixEditorPublish", () => ({
    editorPositionKey: (position: { hostId: string; nodeId?: string }) => JSON.stringify([position.hostId, position.nodeId]),
    publishMatrixEditorLayout: state.publish,
}));
vi.mock("./matrixPlayerAccess", () => ({ publishPlayerViews: vi.fn() }));
vi.mock("./matrixMapScene", () => ({ rebindMatrixMap: state.rebind, syncConfiguredMatrixMaps: vi.fn() }));
vi.mock("./matrixIcons", () => ({ matrixIcon: () => "icon.svg", matrixTokenFolder: () => "" }));
vi.mock("./matrixEditorContextMenu", () => ({
    closeMatrixEditorMenu: vi.fn().mockResolvedValue(undefined),
    showMatrixEditorMenu: vi.fn(async (_event: unknown, actions: typeof state.menu) => { state.menu = actions; }),
}));
vi.mock("../../sheets/MatrixHostManagerApp", () => ({ MatrixHostManagerApp: { open: vi.fn() } }));
vi.mock("../../sheets/MatrixRunMonitorApp", () => ({ MatrixRunMonitorApp: { open: vi.fn() } }));

import { registerMatrixEditor } from "./matrixEditor";
import { createMatrixHost, createMatrixRun } from "./matrixData";

type TestLayer = {
    active: boolean;
    _activate(): void;
    _onClickLeft(event: unknown): void;
    _onClickRight(event: unknown): void;
    _onDragLeftStart(event: unknown): void;
    _onDragLeftMove(event: unknown): void;
    _onDragLeftDrop(event: unknown): void;
};

describe("Matrix scene tools", () => {
    beforeEach(() => {
        state.layout = undefined; state.hosts = []; state.runs = []; state.answers = []; state.menu = []; state.sprites = []; state.texts = []; state.publish.mockReset(); state.rebind.mockReset(); state.confirm.mockReset().mockResolvedValue(true);
        let id = 0;
        class Layer {
            static get layerOptions() { return {}; }
            active = true;
            children: Array<{ destroy(options?: unknown): void }> = [];
            activate() { return this; }
            removeChildren() { const children = [...this.children]; this.children = []; return children; }
            addChild(child: { destroy(options?: unknown): void }) { this.children.push(child); return child; }
            removeChild(child: { destroy(options?: unknown): void }) { this.children = this.children.filter((entry) => entry !== child); return child; }
            destroy() { this.removeChildren().forEach((child) => child.destroy({ children: true })); }
        }
        class Graphics {
            eventMode = "";
            clear() { return this; }
            lineStyle() { return this; }
            moveTo() { return this; }
            lineTo() { return this; }
            drawCircle() { return this; }
            drawRect() { return this; }
            destroy() {}
        }
        class Container extends Layer {
            eventMode = "";
        }
        class Text {
            eventMode = ""; rotation = 0; anchor = { set() {} };
            position = { x: 0, y: 0, set(x: number, y: number) { this.x = x; this.y = y; } };
            resolution = 1;
            constructor(public text: string) { state.texts.push(this); }
            destroy() {}
        }
        const sprite = () => {
            const result = {
                eventMode: "", anchor: { set() {} },
                position: { x: 0, y: 0, set(x: number, y: number) { this.x = x; this.y = y; } },
                width: 0, height: 0, destroy() {},
            };
            state.sprites.push(result);
            return result;
        };
        vi.stubGlobal("PIXI", { Graphics, Container, Text, Sprite: { from: sprite } });
        vi.stubGlobal("CONFIG", { Canvas: { layers: {} } });
        vi.stubGlobal("foundry", {
            canvas: { layers: { InteractionLayer: Layer } },
            utils: { randomID: () => `id${++id}` },
            applications: { api: { DialogV2: { input: async () => state.answers.shift() ?? null, confirm: state.confirm } } },
        });
        vi.stubGlobal("game", { user: { isGM: true }, activeTool: "", i18n: { localize: (key: string) => key }, items: { get: () => null } });
        vi.stubGlobal("ui", { notifications: { error: vi.fn(), info: vi.fn() } });
        vi.stubGlobal("window", { devicePixelRatio: 1 });
        vi.stubGlobal("Hooks", { on: vi.fn() });
        vi.stubGlobal("canvas", { scene: { id: "scene", grid: { size: 100 }, getFlag: () => undefined }, stage: {} });
        registerMatrixEditor();
    });

    it("rebinds a scene whose run was deleted to a newly created run", async () => {
        state.layout = { sceneId: "scene", runId: "deleted", positions: [{ hostId: "a", x: 100, y: 200 }] };
        state.hosts = [{ document: { id: "a" }, data: createMatrixHost("a", "A", "easy", "blue", () => 1) }];
        state.answers.push({ runId: "", name: "New run" });
        const Layer = (CONFIG.Canvas.layers as unknown as Record<string, { layerClass: new () => TestLayer }>).sr3eMatrix!.layerClass;
        (canvas as unknown as { sr3eMatrix: TestLayer }).sr3eMatrix = new Layer();
        const Controls = Layer as unknown as { prepareSceneControls(): { tools: { bindRun: { onChange(): void } } } };
        Controls.prepareSceneControls().tools.bindRun.onChange();
        await vi.waitFor(() => expect(state.publish).toHaveBeenCalled());
        expect(state.confirm).toHaveBeenCalledOnce();
        expect(state.rebind).toHaveBeenCalledWith(canvas.scene, "id1", "deleted");
        expect(state.layout).toEqual({ sceneId: "scene", runId: "id1", positions: [{ hostId: "a", x: 100, y: 200 }] });
        expect(state.runs[0]!.data.hostIds).toEqual(["a"]);
    });

    it("rebinds to an existing active run and preserves its other hosts", async () => {
        state.layout = { sceneId: "scene", runId: "old", positions: [{ hostId: "a", x: 100, y: 200 }] };
        state.hosts = [{ document: { id: "a" }, data: createMatrixHost("a", "A", "easy", "blue", () => 1) }];
        state.runs = [{ document: { id: "new" }, data: createMatrixRun("new", "New", ["b"]) }];
        state.answers.push({ runId: "new", name: "" });
        const Layer = (CONFIG.Canvas.layers as unknown as Record<string, { layerClass: new () => TestLayer }>).sr3eMatrix!.layerClass;
        (canvas as unknown as { sr3eMatrix: TestLayer }).sr3eMatrix = new Layer();
        const Controls = Layer as unknown as { prepareSceneControls(): { tools: { bindRun: { onChange(): void } } } };
        Controls.prepareSceneControls().tools.bindRun.onChange();
        await vi.waitFor(() => expect(state.publish).toHaveBeenCalled());
        expect(state.runs[0]!.data.hostIds).toEqual(["b", "a"]);
        expect(state.rebind).toHaveBeenCalledWith(canvas.scene, "new", "old");
        expect(state.layout?.runId).toBe("new");
    });

    it("does not change anything when reassigning is cancelled", async () => {
        state.layout = { sceneId: "scene", runId: "old", positions: [{ hostId: "a", x: 100, y: 200 }] };
        state.answers.push({ runId: "", name: "New run" });
        state.confirm.mockResolvedValue(false);
        const Layer = (CONFIG.Canvas.layers as unknown as Record<string, { layerClass: new () => TestLayer }>).sr3eMatrix!.layerClass;
        (canvas as unknown as { sr3eMatrix: TestLayer }).sr3eMatrix = new Layer();
        const Controls = Layer as unknown as { prepareSceneControls(): { tools: { bindRun: { onChange(): void } } } };
        Controls.prepareSceneControls().tools.bindRun.onChange();
        await vi.waitFor(() => expect(state.confirm).toHaveBeenCalled());
        expect(state.runs).toEqual([]);
        expect(state.layout.runId).toBe("old");
        expect(state.rebind).not.toHaveBeenCalled();
        expect(state.publish).not.toHaveBeenCalled();
    });

    it("does not offer the Matrix editor to players", () => {
        (game as unknown as { user: { isGM: boolean } }).user.isGM = false;
        const Layer = (CONFIG.Canvas.layers as unknown as Record<string, { layerClass: { prepareSceneControls(): unknown } }>).sr3eMatrix!.layerClass;
        expect(Layer.prepareSceneControls()).toBeNull();
    });

    it("uses the actions tool for dragging without a separate move tool", () => {
        const Layer = (CONFIG.Canvas.layers as unknown as Record<string, { layerClass: { prepareSceneControls(): { tools: Record<string, unknown> } } }>).sr3eMatrix!.layerClass;
        const tools = Layer.prepareSceneControls().tools;
        expect(tools).toHaveProperty("actions");
        expect(tools).not.toHaveProperty("move");
    });

    it("marks a visible access point green even when its host is unrevealed", () => {
        const host = createMatrixHost("host", "Secret host", "easy", "blue", () => 1);
        host.networkNodes = [
            { id: "jackpoint", name: "Jackpoint", kind: "access", description: "", securityNotes: "", hiddenFromPlayers: false },
            { id: "device", name: "Camera", kind: "device", description: "", securityNotes: "", hiddenFromPlayers: false },
        ];
        state.hosts = [{ document: { id: host.id }, data: host }];
        state.runs = [{
            document: { id: "run" },
            data: { ...createMatrixRun("run", "Run", [host.id]), navigation: { knownHostIds: [], knownLinks: [], locations: {} } },
        }];
        state.layout = { sceneId: "scene", runId: "run", positions: [
            { hostId: host.id, x: 100, y: 100 },
            { hostId: host.id, nodeId: "jackpoint", x: 200, y: 200 },
            { hostId: host.id, nodeId: "device", x: 300, y: 200 },
        ] };
        const Layer = (CONFIG.Canvas.layers as unknown as Record<string, { layerClass: new () => TestLayer }>).sr3eMatrix!.layerClass;
        const layer = new Layer();
        (canvas as unknown as { sr3eMatrix: TestLayer }).sr3eMatrix = layer;
        layer._activate();
        expect(state.texts.map((text) => text.text)).toContain("● Jackpoint");
        expect(state.texts.map((text) => text.text)).toContain("● Camera");
        expect(state.texts.map((text) => text.text)).toContain("○ Secret host");
    });

    it("selects a group with a marquee and offers safe bulk actions", async () => {
        const a = createMatrixHost("a", "Alpha", "easy", "blue", () => 1);
        const b = createMatrixHost("b", "Beta", "easy", "blue", () => 1);
        a.networkNodes = [
            { id: "visible", name: "Visible", kind: "file", description: "", securityNotes: "", hiddenFromPlayers: false },
            { id: "hidden", name: "Hidden", kind: "file", description: "", securityNotes: "", hiddenFromPlayers: true },
        ];
        const run = createMatrixRun("run", "Run", ["a", "b"]);
        run.navigation = { knownHostIds: ["a"], knownLinks: [], locations: {} };
        state.hosts = [{ document: { id: "a" }, data: a }, { document: { id: "b" }, data: b }];
        state.runs = [{ document: { id: "run" }, data: run }];
        state.layout = { sceneId: "scene", runId: "run", positions: [
            { hostId: "a", x: 100, y: 100 },
            { hostId: "b", x: 400, y: 100 },
            { hostId: "a", nodeId: "visible", x: 200, y: 300 },
            { hostId: "a", nodeId: "hidden", x: 300, y: 400 },
        ] };
        const Layer = (CONFIG.Canvas.layers as unknown as Record<string, { layerClass: new () => TestLayer }>).sr3eMatrix!.layerClass;
        const layer = new Layer();
        (canvas as unknown as { sr3eMatrix: TestLayer }).sr3eMatrix = layer;
        (game as unknown as { activeTool: string }).activeTool = "actions";
        layer._activate();
        const visibilityLabels = state.texts.filter((text) => /^[●○] /.test(text.text));
        expect(visibilityLabels).toHaveLength(4);
        expect(visibilityLabels.every((text) => text.resolution === Math.max(2, window.devicePixelRatio))).toBe(true);
        const event = (x: number, y: number, shiftKey = false) => ({
            getLocalPosition: () => ({ x, y }),
            nativeEvent: { shiftKey },
        });
        layer._onDragLeftStart(event(20, 20));
        layer._onDragLeftMove(event(150, 150));
        layer._onDragLeftDrop(event(150, 150));
        layer._onDragLeftStart(event(150, 50, true));
        layer._onDragLeftMove(event(480, 480, true));
        layer._onDragLeftDrop(event(480, 480, true));
        layer._onClickRight({
            ...event(500, 500),
            nativeEvent: { preventDefault: vi.fn() },
        });
        await vi.waitFor(() => expect(state.menu.length).toBeGreaterThan(0));
        expect(state.menu.map((entry) => entry.label)).toEqual(expect.arrayContaining([
            "sr3e.matrixEditor.removeSelected",
            "sr3e.matrixEditor.revealSelectedHosts",
            "sr3e.matrixEditor.hideSelectedHosts",
            "sr3e.matrixEditor.hideSelectedResources",
            "sr3e.matrixEditor.revealSelectedResources",
        ]));
        await new Promise((resolve) => setTimeout(resolve, 0));
        const selectGroupAndOpenMenu = async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
            layer._onDragLeftStart(event(20, 20));
            layer._onDragLeftMove(event(480, 480));
            layer._onDragLeftDrop(event(480, 480));
            state.menu = [];
            layer._onClickRight({ ...event(500, 500), nativeEvent: { preventDefault: vi.fn() } });
            await vi.waitFor(() => expect(state.menu.length).toBeGreaterThan(0));
            await new Promise((resolve) => setTimeout(resolve, 0));
        };
        state.menu.find((entry) => entry.label === "sr3e.matrixEditor.revealSelectedRunResources")!.action();
        await vi.waitFor(() => expect(state.runs[0]!.data.navigation?.knownNetworkNodes).toEqual([
            { hostId: "a", nodeId: "visible" }, { hostId: "a", nodeId: "hidden" },
        ]));
        expect(state.hosts[0]!.data.networkNodes.map((node) => node.hiddenFromPlayers)).toEqual([false, true]);
        await selectGroupAndOpenMenu();
        state.menu.find((entry) => entry.label === "sr3e.matrixEditor.forgetSelectedRunResources")!.action();
        await vi.waitFor(() => expect(state.runs[0]!.data.navigation?.knownNetworkNodes).toEqual([]));
        expect(state.hosts[0]!.data.networkNodes.map((node) => node.hiddenFromPlayers)).toEqual([false, true]);
        await selectGroupAndOpenMenu();
        state.menu.find((entry) => entry.label === "sr3e.matrixEditor.hideSelectedResources")!.action();
        await vi.waitFor(() => expect(state.hosts[0]!.data.networkNodes.every((node) => node.hiddenFromPlayers)).toBe(true));
        await selectGroupAndOpenMenu();
        state.menu.find((entry) => entry.label === "sr3e.matrixEditor.revealSelectedResources")!.action();
        await vi.waitFor(() => expect(state.hosts[0]!.data.networkNodes.every((node) => !node.hiddenFromPlayers)).toBe(true));
        await selectGroupAndOpenMenu();
        state.menu.find((entry) => entry.label === "sr3e.matrixEditor.hideSelectedHosts")!.action();
        await vi.waitFor(() => expect(state.runs[0]!.data.navigation?.knownHostIds).toEqual([]));
        await selectGroupAndOpenMenu();
        state.menu.find((entry) => entry.label === "sr3e.matrixEditor.removeSelected")!.action();
        await vi.waitFor(() => expect(state.layout?.positions).toEqual([]));
        await vi.waitFor(() => expect(state.publish).toHaveBeenCalled());
        expect(state.layout?.excludedNodeKeys).toEqual(expect.arrayContaining([
            JSON.stringify(["a", "visible"]),
            JSON.stringify(["a", "hidden"]),
        ]));
        expect(state.hosts).toHaveLength(2);
    });

    it("distinguishes opposite directions when opening a connection menu", async () => {
        const a = createMatrixHost("a", "Alpha", "easy", "blue", () => 1);
        const b = createMatrixHost("b", "Beta", "easy", "blue", () => 1);
        a.linkedHostIds = ["b"]; b.linkedHostIds = ["a"];
        state.hosts = [{ document: { id: "a" }, data: a }, { document: { id: "b" }, data: b }];
        state.layout = { sceneId: "scene", runId: "", positions: [{ hostId: "a", x: 100, y: 100 }, { hostId: "b", x: 400, y: 100 }] };
        const Layer = (CONFIG.Canvas.layers as unknown as Record<string, { layerClass: new () => TestLayer }>).sr3eMatrix!.layerClass;
        const layer = new Layer();
        (canvas as unknown as { sr3eMatrix: TestLayer }).sr3eMatrix = layer;
        (game as unknown as { activeTool: string }).activeTool = "actions";
        const click = (y: number) => layer._onClickRight({ getLocalPosition: () => ({ x: 250, y }), nativeEvent: { preventDefault: vi.fn() } });
        click(108);
        await vi.waitFor(() => expect(state.menu[0]?.label).toContain("Alpha → Beta"));
        await new Promise((resolve) => setTimeout(resolve, 0));
        state.menu = [];
        click(92);
        await vi.waitFor(() => expect(state.menu[0]?.label).toContain("Beta → Alpha"));
    });

    it("opens actions only on right-click and cancels pending connections with right-click", async () => {
        const a = createMatrixHost("a", "Alpha", "easy", "blue", () => 1);
        const b = createMatrixHost("b", "Beta", "easy", "blue", () => 1);
        state.hosts = [{ document: { id: "a" }, data: a }, { document: { id: "b" }, data: b }];
        state.layout = { sceneId: "scene", runId: "", positions: [{ hostId: "a", x: 100, y: 100 }, { hostId: "b", x: 400, y: 100 }] };
        const Layer = (CONFIG.Canvas.layers as unknown as Record<string, { layerClass: new () => TestLayer }>).sr3eMatrix!.layerClass;
        const layer = new Layer();
        (canvas as unknown as { sr3eMatrix: TestLayer }).sr3eMatrix = layer;
        const leftClick = (x: number, y: number) => layer._onClickLeft({ getLocalPosition: () => ({ x, y }) });
        const rightClick = (x: number, y: number) => layer._onClickRight({ getLocalPosition: () => ({ x, y }), nativeEvent: { preventDefault: vi.fn() } });
        (game as unknown as { activeTool: string }).activeTool = "actions";
        leftClick(200, 200);
        expect(state.menu).toHaveLength(0);
        rightClick(100, 100);
        await vi.waitFor(() => expect(state.menu).toHaveLength(3));
        expect(state.menu.map((entry) => entry.label)).not.toContain("sr3e.matrixEditor.removeSelected");
        await new Promise((resolve) => setTimeout(resolve, 0));
        state.menu.find((entry) => entry.label === "sr3e.matrixEditor.connect")!.action();
        rightClick(200, 200);
        expect(ui.notifications.info).toHaveBeenCalledWith("sr3e.matrixEditor.connectionCancelled");
        leftClick(400, 100);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(state.hosts[0]!.data.linkedHostIds).toEqual([]);
    });

    it("toggles a single host between revealed and hidden", async () => {
        const host = createMatrixHost("a", "Alpha", "easy", "blue", () => 1);
        const run = createMatrixRun("run", "Run", ["a"]);
        run.navigation = { knownHostIds: ["a"], knownLinks: [], locations: {} };
        state.hosts = [{ document: { id: "a" }, data: host }];
        state.runs = [{ document: { id: "run" }, data: run }];
        state.layout = { sceneId: "scene", runId: "run", positions: [{ hostId: "a", x: 100, y: 100 }] };
        const Layer = (CONFIG.Canvas.layers as unknown as Record<string, { layerClass: new () => TestLayer }>).sr3eMatrix!.layerClass;
        const layer = new Layer();
        (canvas as unknown as { sr3eMatrix: TestLayer }).sr3eMatrix = layer;
        const rightClick = () => layer._onClickRight({
            getLocalPosition: () => ({ x: 100, y: 100 }),
            nativeEvent: { preventDefault: vi.fn() },
        });

        rightClick();
        await vi.waitFor(() => expect(state.menu.map((entry) => entry.label)).toContain("sr3e.matrixEditor.hideHost"));
        await new Promise((resolve) => setTimeout(resolve, 0));
        state.menu.find((entry) => entry.label === "sr3e.matrixEditor.hideHost")!.action();
        await vi.waitFor(() => expect(state.runs[0]!.data.navigation?.knownHostIds).toEqual([]));
        await new Promise((resolve) => setTimeout(resolve, 0));

        state.menu = [];
        rightClick();
        await vi.waitFor(() => expect(state.menu.map((entry) => entry.label)).toContain("sr3e.matrixEditor.revealHost"));
        await new Promise((resolve) => setTimeout(resolve, 0));
        state.menu.find((entry) => entry.label === "sr3e.matrixEditor.revealHost")!.action();
        await vi.waitFor(() => expect(state.runs[0]!.data.navigation?.knownHostIds).toEqual(["a"]));
    });

    it("prepares hosts and resources privately, then binds a run and reveals a bidirectional link", async () => {
        const Layer = (CONFIG.Canvas.layers as unknown as Record<string, { layerClass: new () => TestLayer }>).sr3eMatrix!.layerClass;
        const layer = new Layer();
        (canvas as unknown as { sr3eMatrix: TestLayer }).sr3eMatrix = layer;
        const click = (x: number, y: number) => layer._onClickRight({ getLocalPosition: () => ({ x, y }), nativeEvent: { preventDefault: vi.fn() } });
        const leftClick = (x: number, y: number) => layer._onClickLeft({ getLocalPosition: () => ({ x, y }) });
        const tool = (name: string) => { (game as unknown as { activeTool: string }).activeTool = name; };
        const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
        const choose = async (x: number, y: number, name: string) => {
            state.menu = [];
            click(x, y);
            await vi.waitFor(() => expect(state.menu.length).toBeGreaterThan(0));
            await settle();
            const entry = state.menu.find((item) => item.label === `sr3e.matrixEditor.${name}` || item.label.startsWith(`sr3e.matrixEditor.${name}: `));
            expect(entry).toBeDefined();
            entry!.action();
        };
        tool("actions");
        state.answers.push({ name: "Alpha", entryClass: "easy", securityCode: "blue" });
        await choose(100, 100, "host");
        await vi.waitFor(() => expect(state.hosts).toHaveLength(1));
        await settle();
        state.answers.push({ name: "Beta", entryClass: "average", securityCode: "green" });
        await choose(400, 100, "host");
        await vi.waitFor(() => expect(state.hosts).toHaveLength(2));
        await settle();
        state.answers.push({ name: "File", kind: "file", hostId: "id1" });
        await choose(100, 300, "resource");
        await vi.waitFor(() => expect(state.hosts[0]!.data.networkNodes).toHaveLength(1));
        await settle();
        expect(state.hosts[0]!.data.networkNodes[0]!.hiddenFromPlayers).toBe(true);
        expect(state.publish).not.toHaveBeenCalled();

        await choose(100, 100, "connect");
        await vi.waitFor(() => expect(ui.notifications.info).toHaveBeenCalled());
        await settle();
        leftClick(400, 100);
        await vi.waitFor(() => expect(state.hosts[0]!.data.linkedHostIds).toEqual(["id2"]));
        expect(state.hosts[1]!.data.linkedHostIds).toEqual(["id1"]);
        await settle();

        const Controls = Layer as unknown as { prepareSceneControls(): { tools: { bindRun: { onChange(): void } } } };
        state.answers.push({ runId: "", name: "Run" });
        Controls.prepareSceneControls().tools.bindRun.onChange();
        await vi.waitFor(() => expect(state.layout?.runId).toBe("id4"));
        await settle();
        expect(state.runs[0]!.data.hostIds).toEqual(["id1", "id2"]);

        await choose(100, 100, "revealHost");
        await vi.waitFor(() => expect(state.runs[0]!.data.navigation?.knownHostIds).toEqual(["id1"]));
        await settle();
        await choose(400, 100, "revealHost");
        await vi.waitFor(() => expect(state.runs[0]!.data.navigation?.knownHostIds).toEqual(["id1", "id2"]));
        await settle();
        await choose(250, 100, "revealLink");
        await vi.waitFor(() => expect(state.runs[0]!.data.navigation?.knownLinks).toEqual([
            { from: "id1", to: "id2" },
            { from: "id2", to: "id1" },
        ]));
        await settle();
        await choose(100, 300, "revealRunResource");
        await vi.waitFor(() => expect(state.runs[0]!.data.navigation?.knownNetworkNodes).toEqual([{ hostId: "id1", nodeId: "id3" }]));
        expect(state.hosts[0]!.data.networkNodes[0]!.hiddenFromPlayers).toBe(true);
        await settle();
        await choose(100, 300, "forgetRunResource");
        await vi.waitFor(() => expect(state.runs[0]!.data.navigation?.knownNetworkNodes).toEqual([]));
        expect(state.hosts[0]!.data.networkNodes[0]!.hiddenFromPlayers).toBe(true);
        await settle();
        await choose(100, 300, "resourceVisibility");
        await vi.waitFor(() => expect(state.hosts[0]!.data.networkNodes[0]!.hiddenFromPlayers).toBe(false));
        await settle();
        tool("actions");
        state.sprites = [];
        layer._activate();
        const event = (x: number, y: number) => ({ getLocalPosition: () => ({ x, y }) });
        layer._onDragLeftStart(event(410, 105));
        layer._onDragLeftMove(event(510, 205));
        expect(state.sprites[1]!.position).toMatchObject({ x: 500, y: 200 });
        expect(state.layout?.positions.find((position) => position.hostId === "id2")).toMatchObject({ x: 400, y: 100 });
        layer._onDragLeftDrop(event(610, 305));
        await vi.waitFor(() => expect(state.layout?.positions.find((position) => position.hostId === "id2")).toMatchObject({ x: 600, y: 300 }));
        await settle();
        expect(state.publish).toHaveBeenLastCalledWith(expect.objectContaining({ positions: expect.arrayContaining([expect.objectContaining({ hostId: "id2", x: 600, y: 300 })]) }), expect.anything(), expect.anything(), expect.anything());
        tool("actions");
        await choose(350, 207, "removeLink");
        await vi.waitFor(() => expect(state.runs[0]!.data.navigation?.knownLinks).toEqual([]));
        expect(state.hosts[0]!.data.linkedHostIds).toEqual([]);
        expect(state.hosts[1]!.data.linkedHostIds).toEqual([]);
        expect(ui.notifications.error).not.toHaveBeenCalled();
    });
});
