import { afterEach, describe, expect, it, vi } from "vitest";
import {
    CREDSTICK_LOOT_TOKEN_PATH,
    registerCreditStickLootRelay,
    requestCreditStickLoot,
    requestCreditStickLootTransfer,
} from "./creditStickLootRelay";

afterEach(() => {
    delete (globalThis as Record<string, unknown>).game;
    vi.unstubAllGlobals();
});

describe("credit stick loot relay", () => {
    it("does not create a duplicate when the source has already been transferred", async () => {
        const stick = {
            id: "stick",
            type: "transaction",
            name: "Runner Stick",
            system: { amount: 500, isCreditStick: true },
            toObject: () => ({ name: "Runner Stick", type: "transaction", system: { amount: 500, isCreditStick: true } }),
            delete: vi.fn(),
        };
        const source = {
            id: "chest",
            items: { get: (id: string) => id === "stick" ? stick : undefined },
            deleteEmbeddedDocuments: vi.fn().mockResolvedValue([stick]),
        };
        const existing = {
            getFlag: (_scope: string, key: string) => key === "creditStickSource"
                ? { sourceActorId: "chest", itemId: "stick" }
                : undefined,
        };
        const recipient = {
            id: "recipient",
            items: [existing],
            createEmbeddedDocuments: vi.fn(),
        };
        (globalThis as Record<string, unknown>).game = {
            user: { isGM: true, id: "gm", active: true },
            users: [{ id: "gm", isGM: true, active: true }],
            actors: { get: (id: string) => id === "chest" ? source : id === "recipient" ? recipient : undefined },
        };

        await requestCreditStickLootTransfer("chest", "stick", "recipient");

        expect(recipient.createEmbeddedDocuments).not.toHaveBeenCalled();
        expect(source.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["stick"]);
    });

    it("moves a Rats-Race credit stick into a loot chest and removes the source", async () => {
        const deleteStick = vi.fn().mockResolvedValue(undefined);
        const stick = {
            id: "stick",
            type: "transaction",
            name: "Runner Stick",
            system: { amount: 500, isCreditStick: true },
            toObject: () => ({
                name: "Runner Stick",
                type: "transaction",
                system: { amount: 500, isCreditStick: true },
            }),
            delete: deleteStick,
        };
        const runner = {
            id: "mudlark",
            items: { get: (id: string) => id === "stick" ? stick : undefined },
            deleteEmbeddedDocuments: vi.fn().mockResolvedValue([]),
        };
        const chest = {
            id: "chest",
            createEmbeddedDocuments: vi.fn().mockResolvedValue([{}]),
        };
        (globalThis as Record<string, unknown>).game = {
            user: { isGM: true },
            actors: {
                get: (id: string) => id === "mudlark" ? runner : id === "chest" ? chest : undefined,
            },
        };

        await requestCreditStickLootTransfer("mudlark", "stick", "chest");

        expect(chest.createEmbeddedDocuments).toHaveBeenCalledOnce();
        expect(runner.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["stick"]);
        expect(deleteStick).toHaveBeenCalledOnce();
    });

    it("transfers a credit stick item to another actor instead of creating an income", async () => {
        const stick = {
            id: "stick",
            type: "transaction",
            name: "Runner Stick",
            system: { amount: 500, isCreditStick: true },
            toObject: () => ({
                name: "Runner Stick",
                type: "transaction",
                system: { amount: 500, isCreditStick: true },
            }),
        };
        const source = {
            id: "chest",
            items: { get: (id: string) => id === "stick" ? stick : undefined },
            deleteEmbeddedDocuments: vi.fn().mockResolvedValue([stick]),
        };
        const recipient = {
            id: "recipient",
            createEmbeddedDocuments: vi.fn().mockResolvedValue([{}]),
        };
        (globalThis as Record<string, unknown>).game = {
            user: { isGM: true },
            actors: {
                get: (id: string) => id === "chest" ? source : id === "recipient" ? recipient : undefined,
            },
        };

        await requestCreditStickLootTransfer("chest", "stick", "recipient");

        expect(recipient.createEmbeddedDocuments).toHaveBeenCalledWith("Item", [
            expect.objectContaining({
                name: "Runner Stick",
                system: expect.objectContaining({ amount: 500, isCreditStick: true }),
            }),
        ]);
        expect(source.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["stick"]);
    });

    it("creates a loot chest token and removes the source stick on the GM", async () => {
        const chest = {
            id: "chest",
            createEmbeddedDocuments: vi.fn().mockResolvedValue([{}]),
        };
        const sourceItem = { id: "stick", name: "Runner Stick" };
        const source = {
            id: "mudlark",
            items: { get: (id: string) => id === "stick" ? sourceItem : undefined },
            deleteEmbeddedDocuments: vi.fn().mockResolvedValue([sourceItem]),
        };
        const scene = {
            id: "scene1",
            createEmbeddedDocuments: vi.fn().mockResolvedValue([{}]),
        };
        vi.stubGlobal("Actor", {
            create: vi.fn().mockResolvedValue(chest),
        });
        vi.stubGlobal("ui", { notifications: { info: vi.fn(), error: vi.fn() } });
        (globalThis as Record<string, unknown>).game = {
            user: { id: "gm", isGM: true },
            users: [{ id: "p1", active: true, isGM: false }],
            actors: { get: (id: string) => id === "mudlark" ? source : undefined },
            scenes: { get: (id: string) => id === "scene1" ? scene : undefined },
            i18n: { localize: (key: string) => key },
        };
        const item = {
            id: "stick",
            name: "Runner Stick",
            toObject: () => ({
                _id: "stick",
                name: "Runner Stick",
                type: "transaction",
                system: { amount: 500, type: "asset", isCreditStick: true },
            }),
        } as unknown as Item;

        await requestCreditStickLoot("mudlark", "stick", item, "scene1", 120, 240);

        expect((Actor as unknown as { create: ReturnType<typeof vi.fn> }).create).toHaveBeenCalledWith(
            expect.objectContaining({
                name: "Runner Stick — Loot",
                img: CREDSTICK_LOOT_TOKEN_PATH,
                prototypeToken: expect.objectContaining({
                    texture: { src: CREDSTICK_LOOT_TOKEN_PATH },
                }),
            }),
            { __sr3eAllowCreation: true },
        );
        expect(chest.createEmbeddedDocuments).toHaveBeenCalledWith("Item", [
            expect.objectContaining({
                name: "Runner Stick",
                type: "transaction",
                system: expect.objectContaining({ amount: 500, isCreditStick: true }),
            }),
        ]);
        expect(scene.createEmbeddedDocuments).toHaveBeenCalledWith("Token", [
            expect.objectContaining({
                actorId: "chest",
                x: 120,
                y: 240,
                texture: { src: CREDSTICK_LOOT_TOKEN_PATH },
            }),
        ]);
        expect(source.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["stick"]);
    });

    it("relays credit stick loot creation as a socket payload for a player", async () => {
        const emit = vi.fn();
        (globalThis as Record<string, unknown>).game = {
            user: { id: "p1", isGM: false },
            socket: { emit },
        };
        const item = {
            id: "stick",
            toObject: () => ({ name: "Runner Stick", type: "transaction", system: { amount: 500 } }),
        } as unknown as Item;

        await requestCreditStickLoot("mudlark", "stick", item, "scene1", 10, 20);

        expect(emit).toHaveBeenCalledWith("system.sr3e", expect.objectContaining({
            type: "creditStickLootCreate",
            sourceActorId: "mudlark",
            sceneId: "scene1",
            x: 10,
            y: 20,
        }));
    });
});

describe("registerCreditStickLootRelay", () => {
    it("ignores credit stick loot payloads on a non-GM client", () => {
        const emit = vi.fn();
        let handler!: (payload: unknown) => void;
        (globalThis as Record<string, unknown>).game = {
            user: { isGM: false },
            socket: { on: (_event: string, callback: (payload: unknown) => void) => { handler = callback; }, emit },
        };

        registerCreditStickLootRelay();
        expect(handler).toBeUndefined;
    });
});
