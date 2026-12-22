<script lang="ts">
   import { onDestroy } from "svelte";
   import GearTables from "./actor-components/inventory/GearTables.svelte";
   import RandomInventory from "./actor-components/inventory/RandomInventory.svelte";
   import { localize } from "../../services/utilities";

   let { actor }: { actor: Actor } = $props();
   let creditSticks = $state<Item[]>([]);

   function rebuildCreditSticks() {
      creditSticks = actor.items.contents.filter((item) =>
         item.type === "transaction" && (item.system as { isCreditStick?: boolean }).isCreditStick);
   }
   rebuildCreditSticks();
   function startCreditStickDrag(event: DragEvent, item: Item) {
      event.dataTransfer?.setData("text/plain", JSON.stringify({
         type: "Item",
         uuid: (item as any).uuid,
         chestActorId: actor.id,
         itemId: item.id,
         sr3eLootCreditStick: true,
      }));
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
   }
   const onItemChange = (item: Item) => {
      if (item.parent?.id === actor.id) rebuildCreditSticks();
   };
   const hooks = ["createItem", "updateItem", "deleteItem"].map((name) => ({
      name, id: Hooks.on(name, onItemChange),
   }));
   onDestroy(() => hooks.forEach(({ name, id }) => Hooks.off(name, id)));
</script>

<div class="loot-chest-sheet">
   <RandomInventory {actor} chest />
   <GearTables {actor} categoryKeys={["weapon", "ammunition", "wearable", "gadget", "focus", "tech"]} freeItems={game.user?.isGM} />
   {#if creditSticks.length}
      <h3>{localize(CONFIG.SR3E.TRANSACTION.creditstick)}</h3>
      <p>{localize("sr3e.loot.chestCreditNote")}</p>
      <ul>
         {#each creditSticks as item (item.id)}
            <li draggable="true" ondragstart={(event) => startCreditStickDrag(event, item)}>
               <button type="button" draggable="false" onclick={() => item.sheet?.render(true)}>
                  {item.name} — {(item.system as { amount?: number }).amount ?? 0} ¥
               </button>
            </li>
         {/each}
      </ul>
   {/if}
</div>
