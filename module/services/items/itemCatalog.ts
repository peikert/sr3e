export interface ItemCatalogEntry {
   uuid: string;
   name: string;
   type: string;
   sourceKey: string;
   sourceLabel: string;
   item?: Item;
   resolve: () => Promise<Item | null>;
}

export async function getItemCatalogEntries(types: string[]): Promise<ItemCatalogEntry[]> {
   const items: Item[] = game.items?.contents ?? [];
   const entries: ItemCatalogEntry[] = items
      .filter((item: Item) => types.includes(item.type))
      .map((item: Item) => ({
         uuid: item.uuid,
         name: item.name ?? "",
         type: item.type,
         sourceKey: "world",
         sourceLabel: "World items",
         item,
         resolve: async () => item,
      }));

   const packs = [...(game.packs?.values() ?? [])].filter((pack) => pack.documentName === "Item");
   const packEntries = await Promise.all(
      packs.map(async (pack) => {
         try {
            const index = await pack.getIndex({ fields: ["type"] });
            return index
               .filter((entry: { type?: string }) => types.includes(entry.type ?? ""))
               .map((entry: { _id: string; name?: string; type?: string }) => ({
                  uuid: `${pack.collection}.${entry._id}`,
                  name: entry.name ?? "",
                  type: entry.type ?? "",
                  sourceKey: pack.collection,
                  sourceLabel: pack.metadata.label ?? pack.collection,
                  resolve: () => pack.getDocument(entry._id),
               }));
         } catch (error) {
            console.error(`SR3E | Could not load item catalog from compendium "${pack.metadata.label}"`, error);
            ui.notifications.warn(`Could not load items from compendium "${pack.metadata.label}". See the console for details.`);
            return [];
         }
      })
   );

   return [...entries, ...packEntries.flat()].sort((a, b) => a.name.localeCompare(b.name));
}
