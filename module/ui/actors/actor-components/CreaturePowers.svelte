<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { FLAGS } from "../../../constants/flags";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import ItemCatalogPicker from "./ItemCatalogPicker.svelte";

let { actor: actorProp }: { actor: Actor } = $props();
const actor = untrack(() => actorProp);
const stores = StoreManager.Instance;
stores.Subscribe(actor);
const editMode = stores.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_EDIT_MODE, false);
const t = (key: string) => game.i18n.localize(`sr3e.creaturePower.${key}`);

let powers = $state<{ item: Item; name: string }[]>([]);
function refresh(updatedItem: Item | undefined = undefined): void {
   powers = [...actor.items].filter((item) => item.type === "creaturepower")
      .map((item) => {
         const current = updatedItem && item.id === updatedItem.id ? updatedItem : item;
         return { item: current, name: current.name ?? "" };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
}
function itemChanged(item: Item): void {
   if (item.parent?.id === actor.id && item.type === "creaturepower") refresh(item);
}
refresh();
const hooks = ["createItem", "updateItem", "deleteItem"].map((event) => ({
   event,
   id: Hooks.on(event, itemChanged),
}));
onDestroy(() => {
   for (const hook of hooks) Hooks.off(hook.event, hook.id);
   stores.Unsubscribe(actor);
});

async function createPower(): Promise<void> {
   if (!$editMode) return;
   try {
      const created = await actor.createEmbeddedDocuments("Item", [{ name: t("newPower"), type: "creaturepower" }]);
      if (!created.length) throw new Error("Creature power was not created");
      refresh();
      created[0].sheet?.render(true);
   } catch (error) {
      console.error("SR3E | Could not create creature power", error);
      ui.notifications.error(t("saveError"));
   }
}

async function deletePower(item: Item): Promise<void> {
   if (!$editMode || !item.id) return;
   const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: t("delete") },
      content: `<p>${t("deleteConfirm")}</p>`,
      rejectClose: false,
   });
   if (!confirmed) return;
   try {
      await actor.deleteEmbeddedDocuments("Item", [item.id]);
      refresh();
   } catch (error) {
      console.error("SR3E | Could not delete creature power", error);
      ui.notifications.error(t("saveError"));
   }
}
</script>

<section class="creature-powers">
   <h4>{t("powers")}</h4>
   {#if $editMode}
      <button type="button" onclick={() => void createPower()}>{t("add")}</button>
      <ItemCatalogPicker {actor} type="creaturepower" placeholder={t("catalog")} />
   {/if}
   <ul>
      {#each powers as power (power.item.id)}
         <li>
            <button type="button" onclick={() => power.item.sheet?.render(true)}>{power.name}</button>
            {#if $editMode}
               <button type="button" aria-label={`${t("delete")}: ${power.name}`} onclick={() => void deletePower(power.item)}>
                  <i class="fa-solid fa-trash-can" aria-hidden="true"></i>
               </button>
            {/if}
         </li>
      {:else}
         <li>{t("empty")}</li>
      {/each}
   </ul>
</section>
