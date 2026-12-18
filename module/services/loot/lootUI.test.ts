// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({
    requestLoot: vi.fn(),
    onLootChanged: vi.fn(),
}));
vi.mock("./lootService", () => ({
    ...service, CHEST_FLAG: "lootChest", TOKENS_FLAG: "lootTokens", INVITE_FLAG: "lootInvite",
}));

type Callback = (...args: never[]) => void;
let hooks: Map<string, Callback>;

beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    document.body.innerHTML = "";
    hooks = new Map();
    vi.stubGlobal("Hooks", { on: (name: string, handler: Callback) => hooks.set(name, handler) });
    vi.stubGlobal("foundry", {
        applications: { api: {
            ApplicationV2: class {
                static DEFAULT_OPTIONS = {};
                async render() { return this; }
                async close() { return this; }
            },
            DialogV2: { wait: vi.fn() },
        } },
    });
    vi.stubGlobal("game", {
        user: { id: "gm", isGM: true }, users: [], actors: new Map(), messages: new Map(),
        i18n: { localize: (key: string) => key },
    });
    vi.stubGlobal("ui", { notifications: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } });
    service.requestLoot.mockResolvedValue({ snapshot: { name: "Loot", items: [], inventory: [] } });
});

afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
});

describe("loot interface", () => {
    it("toggles only the selected token's release in the GM HUD", async () => {
        const { registerLootUI } = await import("./lootUI");
        registerLootUI();
        const flags: Record<string, boolean> = { other: true };
        const scene = {
            id: "scene",
            getFlag: () => flags,
            setFlag: vi.fn(async (_scope: string, _key: string, value: Record<string, boolean>) => Object.assign(flags, value)),
        };
        const token = { document: { id: "token", parent: scene, getFlag: () => false } };
        const root = document.createElement("div");
        root.innerHTML = '<div class="col right"></div>';
        const hud = hooks.get("renderTokenHUD") as unknown as (app: unknown, html: HTMLElement) => void;
        hud({ object: token }, root);
        root.querySelector<HTMLButtonElement>("button")!.click();
        await vi.waitFor(() => expect(flags).toEqual({ other: true, token: true }));
        root.querySelector<HTMLButtonElement>("button")!.click();
        await vi.waitFor(() => expect(flags).toEqual({ other: true, token: false }));
    });

    it("opens a released visible token for players without opening locked tokens", async () => {
        const { registerLootUI } = await import("./lootUI");
        registerLootUI();
        (game as unknown as { user: object }).user = { id: "player", isGM: false };
        const flags: Record<string, boolean> = {};
        let click!: (event: { button: number }) => void;
        const token = {
            isVisible: true, actor: { isOwner: false },
            document: { id: "token", parent: { id: "scene", getFlag: () => flags }, getFlag: () => false },
            mouseInteractionManager: { target: { on: (_name: string, handler: typeof click) => { click = handler; } } },
        };
        const draw = hooks.get("drawToken") as unknown as (token: object) => void;
        draw(token);
        await Promise.resolve();
        click({ button: 0 });
        expect(service.requestLoot).not.toHaveBeenCalled();
        flags.token = true;
        // A redraw replaces Foundry's interaction manager and its listeners.
        let redrawn!: typeof click;
        token.mouseInteractionManager = { target: { on: (_name: string, handler: typeof click) => { redrawn = handler; } } };
        draw(token);
        await Promise.resolve();
        click = redrawn;
        click({ button: 0 });
        await vi.waitFor(() => expect(service.requestLoot).toHaveBeenCalledWith(
            { kind: "token", sceneId: "scene", tokenId: "token" }, "inspect", undefined,
        ));
    });

    it("revokes a token release when the token is deleted", async () => {
        const { registerLootUI } = await import("./lootUI");
        registerLootUI();
        const flags = { token: true, other: true };
        const scene = {
            getFlag: () => flags,
            setFlag: vi.fn(async (_scope: string, _key: string, value: object) => Object.assign(flags, value)),
        };
        const deleted = hooks.get("deleteToken") as unknown as (token: object) => void;
        deleted({ id: "token", parent: scene });
        await vi.waitFor(() => expect(flags).toEqual({ token: false, other: true }));
    });

    it("creates a GM-owned chest and sends its invitation to the selected players", async () => {
        const createActor = vi.fn(async () => ({ id: "chest", name: "Box", sheet: { render: vi.fn() } }));
        const createMessage = vi.fn(async () => ({}));
        vi.stubGlobal("Actor", { create: createActor });
        vi.stubGlobal("ChatMessage", { create: createMessage });
        const dialog = foundry.applications.api.DialogV2 as unknown as { wait: ReturnType<typeof vi.fn> };
        dialog.wait.mockResolvedValue({ name: "Box", userIds: ["p1", "p2"] });
        const { registerLootUI } = await import("./lootUI");
        registerLootUI();
        const root = document.createElement("div");
        root.innerHTML = '<div class="directory-header"></div>';
        const render = hooks.get("renderActorDirectory") as unknown as (app: unknown, html: HTMLElement) => void;
        render({}, root);
        root.querySelector<HTMLButtonElement>('[data-sr3e-loot-create="createChest"]')!.click();
        await vi.waitFor(() => expect(createMessage).toHaveBeenCalledOnce());
        expect(createActor).toHaveBeenCalledWith(expect.objectContaining({
            ownership: { default: 0, gm: 3 },
            flags: { sr3e: { lootChest: { userIds: ["p1", "p2"] } } },
            prototypeToken: { actorLink: true, flags: { sr3e: { lootChest: true } } },
        }), { __sr3eAllowCreation: true });
        expect(createMessage).toHaveBeenCalledWith(expect.objectContaining({
            whisper: ["p1", "p2"], flags: { sr3e: { lootInvite: { actorId: "chest" } } },
        }));
    });
});
