<script lang="ts">
import { getItemCatalogEntries, type ItemCatalogEntry } from "../../../../services/items/itemCatalog";
import {
   generateLoot, loadLootProfiles, lootAlreadyPresent, lootChoiceResult, lootSources, resultsAsExisting, rollLootSlot,
   type ExistingLoot, type LootProfile, type LootResult,
} from "../../../../services/items/randomInventory";
import { localize } from "../../../../services/utilities";

let { actor, chest = false }: { actor: Actor; chest?: boolean } = $props();
let open = $state(false);
let busy = $state(false);
let generated = $state(false);
let profiles = $state<LootProfile[]>([]);
let profileId = $state("");
const profile = $derived(profiles.find((item) => item.id === profileId));
let catalog = $state<ItemCatalogEntry[]>([]);
let results = $state<LootResult[]>([]);
let error = $state("");
let choiceId = $state("");
let customName = $state("");
const profileChoices = $derived((profile?.slots ?? []).flatMap((slot, slotIndex) =>
   slot.choices.map((choice, choiceIndex) => ({ slot: slot.id, choice, id: `${slotIndex}:${choiceIndex}` }))
));

const t = (key: string) => localize(`sr3e.inventory.loot${key}`);
function existing(): ExistingLoot[] {
   return actor.items.contents.map((item) => ({
      name: item.name,
      flags: { sr3e: {
         randomInventoryKey: item.getFlag("sr3e", "randomInventoryKey") as string | undefined,
         itemCatalog: item.getFlag("sr3e", "itemCatalog") as { uuid?: string } | undefined,
      } },
   }));
}

async function show() {
   open = true;
   busy = true;
   error = "";
   try {
      [profiles, catalog] = await Promise.all([loadLootProfiles(), getItemCatalogEntries(["gadget", "weapon"])]);
      profileId = profiles[0]?.id ?? "";
   } catch (cause) {
      console.error("SR3E | Could not load the random inventory catalog", cause);
      profiles = [];
      error = t("ProfileError");
   } finally {
      busy = false;
   }
}

function generate() {
   if (!profile) return;
   results = generateLoot(profile, existing(), catalog);
   generated = true;
   error = "";
}

function addPreview(result: LootResult) {
   if (!result.name.trim()) {
      error = t("Invalid");
      return false;
   }
   if (lootAlreadyPresent(result, [...existing(), ...resultsAsExisting(results)])) {
      error = t("Duplicate");
      return false;
   }
   results = [...results, result];
   generated = false;
   error = "";
   return true;
}

function addProfileChoice() {
   const selected = profileChoices.find((entry) => entry.id === choiceId);
   if (!selected) return;
   if (addPreview(lootChoiceResult(selected.slot, selected.choice, catalog))) choiceId = "";
}

function addCustom() {
   if (addPreview({ slot: "", key: "", kind: "gadget", name: customName.trim() })) customName = "";
}

function reroll(index: number) {
   if (!profile) return;
   const others = results.filter((_, i) => i !== index);
   const result = rollLootSlot(profile, results[index].slot, [...existing(), ...resultsAsExisting(others)], catalog, Math.random, true);
   results = result ? results.map((item, i) => i === index ? result : item) : others;
   error = "";
}

function selectWeapon(index: number, uuid: string) {
   const entry = catalog.find((item) => item.uuid === uuid && item.type === "weapon");
   results[index].catalogUuid = entry?.uuid;
   if (entry) results[index].name = entry.name;
   error = "";
}

function validate(): string {
   const seen = existing();
   for (const result of results) {
      if (!result.name.trim() || (result.kind === "credit" &&
         (!Number.isFinite(result.amount) || !Number.isInteger(result.amount) || (result.amount ?? -1) < 0))) return t("Invalid");
      if (result.kind === "weapon" && !result.catalogUuid) return t("WeaponMissing");
      if (lootAlreadyPresent(result, seen)) return t("Duplicate");
      seen.push(...resultsAsExisting([result]));
   }
   return "";
}

async function add() {
   if (busy || !results.length) return;
   error = validate();
   if (error) return;
   busy = true;
   try {
      const sources = await lootSources(results, catalog);
      error = validate();
      if (error) return;
      const created = await actor.createEmbeddedDocuments("Item", sources);
      if (created.length !== sources.length) throw new Error("Not all random inventory items were created");
      results = [];
      generated = false;
      open = false;
   } catch (cause) {
      console.error("SR3E | Could not add random inventory", cause);
      error = t("Error");
      ui.notifications.error(error);
   } finally {
      busy = false;
   }
}
</script>

