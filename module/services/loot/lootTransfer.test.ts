import { describe, expect, it, vi } from "vitest";
import { lootItems, transferLootItem, type LootActor, type LootItem } from "./lootTransfer";

function actor(uuid: string, initial: LootItem[] = []): LootActor {
    const items = new Map(initial.map((item) => [item.id!, item]));
    return {
        uuid,
        items: Object.assign(items.values(), { get: (id: string) => items.get(id) }),
        deleteEmbeddedDocuments: vi.fn(async (_type, ids: string[]) => ids.flatMap((id: string) => {
            const item = items.get(id);
            if (!item) return [];
            items.delete(id);
            return [item];
        })),
        createEmbeddedDocuments: vi.fn(async () => [{}]),
    };
}

function weapon(): LootItem {
    return {
        id: "weapon", name: "Pistol", type: "weapon",
        toObject: () => ({
            _id: "weapon", name: "Pistol", type: "weapon",
            system: { ammoId: "magazine", linkedSkillId: "skill" },
            flags: { sr3e: { isEquipped: true, isFavorite: true, custom: true } },
        }),
    };
}

describe("loot transfer", () => {
    it("allows credit-stick transactions to be transferred through loot", async () => {
        const stick: LootItem = {
            id: "stick",
            name: "Runner Stick",
            type: "transaction",
            system: { isCreditStick: true },
            toObject: () => ({
                name: "Runner Stick",
                type: "transaction",
                system: { amount: 500, isCreditStick: true, type: "asset" },
            }),
        };
        const source = actor("source", [stick]);
        const destination = actor("destination");

        expect(lootItems(source)).toEqual([{ id: "stick", name: "Runner Stick", type: "transaction" }]);
        await transferLootItem(source, destination, "stick");
        expect(destination.createEmbeddedDocuments).toHaveBeenCalledWith("Item", [stick.toObject()]);
    });

    it("moves only inventory items and clears actor-specific equipment links", async () => {
        const source = actor("source", [weapon(), { ...weapon(), id: "skill", type: "skill" }]);
        const destination = actor("destination");
        expect(lootItems(source)).toEqual([{ id: "weapon", name: "Pistol", type: "weapon" }]);
        await transferLootItem(source, destination, "weapon");
        expect(destination.createEmbeddedDocuments).toHaveBeenCalledWith("Item", [{
            name: "Pistol", type: "weapon", system: { ammoId: "", linkedSkillId: "" },
            flags: { sr3e: { custom: true } },
        }]);
        await expect(transferLootItem(source, destination, "weapon")).rejects.toThrow("lootItemUnavailable");
    });

    it("restores the original with its id when the destination rejects creation", async () => {
        const source = actor("source", [weapon()]);
        const destination = actor("destination");
        vi.mocked(destination.createEmbeddedDocuments).mockRejectedValueOnce(new Error("failure"));
        await expect(transferLootItem(source, destination, "weapon")).rejects.toThrow("failure");
        expect(source.createEmbeddedDocuments).toHaveBeenCalledWith("Item", [weapon().toObject()], { keepId: true });
    });

    it("clears a focus's old character binding and spell reference", async () => {
        const focus: LootItem = {
            id: "focus", name: "Focus", type: "focus",
            toObject: () => ({ _id: "focus", system: { active: true, bonded: true, scope: { spellItemId: "spell", category: "combat" } } }),
        };
        const source = actor("source", [focus]);
        const destination = actor("destination");
        await transferLootItem(source, destination, "focus");
        expect(destination.createEmbeddedDocuments).toHaveBeenCalledWith("Item", [{
            system: { active: false, bonded: false, scope: { spellItemId: "", category: "combat" } },
        }]);
    });

    it("rejects non-inventory items and same-actor transfers without writing", async () => {
        const source = actor("source", [{ ...weapon(), type: "skill" }]);
        await expect(transferLootItem(source, actor("other"), "weapon")).rejects.toThrow("lootItemUnavailable");
        await expect(transferLootItem(source, source, "weapon")).rejects.toThrow("lootSameActor");
        expect(source.deleteEmbeddedDocuments).not.toHaveBeenCalled();
    });
});
