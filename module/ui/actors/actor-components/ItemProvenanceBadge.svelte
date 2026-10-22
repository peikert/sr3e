<script lang="ts">
import { onDestroy } from "svelte";
import { itemProvenance, setItemValidation } from "../../../services/items/itemProvenance";

let { item }: { item: Item } = $props();
const provenance = $derived(itemProvenance(item));
let validation = $state(itemProvenance(item).validation);
const isGM = (game.user as unknown as { isGM?: boolean } | undefined)?.isGM ?? false;

const updateHook = Hooks.on("updateItem", (updated: Item) => {
   if (updated.id === item.id) validation = itemProvenance(updated).validation;
});
onDestroy(() => Hooks.off("updateItem", updateHook));

async function toggleValidation(event: MouseEvent) {
   event.stopPropagation();
   const next = validation === "validated" ? "unverified" : "validated";
   try {
      await setItemValidation(item, next);
      validation = next;
   } catch (error) {
      console.error("Failed to update Item validation.", error);
      ui.notifications.error("Could not update Item validation. See the console for details.");
   }
}
</script>

<span class="item-provenance">
<span class="item-provenance-badge" class:free={provenance.kind === "free"}>
   {#if provenance.kind === "free"}
      Free · {validation === "validated" ? "Validated" : "Unverified"}
   {:else if provenance.kind === "compendium"}
      Compendium · {validation}
   {:else}
      Existing · {validation}
   {/if}
</span>
{#if isGM}
<button
   type="button"
   class="item-validation-toggle"
   aria-label={validation === "validated" ? "Mark item unverified" : "Mark item validated"}
   title={validation === "validated" ? "Mark item unverified" : "Validate and add to Item library"}
   onclick={toggleValidation}
>
   <i class={`fa-solid ${validation === "validated" ? "fa-rotate-left" : "fa-shield-halved"}`} aria-hidden="true"></i>
</button>
{/if}
</span>

<style>
   .item-provenance {
      align-items: center;
      display: inline-flex;
      flex-wrap: wrap;
      gap: 0.25rem;
   }

   .item-provenance-badge {
      border: 1px solid currentColor;
      border-radius: 0.25rem;
      display: inline-block;
      font-size: 0.68rem;
      line-height: 1.3;
      margin: 0;
      opacity: 0.8;
      padding: 0.12rem 0.4rem;
   }

   .item-provenance-badge.free {
      border-style: dashed;
   }

   .item-validation-toggle {
      background: transparent;
      border: 0;
      color: inherit;
      cursor: pointer;
      height: 1.45rem;
      min-width: 1.45rem;
      font-size: 0.68rem;
      padding: 0.1rem;
      clip-path: none;
   }

   .item-validation-toggle::after {
      content: none;
   }
</style>
