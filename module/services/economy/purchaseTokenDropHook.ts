import { commodityPrice, hasCommodityComponent, hasCommodityProfile } from "./purchase";
import { initiatePurchase } from "./purchaseOfferFlow";
import { CHEST_FLAG } from "../loot/lootService";
import { transferCreditStickToActor } from "./paymentRelay";
import { requestCreditStickLoot, requestCreditStickLootTransfer } from "./creditStickLootRelay";

// Players generally cannot open another player's character sheet (no Observer/
// Owner permission by default), so the sheet-drop path in CharacterSheet.ts
// only ever fires for GM-mediated trades or shared-visibility tables. Dropping
// an item onto a token only requires SEEING the token on the shared canvas —
// the same permission-free gesture already used by registerMedicalTokenDropHook
// (applyMedical.ts) — so this is the actual path most player-to-player
// purchases/gifts go through.
export function registerPurchaseTokenDropHook(): void {
    Hooks.on("dropCanvasData", async (_canvas: unknown, data: Record<string, unknown>) => {
        if (data.sr3eCreditStick === true
            && typeof data.sourceActorId === "string"
            && typeof data.itemId === "string"
        ) {
            const pos = data as { x?: number; y?: number };
            const token = (canvas as any)?.tokens?.placeables?.find((t: any) => {
                const b = t.bounds ?? t.hitArea;
                return b && pos.x !== undefined && pos.y !== undefined && b.contains(pos.x, pos.y);
            });
            const recipient = token?.actor as Actor | undefined;
            if (recipient?.id) {
                await requestCreditStickLootTransfer(
                    data.sourceActorId,
                    data.itemId,
                    recipient.id,
                );
                return false;
            }
            const sceneId = (canvas as any)?.scene?.id;
            const item = game.actors?.get(data.sourceActorId)?.items?.get(data.itemId);
            if (item && sceneId && pos.x !== undefined && pos.y !== undefined) {
                await requestCreditStickLoot(
                    data.sourceActorId,
                    data.itemId,
                    item as Item,
                    sceneId,
                    pos.x,
                    pos.y,
                );
                return false;
            }
            return false;
        }
        if (data.sr3eLootCreditStick === true
            && typeof data.chestActorId === "string"
            && typeof data.itemId === "string"
        ) {
            const pos = data as { x?: number; y?: number };
            const token = (canvas as any)?.tokens?.placeables?.find((t: any) => {
                const b = t.bounds ?? t.hitArea;
                return b && pos.x !== undefined && pos.y !== undefined && b.contains(pos.x, pos.y);
            });
            const recipient = token?.actor as Actor | undefined;
            if (!recipient?.id) return false;
            await requestCreditStickLootTransfer(data.chestActorId, data.itemId, recipient.id);
            return false;
        }
        if (data.type !== "Item") return;

        const item = await (Item as any).fromDropData(data) as Item | null;
        if (!item) return;

        const pos = data as { x?: number; y?: number };
        const token = (canvas as any)?.tokens?.placeables?.find((t: any) => {
            const b = t.bounds ?? t.hitArea;
            return b && pos.x !== undefined && pos.y !== undefined && b.contains(pos.x, pos.y);
        });

        const buyer = token?.actor as Actor | undefined;
        if (!buyer
            && item.type === "transaction"
            && Boolean((item.system as any)?.isCreditStick)
            && Number((item.system as any)?.amount) > 0
            && pos.x !== undefined
            && pos.y !== undefined
        ) {
            const seller = item.parent instanceof Actor ? item.parent as Actor : undefined;
            const sceneId = (canvas as any)?.scene?.id;
            if (seller?.id && item.id && sceneId) {
                await requestCreditStickLoot(seller.id, item.id, item, sceneId, pos.x, pos.y);
                return false;
            }
        }
        if (!buyer) return;

        const seller = item.parent instanceof Actor ? item.parent as Actor : undefined;
        if (seller && seller.id === buyer.id) return;

        if ((game.user as { isGM?: boolean } | null)?.isGM && buyer.getFlag("sr3e", CHEST_FLAG)) {
            try {
                const source = item.toObject() as Record<string, unknown>;
                delete source._id;
                delete source.folder;
                delete source.ownership;
                const created = await buyer.createEmbeddedDocuments("Item", [source]);
                if (created.length !== 1) throw new Error("Could not add item to loot chest");
                if (item.type === "transaction" && Boolean((item.system as any)?.isCreditStick) && seller?.id) {
                    await seller.deleteEmbeddedDocuments("Item", [item.id!]);
                }
            } catch (error) {
                console.error("SR3E | Could not add item to loot chest", error);
                ui.notifications.error(game.i18n.localize("sr3e.loot.lootOperationFailed"));
            }
            return false;
        }

        if (item.type === "transaction"
            && Boolean((item.system as any)?.isCreditStick)
            && Number((item.system as any)?.amount) > 0
        ) {
            await transferCreditStickToActor(
                item as any,
                buyer.id!,
                seller?.name ?? "Runner",
                Number((item.system as any).amount),
            );
            return false;
        }

        if (item.type === "medical") return;

        // Same combined gate as CharacterSheet.ts's sheet-drop path: a priced
        // commodity always qualifies (vendor/compendium sale), a free one only
        // qualifies when it's actually moving between two actors (a gift).
        if (!hasCommodityProfile(item as any) && !(seller && hasCommodityComponent(item as any))) return;

        await initiatePurchase(seller, buyer, item, commodityPrice(item as any));
        return false;
    });
}
