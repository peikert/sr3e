<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { FLAGS } from "../../../../constants/flags";
import {
   listSkillCatalogEntries,
   skillCatalogUuid,
   type SkillCategory,
} from "../../../../services/skills/skillCatalog";
import type { IStoreManager } from "../../../../utilities/IStoreManager";
import { StoreManager } from "../../../../utilities/StoreManager.svelte";

interface Props {
   actor: Actor;
   category: SkillCategory;
}

let { actor: actorProp, category }: Props = $props();
const actor = untrack(() => actorProp);
const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;
storeManager.Subscribe(actor);
const isEditMode = storeManager.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_EDIT_MODE, false);
let selectedUuid = $state("");
let selectedSpecialization = $state("");
let entries = $state(listSkillCatalogEntries());

const availableEntries = $derived(
   entries
      .filter((entry) =>
         (entry.system as Record<string, any>).skillType === category
         && !(category === "language" && /\s+L\s*\/\s*S\s*$/i.test(entry.name ?? ""))
         && !actor.items.contents.some((item) => skillCatalogUuid(item) === entry.uuid)
      )
      .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""))
);

const specializationChoices = $derived<string[]>(
   [...((availableEntries.find((entry) => entry.uuid === selectedUuid)?.system as Record<string, any> | undefined)
      ?.specializationOptions ?? [])]
);

onDestroy(() => storeManager.Unsubscribe(actor));

async function addSelected(): Promise<void> {
   if (!$isEditMode) return;
   const catalogItem = availableEntries.find((entry) => entry.uuid === selectedUuid);
   if (!catalogItem) return;

   try {
      const source = catalogItem.toObject() as Record<string, any>;
      delete source._id;
      delete source.folder;
      delete source.ownership;
      const skillData = source.system?.[`${category}Skill`];
      if (skillData) {
         skillData.value = 0;
         skillData.specializations = selectedSpecialization
            && specializationChoices.includes(selectedSpecialization)
            ? [{ name: selectedSpecialization, value: 0 }]
            : [];
         if (category === "language" && skillData.readwrite) {
            skillData.readwrite.value = 0;
            skillData.readwrite.purchasedValue = null;
            skillData.readwrite.creationPurchases = [];
         }
      }
      source.flags = {
         sr3e: {
            skillCatalog: { uuid: catalogItem.uuid },
         },
      };
      const created = await actor.createEmbeddedDocuments("Item", [source]);
      if (!created.length) throw new Error(`Could not add "${catalogItem.name}" to ${actor.name}.`);
      entries = listSkillCatalogEntries();
      selectedUuid = "";
      selectedSpecialization = "";
   } catch (error) {
      console.error("SR3E | Could not add a skill from the catalog", error);
      ui.notifications.error(`Could not add the selected skill to ${actor.name}. See the console for details.`);
   }
}
</script>

{#if $isEditMode}
<div class="skill-catalog-picker">
   <select
      aria-label="Select a skill from the global catalog"
      bind:value={selectedUuid}
      onchange={() => (selectedSpecialization = "")}
   >
      <option value="">Choose from skill catalog…</option>
      {#each availableEntries as entry (entry.id)}
         <option value={entry.uuid}>{entry.name}</option>
      {/each}
   </select>
   {#if specializationChoices.length > 0}
      <select aria-label="Choose a specialization" bind:value={selectedSpecialization}>
         <option value="">No specialization</option>
         {#each specializationChoices as option (option)}
            <option value={option}>{option}</option>
         {/each}
      </select>
   {/if}
   <button type="button" onclick={() => void addSelected()} disabled={!selectedUuid}>
      <i class="fa-solid fa-book-open" aria-hidden="true"></i> Add from catalog
   </button>
</div>
{/if}

<style>
.skill-catalog-picker {
   display: flex;
   flex-wrap: wrap;
   gap: 0.35rem;
}

.skill-catalog-picker select {
   min-width: 12rem;
   flex: 1;
}
</style>
