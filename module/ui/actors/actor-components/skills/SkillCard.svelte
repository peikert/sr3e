<script lang="ts">
import { onDestroy, untrack } from "svelte";
import type { IStoreManager } from "../../../../utilities/IStoreManager";
import { StoreManager } from "../../../../utilities/StoreManager.svelte";
import SkillEditorApp from "../../../../sheets/items/SkillEditorApp";
import { buildSkillSetup } from "../../../../services/combat/procedures/simpleSetups";
import { openComposer } from "../../../../services/combat/procedures/composerService.svelte";
import { claimPendingResponse } from "../../../../services/combat/engine/responseInterceptor";
import { submitContestResponse } from "../../../../services/combat/engine/contestCoordinator";
import type { RollSnapshot } from "../../../../services/combat/engine/types";
import type { ProcedureSetup } from "../../../../services/combat/procedures/simpleSetups";
import { skillCatalogUuid } from "../../../../services/skills/skillCatalog";
import { languageReadWriteRating } from "../../../../services/skills/languageReadWrite";

interface Props {
   actor: Actor;
   item: Item;
   category: "active" | "knowledge" | "language";
   tableView?: boolean;
}

let { actor: _actor, item: _item, category: _category, tableView = false }: Props = $props();
const actor = untrack(() => _actor);
const item = untrack(() => _item);
const category = untrack(() => _category);

const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;

type Specialization = { name: string; value: number };

const skillKey = `${category}Skill`;

storeManager.Subscribe(item);
storeManager.Subscribe(actor);

const valueStore = storeManager.GetRWStore<number>(item, `${skillKey}.value`);
const specializationsStore = storeManager.GetRWStore<Specialization[]>(item, `${skillKey}.specializations`);
let selectedCatalogSpecialization = $state("");
const readWriteStore = category === "language"
   ? storeManager.GetRWStore<number>(item, "languageSkill.readwrite.value")
   : null;
const isShoppingState = storeManager.GetFlagStore<boolean>(actor, "isShoppingState", false);
const isCharacterCreation = storeManager.GetFlagStore<boolean>(actor, "isCharacterCreation", false);
const isEditMode = storeManager.GetFlagStore<boolean>(actor, "isEditMode", false);

onDestroy(() => {
   storeManager.Unsubscribe(item);
   storeManager.Unsubscribe(actor);
});

function openSkillEditor(): void {
   if (!$isEditMode && !$isCharacterCreation && !$isShoppingState) return;
   SkillEditorApp.launch(actor, item, category);
}
function asResponseSetup(base: ProcedureSetup, contestId: string): ProcedureSetup {
    return { ...base, selfPublish: false, defenseHint: null, commitFn: async (roll: unknown) => { submitContestResponse(contestId, roll as RollSnapshot); } };
}

function rollSkill(e: MouseEvent | KeyboardEvent): void {
    e.preventDefault();
    const setup = buildSkillSetup(actor, item.id, null, item.name ?? undefined);
    const actorId = (actor as unknown as { id?: string }).id ?? "";
    const pendingContest = claimPendingResponse(actorId);
    if (pendingContest) {
        openComposer(asResponseSetup(setup, pendingContest), actor);
        return;
    }
    openComposer(setup, actor);
}

function rollSpec(e: MouseEvent | KeyboardEvent, specIndex: number): void {
    e.preventDefault();
    const spec = $specializationsStore[specIndex];
    if (!spec) return;
    const setup = buildSkillSetup(actor, item.id, specIndex, `${item.name ?? ""} (${spec.name})`);
    const actorId = (actor as unknown as { id?: string }).id ?? "";
    const pendingContest = claimPendingResponse(actorId);
    if (pendingContest) {
        openComposer(asResponseSetup(setup, pendingContest), actor);
        return;
    }
    openComposer(setup, actor);
}

