import { afterEach, describe, expect, it, vi } from "vitest";
import { executeLootRequest, registerLootService, requestLoot, type LootRequest } from "./lootService";

type TestItem = { id: string; name: string; type: string; toObject(): Record<string, unknown> };
function makeItem(id: string): TestItem {
    return { id, name: id, type: "gadget", toObject: () => ({ _id: id, name: id, type: "gadget" }) };
}

function makeActor(id: string, initial: TestItem[] = []) {
    const stored = new Map(initial.map((item) => [item.id, item]));
    const items = {
        get: (itemId: string) => stored.get(itemId),
        has: (itemId: string) => stored.has(itemId),
        [Symbol.iterator]: () => stored.values(),
    };
    const flags: Record<string, unknown> = {};
    return {
        id, uuid: `Actor.${id}`, name: id, items,
        getFlag: (_scope: string, key: string) => flags[key],
        flags,
        testUserPermission: vi.fn(() => false),
        deleteEmbeddedDocuments: vi.fn(async (_type: string, ids: string[]) => ids.flatMap((itemId) => {
            const item = stored.get(itemId);
            if (!item) return [];
            stored.delete(itemId);
            return [item];
        })),
        createEmbeddedDocuments: vi.fn(async (_type: string, data: Record<string, unknown>[]) => {
            const item = makeItem(String(data[0]!._id ?? `new-${stored.size}`));
            stored.set(item.id, item);
            return [item];
        }),
    };
}

function setup() {
    const source = makeActor("source", [makeItem("item")]);
    const character = makeActor("character");
    character.testUserPermission.mockReturnValue(true);
    const gm = { id: "gm", isGM: true, active: true, character: null };
    const player = { id: "player", isGM: false, active: true, character };
    const other = { id: "other", isGM: false, active: true, character: makeActor("other") };
    other.character.testUserPermission.mockReturnValue(true);
    const open: Record<string, boolean> = { token: true };
    const scene = {
        tokens: new Map([["token", { id: "token", actor: source, actorLink: true }]]),
        getFlag: () => open,
        testUserPermission: vi.fn(() => false),
    };
    const listeners = new Map<string, (payload: unknown, senderId: string) => void>();
    const emit = vi.fn((_event: string, _payload: unknown, _options?: { recipients: string[] }) => {});
    vi.stubGlobal("game", {
        user: gm, users: [gm, player, other], actors: new Map([["source", source]]),
        scenes: new Map([["scene", scene]]), i18n: { localize: (key: string) => key },
        socket: { on: (event: string, callback: (payload: unknown, senderId: string) => void) => listeners.set(event, callback), emit },
    });
    vi.stubGlobal("foundry", { utils: { randomID: () => "unique-request" } });
    vi.stubGlobal("ui", { notifications: { error: vi.fn() } });
    return { source, character, gm, player, other, open, scene, listeners, emit };
}

