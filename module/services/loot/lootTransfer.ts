export const LOOT_ITEM_TYPES = new Set([
    "ammunition", "weapon", "wearable", "gadget", "vehiclecontrolrig", "medical", "focus",
]);

export type LootItem = {
    id: string | null;
    name: string;
    type: string;
    system?: { isCreditStick?: boolean };
    toObject(): Record<string, unknown>;
};

export type LootActor = {
    uuid: string;
    items: Iterable<LootItem> & { get(id: string): LootItem | undefined };
    createEmbeddedDocuments(type: "Item", data: Record<string, unknown>[], options?: Record<string, unknown>): Promise<unknown[]>;
    deleteEmbeddedDocuments(type: "Item", ids: string[]): Promise<unknown[]>;
};

export type LootItemSummary = { id: string; name: string; type: string };

export function lootItems(actor: LootActor): LootItemSummary[] {
    return Array.from(actor.items)
        .filter((item) => item.id && (
            LOOT_ITEM_TYPES.has(item.type)
            || (item.type === "transaction" && Boolean(item.system?.isCreditStick))
        ))
        .map((item) => ({ id: item.id!, name: item.name, type: item.type }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

function transferredItem(item: LootItem): Record<string, unknown> {
    const data = item.toObject();
    delete data._id;
    delete data.folder;
    delete data.ownership;
    const flags = data.flags as Record<string, unknown> | undefined;
    const sr3e = flags?.sr3e as Record<string, unknown> | undefined;
    if (sr3e) {
        delete sr3e.isEquipped;
        delete sr3e.isFavorite;
        delete sr3e.isHardpoint;
        delete sr3e.isFirmpoint;
    }
    const system = data.system as Record<string, unknown> | undefined;
    if (system && item.type === "weapon") {
        system.ammoId = "";
        system.linkedSkillId = "";
    }
    if (system && item.type === "focus") {
        system.active = false;
        system.bonded = false;
        const scope = system.scope as Record<string, unknown> | undefined;
        if (scope) scope.spellItemId = "";
    }
    return data;
}

/**
 * Removes the original before creating the copy; on a failed creation the
 * original is restored with its original id and data.
 */
export async function transferLootItem(source: LootActor, destination: LootActor, itemId: string): Promise<void> {
    if (source.uuid === destination.uuid) throw new Error("lootSameActor");
    const item = source.items.get(itemId);
    if (!item || !item.id || (!LOOT_ITEM_TYPES.has(item.type)
        && !(item.type === "transaction" && Boolean(item.system?.isCreditStick)))) {
        throw new Error("lootItemUnavailable");
    }

    const original = item.toObject();
    const data = transferredItem(item);
    const deleted = await source.deleteEmbeddedDocuments("Item", [item.id]);
    if (deleted.length !== 1) throw new Error("lootItemUnavailable");
    try {
        const created = await destination.createEmbeddedDocuments("Item", [data]);
        if (created.length !== 1) throw new Error("lootCreateFailed");
    } catch (error) {
        try {
            const restored = await source.createEmbeddedDocuments("Item", [original], { keepId: true });
            if (restored.length !== 1) throw new Error("lootRestoreFailed");
        } catch (restoreError) {
            throw new AggregateError([error, restoreError], `lootRestoreFailed: ${item.name}`);
        }
        throw error;
    }
}
