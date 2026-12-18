<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { FLAGS } from "../../../constants/flags";
import { getItemCatalogEntries, type ItemCatalogEntry } from "../../../services/items/itemCatalog";
import type { IStoreManager } from "../../../utilities/IStoreManager";
import { StoreManager } from "../../../utilities/StoreManager.svelte";

interface Props {
   actor: Actor;
   type: "spell" | "augmentation" | "metamagic" | "creaturepower";
   placeholder: string;
   catalogTypes?: string[];
   describe?: (item: Item) => string;
}

let { actor: actorProp, type, placeholder, catalogTypes, describe }: Props = $props();
const actor = untrack(() => actorProp);
const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;
storeManager.Subscribe(actor);
const isEditMode = storeManager.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_EDIT_MODE, false);
let selectedUuid = $state("");
let entries = $state<ItemCatalogEntry[]>([]);

function catalogUuid(item: Item): string | null {
   return item.flags?.sr3e?.itemCatalog?.uuid ?? null;
}

async function refreshEntries(): Promise<void> {
   entries = await getItemCatalogEntries(catalogTypes ?? [type]);
}

void refreshEntries();

const availableEntries = $derived(
   entries
      .filter((entry) => !actor.items.contents.some((item) => catalogUuid(item) === entry.uuid))
);

onDestroy(() => storeManager.Unsubscribe(actor));

async function addSelected(): Promise<void> {
   if (!$isEditMode) return;
   const catalogItem = availableEntries.find((entry) => entry.uuid === selectedUuid);
   if (!catalogItem) return;

   try {
      const item = await catalogItem.resolve();
      if (!item) throw new Error(`Could not find catalog item "${catalogItem.name}".`);
      const source = item.toObject() as Record<string, any>;
      delete source._id;
      delete source.folder;
      delete source.ownership;
      source.flags = {
         ...source.flags,
         sr3e: { ...source.flags?.sr3e, itemCatalog: { uuid: catalogItem.uuid } },
      };
      const created = await actor.createEmbeddedDocuments("Item", [source]);
      if (!created.length) throw new Error(`Could not add "${catalogItem.name}" to ${actor.name}.`);
      await refreshEntries();
      selectedUuid = "";
   } catch (error) {
      console.error(`SR3E | Could not add a ${type} from the catalog`, error);
      ui.notifications.error(`Could not add the selected ${type} to ${actor.name}. See the console for details.`);
   }
}
</script>

{#if $isEditMode}
<div class="item-catalog-picker">
   <select aria-label={placeholder} bind:value={selectedUuid}>
      <option value="">{placeholder}</option>
      {#each [...new Set(availableEntries.map((entry) => entry.sourceKey))] as sourceKey (sourceKey)}
         {@const sourceEntries = availableEntries.filter((entry) => entry.sourceKey === sourceKey)}
         <optgroup label={sourceEntries[0].sourceLabel}>
            {#each sourceEntries as entry (entry.uuid)}
               <option value={entry.uuid}>{describe && entry.item ? describe(entry.item) : entry.name}</option>
            {/each}
         </optgroup>
      {/each}
   </select>
   <button type="button" onclick={() => void addSelected()} disabled={!selectedUuid}>
      <i class="fa-solid fa-book-open" aria-hidden="true"></i> Add from catalog
   </button>
</div>
{/if}

<style>
.item-catalog-picker {
   display: flex;
   flex-wrap: wrap;
   gap: 0.35rem;
}

.item-catalog-picker select {
   min-width: 12rem;
   flex: 1;
}
</style>