function capitalize(s: string): string {
   return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

const skillSystem = (item.system as Record<string, any>)?.[skillKey] ?? {};
const linkedAttrName = capitalize(skillSystem.linkedAttribute ?? "");
const description = (item.system as Record<string, any>)?.description ?? "";

const catalogSpecializationChoices = $derived(
   skillCatalogUuid(item)
      ? ((item.system as Record<string, any>).specializationOptions ?? []).filter(
         (option: string) => !$specializationsStore.some(
            (specialization) => specialization.name.toLocaleLowerCase() === option.toLocaleLowerCase()
         )
      )
      : []
);

const needsWideCard = $derived.by(() =>
   $specializationsStore.some((spec) => (spec.name?.length ?? 0) >= 18)
);

function addCatalogSpecialization(): void {
   if (!$isEditMode) return;
   if (!catalogSpecializationChoices.includes(selectedCatalogSpecialization)) return;
   $specializationsStore = [
      ...$specializationsStore,
      { name: selectedCatalogSpecialization, value: 0 },
   ];
   selectedCatalogSpecialization = "";
}
</script>

{#if tableView}
   <tr class="skill-table-row" data-item-id={item.id}>
      <th scope="row" class="skill-table-name">
         <button type="button" class="skill-table-name-button" onclick={(e) => rollSkill(e)}>
            {item.name}
         </button>
      </th>
      <td>{linkedAttrName}</td>
      <td class="skill-table-description">{description || "—"}</td>
      <td>
         <button type="button" class="skill-table-rating" onclick={(e) => rollSkill(e)}>
         {$valueStore}
         </button>
      </td>
      {#if category === "language"}
         <td>{readWriteStore ? languageReadWriteRating($valueStore, $readWriteStore) : 0}</td>
      {/if}

      <td class="skill-table-specializations">
         {#if $specializationsStore.length}
            <div class="skill-table-spec-list">
               {#each $specializationsStore as spec, i}
                  <button type="button" class="skill-table-spec" onclick={(e) => rollSpec(e, i)}>
                     <span>{spec.name}</span>
                     <strong class="skill-table-spec-rating">{spec.value}</strong>
                  </button>
               {/each}
            </div>
         {:else}
            <span class="skill-table-muted">—</span>
         {/if}
         {#if $isEditMode && catalogSpecializationChoices.length > 0}
            <div class="skill-catalog-spec-picker">
               <select aria-label="Choose a specialization from the skill catalog" bind:value={selectedCatalogSpecialization}>
                  <option value="">Add catalog specialization…</option>
                  {#each catalogSpecializationChoices as option (option)}
                     <option value={option}>{option}</option>
                  {/each}
               </select>
               <button
                  type="button"
                  aria-label="Add selected catalog specialization"
                  title="Add specialization"
                  onclick={addCatalogSpecialization}
                  disabled={!selectedCatalogSpecialization}
               ><i class="fa-solid fa-plus" aria-hidden="true"></i></button>
            </div>
         {/if}
      </td>
      <td class="skill-table-actions">
         <button
            type="button"
            class="skill-table-action"
            aria-label="Edit skill"
            title="Edit skill"
            onclick={openSkillEditor}
            disabled={!$isEditMode && !$isCharacterCreation && !$isShoppingState}
         >
            <i class="fa-solid fa-pen-to-square" aria-hidden="true"></i>
         </button>
      </td>
   </tr>
{:else}
<div class="skill-card-container" class:span-2={needsWideCard} data-item-id={item.id}>
   {#if $isShoppingState || $isCharacterCreation || $isEditMode}
      <i
         class="header-control icon fa-solid fa-pen-to-square pulsing-green-cart"
         tabindex="0"
         role="button"
         aria-label="Edit skill"
         onclick={openSkillEditor}
         onkeydown={(e) => e.key === "Enter" && openSkillEditor()}
      ></i>
      <div class="skill-card">
         <div class="skill-background-layer"></div>
         <h6 class="no-margin skill-name" title={item.name}>{item.name}</h6>
         <h5 class="no-margin">({linkedAttrName})</h5>
         <div class="skill-main-container">
            <h1 class="skill-value">{$valueStore}</h1>
         </div>
         {#if category === "language" && readWriteStore}
            <div class="skill-readwrite-field">
               <span>R&amp;W</span>
               <strong>{languageReadWriteRating($valueStore, $readWriteStore)}</strong>
            </div>
         {/if}
         {#if $specializationsStore.length > 0}
            <div class="specialization-container">
               {#each $specializationsStore as spec}
                  <div class="skill-specialization-card">
                     <div class="specialization-background"></div>
                     <div class="specialization-name">{spec.name}</div>
                     <h1 class="embedded-value">{spec.value}</h1>
                  </div>
               {/each}
            </div>
         {/if}
      </div>
   {:else}
      <div class="skill-card">
         <div class="skill-background-layer"></div>
         <h6 class="no-margin skill-name" title={item.name}>{item.name}</h6>
         <h5 class="no-margin">({linkedAttrName})</h5>
         <div
            class="skill-main-container button"
            role="button"
            tabindex="0"
            onclick={(e) => rollSkill(e)}
            onkeydown={(e) => (e.key === "Enter" || e.key === " ") && rollSkill(e)}
         >
            <h1 class="skill-value">{$valueStore}</h1>
         </div>

         {#if category === "language" && readWriteStore}
            <div class="skill-readwrite-field">
               <span>R&amp;W</span>
               <strong>{languageReadWriteRating($valueStore, $readWriteStore)}</strong>
            </div>
         {/if}

         {#if $specializationsStore.length > 0 || ($isEditMode && catalogSpecializationChoices.length > 0)}
            <div class="specialization-container">
               {#each $specializationsStore as spec, i}
                  <div
                     class="skill-specialization-card button"
                     role="button"
                     tabindex="0"
                     onclick={(e) => rollSpec(e, i)}
                     onkeydown={(e) => (e.key === "Enter" || e.key === " ") && rollSpec(e, i)}
                  >
                     <div class="specialization-background"></div>
                     <div class="specialization-name">{spec.name}</div>
                     <h1 class="embedded-value">{spec.value}</h1>
                  </div>
               {/each}
               {#if $isEditMode && catalogSpecializationChoices.length > 0}
                  <div class="skill-catalog-spec-picker">
                     <select aria-label="Choose a specialization from the skill catalog" bind:value={selectedCatalogSpecialization}>
                        <option value="">Add catalog specialization…</option>
                        {#each catalogSpecializationChoices as option (option)}
                           <option value={option}>{option}</option>
                        {/each}
                     </select>
                     <button
                        type="button"
                        aria-label="Add selected catalog specialization"
                        title="Add specialization"
                        onclick={addCatalogSpecialization}
                        disabled={!selectedCatalogSpecialization}
                     ><i class="fa-solid fa-plus" aria-hidden="true"></i></button>
                  </div>
               {/if}
            </div>
         {/if}
      </div>
   {/if}
</div>
{/if}

<style>
.skill-table-description {
   max-width: 20rem;
   min-width: 10rem;
   white-space: normal;
   overflow-wrap: anywhere;
}

.skill-catalog-spec-picker {
   display: flex;
   gap: 0.25rem;
   margin-top: 0.25rem;
}

.skill-catalog-spec-picker select {
   min-width: 0;
   flex: 1;
}

.skill-catalog-spec-picker button {
   flex: 0 0 auto;
}
</style>