{#if game.user?.isGM && actor.isOwner && actor.type === "character"}
   <div class="random-inventory">
      {#if !open}
         <button type="button" onclick={() => void show()}><i class="fa-solid fa-dice" aria-hidden="true"></i> {t("Title")}</button>
      {:else}
         <div class="loot-toolbar">
            <label>{t("Profile")}
               <select bind:value={profileId} disabled={busy || !profiles.length} onchange={() => { results = []; generated = false; choiceId = ""; error = ""; }}>
                  {#each profiles as entry (entry.id)}
                     <option value={entry.id}>{entry.name}</option>
                  {/each}
               </select>
            </label>
            <button type="button" disabled={busy || !profile} onclick={generate}>{t("Generate")}</button>
            {#if !profiles.length && !busy}<button type="button" onclick={() => void show()}>{t("Reload")}</button>{/if}
            <button type="button" disabled={busy} onclick={() => { open = false; results = []; generated = false; }}>{t("Close")}</button>
         </div>
         <div class="loot-toolbar">
            <label>{t("ChooseItem")}
               <select bind:value={choiceId} disabled={busy || !profile}>
                  <option value="">{t("ChooseItemPlaceholder")}</option>
                  {#each profileChoices as entry (entry.id)}
                     <option value={entry.id}>{entry.choice.name} — {entry.slot}</option>
                  {/each}
               </select>
            </label>
            <button type="button" disabled={busy || !choiceId} onclick={addProfileChoice}>{t("AddPreview")}</button>
         </div>
         <div class="loot-toolbar">
            <label>{t("CustomItem")}
               <input type="text" bind:value={customName} disabled={busy} />
            </label>
            <button type="button" disabled={busy || !customName.trim()} onclick={addCustom}>{t("AddPreview")}</button>
         </div>
         {#if generated && results.length === 0}<p>{t("Empty")}</p>{/if}
         {#each results as result, index}
            <div class="loot-row">
               <label>{t("Name")} <input type="text" bind:value={result.name} disabled={busy} /></label>
               {#if result.kind === "credit"}
                  <label>{t("Amount")} <input type="number" min="0" step="1" bind:value={result.amount} disabled={busy} /></label>
               {:else if result.kind === "weapon"}
                  <label>{t("Weapon")}
                     <select value={result.catalogUuid ?? ""} disabled={busy} onchange={(event) => selectWeapon(index, event.currentTarget.value)}>
                        <option value="">{t("ChooseWeapon")}</option>
                        {#each catalog.filter((entry) => entry.type === "weapon") as entry (entry.uuid)}
                           <option value={entry.uuid}>{entry.name} — {entry.sourceLabel}</option>
                        {/each}
                     </select>
                  </label>
               {/if}
               {#if result.slot}<button type="button" disabled={busy} onclick={() => reroll(index)}>{t("Reroll")}</button>{/if}
               <button type="button" disabled={busy} onclick={() => results = results.filter((_, i) => i !== index)}>{t("Remove")}</button>
            </div>
            {#if result.kind === "weapon" && !result.catalogUuid}<p class="loot-hint">{t("WeaponMissing")}</p>{/if}
         {/each}
         {#if results.some((result) => result.kind === "credit")}
            <p class="loot-hint">{chest ? localize("sr3e.loot.chestCreditNote") : t("CreditNote")}</p>
         {/if}
         {#if error}<p class="loot-error" role="alert">{error}</p>{/if}
         {#if results.length}<button type="button" disabled={busy} onclick={() => void add()}>{t("Add")}</button>{/if}
      {/if}
   </div>
{/if}

<style>
.random-inventory { margin: 0.5rem 0; }
.loot-toolbar, .loot-row { display: flex; flex-wrap: wrap; align-items: end; gap: 0.35rem; margin-bottom: 0.35rem; }
.loot-toolbar label, .loot-row label { display: flex; flex-direction: column; flex: 1 1 9rem; }
.loot-toolbar button, .loot-row button { flex: 0 0 auto; width: auto; }
.loot-hint { margin: 0.25rem 0; }
.loot-error { color: var(--color-level-error, #b22222); }
</style>
