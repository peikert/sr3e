// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerPurchaseTokenDropHook } from "./purchaseTokenDropHook";
import { registerMedicalTokenDropHook } from "../medical/applyMedical";
import { initiatePurchase } from "./purchaseOfferFlow";
import { transferCreditStickToActor } from "./paymentRelay";
import { requestCreditStickLoot, requestCreditStickLootTransfer } from "./creditStickLootRelay";

vi.mock("./purchaseOfferFlow", () => ({ initiatePurchase: vi.fn() }));
vi.mock("./paymentRelay", () => ({ transferCreditStickToActor: vi.fn() }));
vi.mock("./creditStickLootRelay", () => ({
    requestCreditStickLoot: vi.fn(),
    requestCreditStickLootTransfer: vi.fn(),
}));

afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

describe("loot chest token drops", () => {
    it("transfers a Rats-Race credit stick drop to a scene actor", async () => {
        let handler!: (canvas: unknown, data: Record<string, unknown>) => Promise<unknown>;
        vi.stubGlobal("Hooks", { on: (_name: string, callback: typeof handler) => { handler = callback; } });
        vi.stubGlobal("game", { user: { isGM: false } });
        vi.stubGlobal("Actor", class {});
        vi.stubGlobal("canvas", {
            scene: { id: "scene1" },
            tokens: { placeables: [{
                actor: { id: "recipient", name: "Data Deaom" },
                bounds: { contains: () => true },
            }] },
        });

        registerPurchaseTokenDropHook();
        await handler(null, {
            type: "Item",
            sr3eCreditStick: true,
            sourceActorId: "mudlark",
            itemId: "stick",
            x: 100,
            y: 200,
        });

        expect(requestCreditStickLootTransfer).toHaveBeenCalledWith("mudlark", "stick", "recipient");
    });

    it("transfers a loot-chest credit stick to a dropped-on actor token", async () => {
        let handler!: (canvas: unknown, data: Record<string, unknown>) => Promise<unknown>;
        vi.stubGlobal("Hooks", { on: (_name: string, callback: typeof handler) => { handler = callback; } });
        vi.stubGlobal("game", { user: { isGM: false } });
        vi.stubGlobal("Actor", class {});
        const recipient = { id: "recipient", name: "Data Deaom" };
        vi.stubGlobal("canvas", { tokens: { placeables: [{ actor: recipient, bounds: { contains: () => true } }] } });

        registerPurchaseTokenDropHook();
        await handler(null, {
            type: "Item",
            sr3eLootCreditStick: true,
            chestActorId: "chest",
            itemId: "stick",
            x: 100,
            y: 200,
        });

        expect(requestCreditStickLootTransfer).toHaveBeenCalledWith("chest", "stick", "recipient");
    });

    it("creates a scene loot request when a credit stick is dropped on empty canvas", async () => {
        let handler!: (canvas: unknown, data: Record<string, unknown>) => Promise<unknown>;
        vi.stubGlobal("Hooks", { on: (_name: string, callback: typeof handler) => { handler = callback; } });
        vi.stubGlobal("game", { user: { isGM: false } });
        class PayerActor { id = "payer"; name = "Mudlark"; }
        vi.stubGlobal("Actor", PayerActor);
        const payer = new PayerActor();
        const item = {
            id: "stick",
            type: "transaction",
            parent: payer,
            system: { isCreditStick: true, amount: 500 },
            toObject: () => ({ name: "Mudlark Stick", type: "transaction", system: { isCreditStick: true, amount: 500 } }),
        };
        vi.stubGlobal("Item", { fromDropData: vi.fn(async () => item) });
        vi.stubGlobal("canvas", {
            scene: { id: "scene1" },
            tokens: { placeables: [] },
        });

        registerPurchaseTokenDropHook();
        await handler(null, { type: "Item", x: 120, y: 240 });

        expect(requestCreditStickLoot).toHaveBeenCalledWith("payer", "stick", item, "scene1", 120, 240);
        expect(initiatePurchase).not.toHaveBeenCalled();
    });

    it("transfers a credit stick to a dropped-on token as a full-balance payment", async () => {
        let handler!: (canvas: unknown, data: Record<string, unknown>) => Promise<unknown>;
        vi.stubGlobal("Hooks", { on: (_name: string, callback: typeof handler) => { handler = callback; } });
        vi.stubGlobal("game", { user: { isGM: false } });
        class PayerActor { id = "payer"; name = "Mudlark"; }
        vi.stubGlobal("Actor", PayerActor);
        const payer = new PayerActor();
        const item = {
            type: "transaction",
            parent: payer,
            system: { isCreditStick: true, amount: 500 },
        };
        vi.stubGlobal("Item", { fromDropData: vi.fn(async () => item) });
        const recipient = { id: "recipient", name: "Data Deaom", getFlag: () => undefined };
        vi.stubGlobal("canvas", { tokens: { placeables: [{ actor: recipient, bounds: { contains: () => true } }] } });

        registerPurchaseTokenDropHook();
        await handler(null, { type: "Item", x: 1, y: 1 });

        expect(transferCreditStickToActor).toHaveBeenCalledWith(item, "recipient", "Mudlark", 500);
        expect(initiatePurchase).not.toHaveBeenCalled();
    });

    it.each(["weapon", "medical"])("adds a %s without purchasing or applying it", async (type) => {
        const handlers: ((canvas: unknown, data: Record<string, unknown>) => Promise<unknown>)[] = [];
        vi.stubGlobal("Hooks", { on: (_name: string, callback: typeof handlers[number]) => handlers.push(callback) });
        vi.stubGlobal("game", { user: { isGM: true } });
        class FakeActor {
            id = "source";
            items = new Map();
        }
        vi.stubGlobal("Actor", FakeActor);
        const seller = new FakeActor();
        const deleteItem = vi.fn();
        const item = {
            id: "item", type, parent: seller, delete: deleteItem,
            toObject: () => ({ _id: "item", folder: "folder", ownership: {}, name: "Item", type }),
        };
        seller.items.set(item.id, item);
        vi.stubGlobal("Item", { fromDropData: vi.fn(async () => item) });
        const createEmbeddedDocuments = vi.fn(async () => [{}]);
        const chest = { id: "chest", getFlag: () => ({ userIds: [] }), createEmbeddedDocuments };
        vi.stubGlobal("canvas", { tokens: { placeables: [{ actor: chest, bounds: { contains: () => true } }] } });

        registerMedicalTokenDropHook();
        registerPurchaseTokenDropHook();
        for (const handler of handlers) await handler(null, { type: "Item", x: 1, y: 1 });

        expect(createEmbeddedDocuments).toHaveBeenCalledWith("Item", [{ name: "Item", type }]);
        expect(initiatePurchase).not.toHaveBeenCalled();
        expect(deleteItem).not.toHaveBeenCalled();
    });

    it("keeps the normal purchase flow for non-chest tokens", async () => {
        let handler!: (canvas: unknown, data: Record<string, unknown>) => Promise<unknown>;
        vi.stubGlobal("Hooks", { on: (_name: string, callback: typeof handler) => { handler = callback; } });
        vi.stubGlobal("game", { user: { isGM: true } });
        vi.stubGlobal("Actor", class {});
        const item = { type: "weapon", parent: null, system: { commodity: { cost: 50, streetIndex: 1 } } };
        vi.stubGlobal("Item", { fromDropData: vi.fn(async () => item) });
        const buyer = { getFlag: () => undefined };
        vi.stubGlobal("canvas", { tokens: { placeables: [{ actor: buyer, bounds: { contains: () => true } }] } });
        registerPurchaseTokenDropHook();
        await handler(null, { type: "Item", x: 1, y: 1 });
        expect(initiatePurchase).toHaveBeenCalledWith(undefined, buyer, item, 50);
    });

    it("does not grant a non-GM the free chest drop path", async () => {
        let handler!: (canvas: unknown, data: Record<string, unknown>) => Promise<unknown>;
        vi.stubGlobal("Hooks", { on: (_name: string, callback: typeof handler) => { handler = callback; } });
        vi.stubGlobal("game", { user: { isGM: false } });
        vi.stubGlobal("Actor", class {});
        const item = { type: "weapon", parent: null, system: { commodity: { cost: 50, streetIndex: 1 } } };
        vi.stubGlobal("Item", { fromDropData: vi.fn(async () => item) });
        const buyer = { getFlag: () => ({ userIds: [] }), createEmbeddedDocuments: vi.fn() };
        vi.stubGlobal("canvas", { tokens: { placeables: [{ actor: buyer, bounds: { contains: () => true } }] } });
        registerPurchaseTokenDropHook();
        await handler(null, { type: "Item", x: 1, y: 1 });
        expect(buyer.createEmbeddedDocuments).not.toHaveBeenCalled();
        expect(initiatePurchase).toHaveBeenCalledWith(undefined, buyer, item, 50);
    });
});
