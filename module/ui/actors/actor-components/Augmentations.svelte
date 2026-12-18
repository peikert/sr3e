<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../../services/utilities";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import DossierItemRow from "./DossierItemRow.svelte";
import ItemCatalogPicker from "./ItemCatalogPicker.svelte";

const p = $props<{ actor: Actor; items: Item[]; rowView?: boolean }>();
const actor = untrack(() => p.actor);
const storeManager = StoreManager.Instance;
storeManager.Subscribe(actor);

onDestroy(() => {
   storeManager.Unsubscribe(actor);
});

function describeAugmentation(item: Item): string {
   const category = (item.system as Record<string, any>)?.category;
   const label = localize(CONFIG.SR3E.AUGMENTATION_CATEGORIES[category] ?? CONFIG.SR3E.AUGMENTATION.category);
   return `${item.name} (${label})`;
}
</script>

<div class="skill-table-toolbar">
   <ItemCatalogPicker
      {actor}
      type="augmentation"
      placeholder="Choose from augmentation catalog…"
      describe={describeAugmentation}
   />
</div>

<div class="skill-table-scroll">
   <table class="skill-list-table">
      <thead>
         <tr>
            <th scope="col">{localize(CONFIG.SR3E.AUGMENTATION.augmentation)}</th>
            <th scope="col">{localize(CONFIG.SR3E.AUGMENTATION.category)}</th>
            <th scope="col">{localize(CONFIG.SR3E.AUGMENTATION.essenceCost)}</th>
            <th scope="col">¥</th>
            <th scope="col">Actions</th>
         </tr>
      </thead>
      <tbody>
         {#each p.items as item (item.id)}
            <DossierItemRow {actor} {item} />
         {:else}
            <tr><td colspan="5" class="skill-table-empty">No augmentations yet.</td></tr>
         {/each}
      </tbody>
   </table>
</div>