const request = (action: LootRequest["action"], itemId?: string): LootRequest => ({
    id: "request", target: { kind: "token", sceneId: "scene", tokenId: "token" }, action, itemId,
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe("loot authorization", () => {
    it("rechecks the token-specific release and transfers only to the assigned character", async () => {
        const { player, source, character, open } = setup();
        const before = await executeLootRequest(request("inspect"), player as never);
        expect(before.items).toEqual([{ id: "item", name: "item", type: "gadget" }]);
        const after = await executeLootRequest(request("take", "item"), player as never);
        expect(after.items).toEqual([]);
        expect(after.inventory).toHaveLength(1);
        expect(source.items.has("item")).toBe(false);
        expect(character.createEmbeddedDocuments).toHaveBeenCalledOnce();
        open.token = false;
        await expect(executeLootRequest(request("inspect"), player as never)).rejects.toThrow("lootAccessDenied");
    });

    it("enforces chest recipients and rejects player-owned chest configuration", async () => {
        const { player, other, source } = setup();
        source.flags.lootChest = { userIds: ["player"] };
        const chestRequest: LootRequest = { id: "r", action: "inspect", target: { kind: "chest", actorId: "source" } };
        await expect(executeLootRequest(chestRequest, player as never)).resolves.toMatchObject({ name: "source" });
        await expect(executeLootRequest(chestRequest, other as never)).rejects.toThrow("lootAccessDenied");
        source.flags.lootChest = { userIds: [] };
        await expect(executeLootRequest(chestRequest, player as never)).rejects.toThrow("lootAccessDenied");
        source.flags.lootChest = { userIds: ["player"] };
        source.testUserPermission.mockReturnValue(true);
        await expect(executeLootRequest(chestRequest, player as never)).rejects.toThrow("lootAccessDenied");
    });

    it("requires a chest token to share the original chest actor", async () => {
        const { player, source, scene } = setup();
        source.flags.lootChest = { userIds: ["player"] };
        const token = scene.tokens.get("token")!;
        await expect(executeLootRequest(request("inspect"), player as never)).resolves.toMatchObject({ name: "source" });
        token.actorLink = false;
        await expect(executeLootRequest(request("inspect"), player as never)).rejects.toThrow("lootChestUnlinked");
    });

    it("requires ownership of the assigned player character", async () => {
        const { player, character } = setup();
        character.testUserPermission.mockReturnValue(false);
        await expect(executeLootRequest(request("inspect"), player as never)).rejects.toThrow("lootNoCharacter");
    });

    it("deposits an item from the assigned character into the released token", async () => {
        const { player, source, character } = setup();
        await character.createEmbeddedDocuments("Item", [{ _id: "gift" }]);
        const result = await executeLootRequest(request("deposit", "gift"), player as never);
        expect(character.items.has("gift")).toBe(false);
        expect(source.items.has("new-1")).toBe(true);
        expect(result.items.map((item) => item.name)).toEqual(["item", "new-1"]);
    });

    it("does not trust release flags on scenes writable by a player", async () => {
        const { player, scene } = setup();
        scene.testUserPermission.mockReturnValue(true);
        await expect(executeLootRequest(request("inspect"), player as never)).rejects.toThrow("lootUnsafeScene");
    });
});

describe("GM loot coordinator", () => {
    it("serializes simultaneous requests and uses the Foundry event user rather than request data", async () => {
        const { source, character, other, listeners, emit } = setup();
        let release!: () => void;
        const wait = new Promise<void>((resolve) => { release = resolve; });
        character.createEmbeddedDocuments.mockImplementationOnce(async () => {
            await wait;
            return [makeItem("new")];
        });
        vi.spyOn(console, "error").mockImplementation(() => {});
        registerLootService();
        const handler = listeners.get("system.sr3e")!;
        handler({ type: "lootRequest", request: { ...request("take", "item"), id: "one", userId: "other" } }, "player");
        handler({ type: "lootRequest", request: { ...request("take", "item"), id: "two" } }, "other");
        await vi.waitFor(() => expect(source.deleteEmbeddedDocuments).toHaveBeenCalledTimes(1));
        expect(other.character.createEmbeddedDocuments).not.toHaveBeenCalled();
        release();
        await vi.waitFor(() => expect(emit.mock.calls.filter((call) => (call[1] as { type: string }).type === "lootResponse")).toHaveLength(2));
        expect(character.createEmbeddedDocuments).toHaveBeenCalledOnce();
        expect(other.character.createEmbeddedDocuments).not.toHaveBeenCalled();
        const replies = emit.mock.calls
            .filter((call) => (call[1] as { type: string }).type === "lootResponse")
            .map((call) => ({ response: (call[1] as { response: { error?: string } }).response, recipients: call[2]?.recipients }));
        expect(replies[0]).toMatchObject({ recipients: ["player"], response: {} });
        expect(replies[0]!.response.error).toBeUndefined();
        expect(replies[1]).toMatchObject({ recipients: ["other"], response: { error: "lootItemUnavailable" } });
    });

    it("rechecks release after a request has waited in the queue", async () => {
        const { character, other, open, listeners, emit } = setup();
        let release!: () => void;
        const wait = new Promise<void>((resolve) => { release = resolve; });
        character.createEmbeddedDocuments.mockImplementationOnce(async () => {
            await wait;
            return [makeItem("new")];
        });
        vi.spyOn(console, "error").mockImplementation(() => {});
        registerLootService();
        const handler = listeners.get("system.sr3e")!;
        handler({ type: "lootRequest", request: { ...request("take", "item"), id: "one" } }, "player");
        handler({ type: "lootRequest", request: { ...request("inspect"), id: "two" } }, "other");
        await vi.waitFor(() => expect(character.createEmbeddedDocuments).toHaveBeenCalledOnce());
        open.token = false;
        release();
        await vi.waitFor(() => expect(emit.mock.calls.filter((call) => (call[1] as { type: string }).type === "lootResponse")).toHaveLength(2));
        expect(other.character.createEmbeddedDocuments).not.toHaveBeenCalled();
        const responses = emit.mock.calls
            .filter((call) => (call[1] as { type: string }).type === "lootResponse")
            .map((call) => (call[1] as { response: { id: string; error?: string; snapshot?: unknown } }).response);
        expect(responses[1]).toMatchObject({ id: "two", error: "lootAccessDenied" });
        expect(responses[1]!.snapshot).toBeUndefined();
    });

    it("routes requests only to the active GM and accepts responses only from a GM", async () => {
        const { player, listeners, emit } = setup();
        (game as unknown as { user: unknown }).user = player;
        registerLootService();
        const result = requestLoot({ kind: "chest", actorId: "source" }, "inspect");
        expect(emit).toHaveBeenCalledWith("system.sr3e", expect.objectContaining({ type: "lootRequest" }), { recipients: ["gm"] });
        const handler = listeners.get("system.sr3e")!;
        const response = { id: "unique-request", target: { kind: "chest", actorId: "source" }, error: "lootAccessDenied" };
        handler({ type: "lootResponse", response }, "other");
        handler({ type: "lootResponse", response }, "gm");
        await expect(result).resolves.toEqual(response);
    });
});
