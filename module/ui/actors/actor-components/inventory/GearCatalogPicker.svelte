<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { getItemCatalogEntries, type ItemCatalogEntry } from "../../../../services/items/itemCatalog";
import type { IStoreManager } from "../../../../utilities/IStoreManager";
import { StoreManager } from "../../../../utilities/StoreManager.svelte";
import { commodityPrice, hasCommodityProfile } from "../../../../services/economy/purchase";
import { initiatePurchase } from "../../../../services/economy/purchaseOfferFlow";

interface Props {
   actor: Actor;
   categories: { key: string; label: () => string; itemTypes: string[] }[];
   placeholder: string;
   allLabel: string;
   categoryLabel: string;
   freeItems?: boolean;
}

let { actor: actorProp, categories, placeholder, allLabel, categoryLabel, freeItems = false }: Props = $props();
const actor = untrack(() => actorProp);
const cats = untrack(() => categories);
const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;
storeManager.Subscribe(actor);
let selectedCategory = $state("all");
let selectedUuid = $state("");
let entries = $state<ItemCatalogEntry[]>([]);

async function refreshEntries(): Promise<void> {
   entries = await getItemCatalogEntries([...new Set(cats.flatMap((category) => category.itemTypes))]);
}

void refreshEntries();

const groups = $derived(
   cats.flatMap((category) => {
      const categoryEntries = entries.filter((entry) => category.itemTypes.includes(entry.type));
      return categoryEntries.length
         ? [{ key: category.key, label: category.label(), entries: categoryEntries }]
         : [];
   })
);
const visibleGroups = $derived(selectedCategory === "all" ? groups : groups.filter((group) => group.key === selectedCategory));
const visibleEntries = $derived(visibleGroups.flatMap((group) => group.entries));

onDestroy(() => storeManager.Unsubscribe(actor));

async function addSelected(uuid = selectedUuid): Promise<void> {
   const catalogItem = visibleEntries.find((entry) => entry.uuid === uuid);
   if (!catalogItem) return;

   try {
      const sourceItem = await catalogItem.resolve();
      if (!sourceItem) throw new Error(`Could not find catalog item "${catalogItem.name}".`);
      const item = sourceItem.type === "gadget"
         ? sourceItem.clone({ "system.quantity": 1 }, { keepId: true })
         : sourceItem;
      if (!freeItems && hasCommodityProfile(item as any)) {
         // Same flow as drag & drop: the purchase dialog offers pay / debt / free.
         await initiatePurchase(undefined, actor, item, commodityPrice(item as any));
      } else {
         const source = item.toObject() as Record<string, any>;
         delete source._id;
         delete source.folder;
         delete source.ownership;
         source.flags = {
            ...source.flags,
            sr3e: { ...source.flags?.sr3e, itemCatalog: { uuid: catalogItem.uuid } },
         };
         const created = await actor.createEmbeddedDocuments("Item", [source]);
         if (created.length !== 1) throw new Error(`Could not create catalog item "${catalogItem.name}".`);
      }
      selectedUuid = "";
   } catch (error) {
      console.error("SR3E | Could not add gear from the catalog", error);
      ui.notifications.error(`Could not add the selected item to ${actor.name}. See the console for details.`);
   }
}
</script>

<div class="item-catalog-picker">
   <select class="catalog-category" aria-label={categoryLabel} bind:value={selectedCategory} onchange={() => (selectedUuid = "")}>
      <option value="all">{allLabel}</option>
      {#each groups as group (group.key)}
         <option value={group.key}>{group.label}</option>
      {/each}
   </select>
   <select class="catalog-item" aria-label={placeholder} bind:value={selectedUuid} ondblclick={(event) => void addSelected(event.currentTarget.value)}>
      <option value="">{placeholder}</option>
      {#each visibleGroups as group (group.key)}
         {#each [...new Set(group.entries.map((entry) => entry.sourceKey))] as sourceKey (`${group.key}-${sourceKey}`)}
            {@const sourceEntries = group.entries.filter((entry) => entry.sourceKey === sourceKey)}
            <optgroup label={`${group.label} — ${sourceEntries[0].sourceLabel}`}>
               {#each sourceEntries as entry (entry.uuid)}
                  <option value={entry.uuid}>{entry.name}</option>
               {/each}
            </optgroup>
         {/each}
      {/each}
   </select>
   <button type="button" onclick={() => void addSelected()} disabled={!selectedUuid}>
      <i class="fa-solid fa-plus" aria-hidden="true"></i> Add
   </button>
</div>

<style>
.item-catalog-picker {
   display: flex;
   flex-wrap: wrap;
   gap: 0.35rem;
}

.item-catalog-picker select {
   min-width: 12rem;
}

.item-catalog-picker .catalog-category {
   flex: 0 1 11rem;
}

.item-catalog-picker .catalog-item {
   flex: 1 1 14rem;
}
</style>
