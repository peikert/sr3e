<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { setupPackery } from "../../../ui/Packery/setupPackery";
import { localize } from "../../../services/utilities";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import InventoryCard from "./inventory/InventoryCard.svelte";
import FilterToggle from "./inventory/FilterToggle.svelte";
import FreeItemButton from "./FreeItemButton.svelte";

const p = $props<{ actor: Actor; items: Item[]; rowView?: boolean }>();
const actor = untrack(() => p.actor);
const storeManager = StoreManager.Instance;
storeManager.Subscribe(actor);

const isFavoriteStore = storeManager.GetFlagStore<boolean>(actor, "isAugmentationsFavorite", false);

let gridContainer: HTMLElement;
let isFavorite = $state($isFavoriteStore);

const filteredItems = $derived(
   isFavorite ? p.items.filter((item: any) => item.flags?.sr3e?.isFavorite) : p.items,
);

$effect(() => {
   isFavorite = $isFavoriteStore;
});

$effect(() => {
   isFavoriteStore.set(isFavorite);
});

onDestroy(() => {
   storeManager.Unsubscribe(actor);
});

$effect(() => {
   if (p.rowView) return;
   const { cleanup } = setupPackery({
      container: gridContainer,
      itemSelector: ".asset-card-container",
      gridSizerSelector: ".asset-grid-sizer",
      gutterSizerSelector: ".asset-gutter-sizer",
   });
   return cleanup;
});
</script>

<div class="augmentations-component">
   <div class="asset-category-container static-full-width augmentations-category">
      <div class="asset-masonry-background-layer"></div>
      <FreeItemButton
         {actor}
         buttonLabel="Add free augmentation"
         options={[
            { type: "augmentation", label: "Cyberware", system: { category: "cyberware" } },
            { type: "augmentation", label: "Bioware", system: { category: "bioware" } },
         ]}
      />
      <FilterToggle
         bind:checked={isFavorite}
         label={localize(CONFIG.SR3E.INVENTORY.favourites)}
         svgName="star-svgrepo-com.svg"
      />
   </div>

   <div class="asset-category-container static-full-width augmentations-category">
      <div class="asset-masonry-background-layer"></div>
      <div bind:this={gridContainer} class="asset-masonry-grid" class:row-view={Boolean(p.rowView)}>
         <div class="asset-grid-sizer"></div>
         <div class="asset-gutter-sizer"></div>

         {#each filteredItems as item (item.id)}
            <div class="asset-card-container augmentation-card-container">
               <InventoryCard {actor} {item} />
            </div>
         {/each}
      </div>
   </div>
</div>
