<script lang="ts">
import {
   deleteSkillCatalogEntry,
   getSkillCatalogReferences,
   hasSkillCatalogNameConflict,
   isSkillCatalogNameTaken,
   listSkillCatalogEntries,
   type SkillCategory,
} from "../../services/skills/skillCatalog";
import { importSkillRows } from "../../services/skills/skillCatalogTsv";
import { escapeHtml } from "../../services/utilities";
import { localize } from "../../services/utilities";

let rev = $state(0);

function poolLabel(pool: string): string {
   if (!pool) return "None";
   return localize((CONFIG.SR3E.DICE_POOLS as Record<string, string> | undefined)?.[pool] ?? pool);
}

function attributeLabel(attribute: string): string {
   return localize((CONFIG.SR3E.ATTRIBUTES as Record<string, string> | undefined)?.[attribute] ?? attribute);
}
let entries = $state(listSkillCatalogEntries());
const tabs: { id: SkillCategory; label: string }[] = [
   { id: "active", label: "Active" },
   { id: "knowledge", label: "Knowledge" },
   { id: "language", label: "Language" },
];
let activeTab = $state<SkillCategory>("active");
const visibleEntries = $derived(
   (rev, entries.filter((item) => categoryOf(item) === activeTab)),
);

function selectTab(tab: SkillCategory): void {
   activeTab = tab;
   if (draft) draft.type = tab;
}
let newSpecialization = $state<Record<string, string>>({});
const attributes = ["body", "quickness", "strength", "charisma", "intelligence", "willpower", "reaction", "magic"];
const dicePools = ["", "astral", "astralCombat", "combat", "hacking", "control", "spell", "athletics", "social", "task"];

function categoryOf(item: Item): SkillCategory {
   return (item.system as Record<string, any>).skillType as SkillCategory;
}

function linkedAttributePath(item: Item): string {
   return `${categoryOf(item)}Skill.linkedAttribute`;
}

function valueAt(item: Item, path: string): string {
   return String(foundry.utils.getProperty(item.system, path) ?? "");
}

async function save(item: Item, path: string, value: string | string[]): Promise<void> {
   const nextCategory = path === "skillType" ? value as SkillCategory : categoryOf(item);
   const nextName = path === "name" ? value as string : item.name ?? "";
   if (
      (path === "name" || path === "skillType")
      && hasSkillCatalogNameConflict(entries, nextName, nextCategory, item.uuid)
   ) {
      ui.notifications.warn(`A ${nextCategory} skill named "${nextName}" already exists in the catalog.`);
      return;
   }
   try {
      await item.update(path === "name" ? { name: value } : { [`system.${path}`]: value });
      if (path === "skillType") activeTab = value as SkillCategory;
      entries = [...entries];
      rev++;
   } catch (error) {
      console.error("SR3E | Could not update a skill catalog entry", error);
      ui.notifications.error(error instanceof Error ? error.message : `Could not save "${item.name}". See the console for details.`);
   }
}

type Draft = {
   name: string;
   type: SkillCategory;
   attribute: string;
   dicePool: string;
   skillGroup: string;
   description: string;
   specializations: string[];
   specInput: string;
};

function emptyDraft(): Draft {
   return { name: "", type: activeTab, attribute: "intelligence", dicePool: "", skillGroup: "", description: "", specializations: [], specInput: "" };
}

let draft = $state<Draft | null>(null);

function addDraftSpecialization(): void {
   if (!draft) return;
   const value = draft.specInput.trim();
   if (value && !draft.specializations.some((entry) => entry.toLowerCase() === value.toLowerCase())) {
      draft.specializations = [...draft.specializations, value];
   }
   draft.specInput = "";
}

async function saveDraft(): Promise<void> {
   if (!draft) return;
   addDraftSpecialization();
   const name = draft.name.trim();
   if (!name) {
      ui.notifications.warn("Enter a skill name first.");
      return;
   }
   if (isSkillCatalogNameTaken(name, draft.type)) {
      ui.notifications.warn(`A ${draft.type} skill named "${name}" already exists in the catalog.`);
      return;
   }
   const summary = await importSkillRows([{
      name,
      type: draft.type,
      attribute: draft.attribute,
      dicePool: draft.type === "active" ? draft.dicePool : "",
      skillGroup: draft.type === "active" ? draft.skillGroup.trim() : "",
      description: draft.description,
      specializations: draft.specializations,
   }]);
   if (summary.failed.length > 0) {
      console.error("SR3E | Could not create a skill catalog entry", summary.failed);
      ui.notifications.error("Could not create the skill. See the console for details.");
      return;
   }
   entries = listSkillCatalogEntries();
   activeTab = draft.type;
   draft = null;
}

function specializationOptions(item: Item): string[] {
   return [...((item.system as Record<string, any>).specializationOptions ?? [])];
}

async function addSpecialization(item: Item): Promise<void> {
   const name = (newSpecialization[item.id!] ?? "").trim();
   if (!name) return;
   const options = specializationOptions(item);
   if (options.some((existing) => existing.toLowerCase() === name.toLowerCase())) {
      ui.notifications.warn(`"${name}" is already a specialization option for ${item.name}.`);
      return;
   }
   await save(item, "specializationOptions", [...options, name]);
   newSpecialization[item.id!] = "";
}

async function removeSpecialization(item: Item, name: string): Promise<void> {
   await save(item, "specializationOptions", specializationOptions(item).filter((option) => option !== name));
}

async function deleteEntry(item: Item): Promise<void> {
   const references = getSkillCatalogReferences(item);
   const affectedActors = references
      .map(({ actor }) => escapeHtml(actor.name ?? "Unnamed character"))
      .join(", ");
   const usageWarning = references.length > 0
      ? `<p>This skill is used by ${references.length} character(s): ${affectedActors}. Deleting it will also remove the skill from all of them.</p>`
      : "";
   const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: "Delete skill definition" },
      content: `${usageWarning}<p>Delete <strong>${escapeHtml(item.name ?? "")}</strong> from the global skill catalog?</p>`,
      yes: { label: "Delete" },
      no: { label: "Cancel" },
      modal: true,
      rejectClose: false,
   });
   if (!confirmed) return;
   try {
      await deleteSkillCatalogEntry(item);
      entries = listSkillCatalogEntries();
   } catch (error) {
      console.error("SR3E | Could not delete a skill catalog entry", error);
      ui.notifications.error(error instanceof Error ? error.message : `Could not delete "${item.name}". See the console for details.`);
   }
}
</script>

<section class="sr3e-skill-catalog">
   <p>Manage shared skill definitions here. Character ratings and specializations stay on each character.</p>
   <div class="skill-catalog-tabs" role="tablist">
      {#each tabs as tab (tab.id)}
         <button
            type="button"
            role="tab"
            class:active={activeTab === tab.id}
            aria-selected={activeTab === tab.id}
            onclick={() => selectTab(tab.id)}
         >
            {tab.label}
            <span class="skill-catalog-tab-count">{entries.filter((item) => categoryOf(item) === tab.id).length}</span>
         </button>
      {/each}
   </div>

   <div class="skill-catalog-toolbar">
      <button type="button" disabled={draft !== null} onclick={() => (draft = emptyDraft())}>
         <i class="fa-solid fa-plus" aria-hidden="true"></i> Add row
      </button>
   </div>
   <div class="skill-catalog-scroll">
      <table class="skill-catalog-table">
         <thead>
            <tr>
               <th scope="col">Skill</th>
               <th scope="col">Type</th>
               <th scope="col">Attribute</th>
               <th scope="col">Dice pool</th>
               <th scope="col">Skill group</th>
               <th scope="col">Description</th>
               <th scope="col">Specialization options</th>
               <th scope="col">Actions</th>
            </tr>
         </thead>
         <tbody>
            {#if draft}
               <tr class="skill-catalog-draft">
                  <th scope="row">
                     <input aria-label="New skill name" placeholder="Skill name" bind:value={draft!.name} />
                  </th>
                  <td>
                     <select aria-label="Skill type" bind:value={draft!.type} onchange={() => (activeTab = draft!.type)}>
                        <option value="active">Active</option>
                        <option value="knowledge">Knowledge</option>
                        <option value="language">Language</option>
                     </select>
                  </td>
                  <td>
                     <select aria-label="Linked attribute" bind:value={draft!.attribute}>
                        {#each attributes as attribute}
                           <option value={attribute}>{attributeLabel(attribute)}</option>
                        {/each}
                     </select>
                  </td>
                  <td>
                     {#if draft!.type === "active"}
                        <select aria-label="Associated dice pool" bind:value={draft!.dicePool}>
                           {#each dicePools as pool}
                              <option value={pool}>{poolLabel(pool)}</option>
                           {/each}
                        </select>
                     {:else}
                        —
                     {/if}
                  </td>
                  <td>
                     {#if draft!.type === "active"}
                        <input aria-label="Skill group" bind:value={draft!.skillGroup} />
                     {:else}
                        —
                     {/if}
                  </td>
                  <td>
                     <textarea aria-label="Description" bind:value={draft!.description}></textarea>
                  </td>
                  <td>
                     <div class="skill-catalog-specializations">
                        {#each draft!.specializations as option (option)}
                           <span class="skill-catalog-specialization">
                              {option}
                              <button
                                 type="button"
                                 aria-label={`Remove specialization option ${option}`}
                                 onclick={() => (draft!.specializations = draft!.specializations.filter((entry) => entry !== option))}
                              ><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
                           </span>
                        {/each}
                        <form onsubmit={(event) => { event.preventDefault(); addDraftSpecialization(); }}>
                           <input aria-label="New specialization option" placeholder="Add option" bind:value={draft!.specInput} />
                           <button type="submit" aria-label="Add specialization option">+</button>
                        </form>
                     </div>
                  </td>
                  <td class="skill-catalog-draft-actions">
                     <button type="button" onclick={() => void saveDraft()} aria-label="Save new skill" title="Save">
                        <i class="fa-solid fa-check" aria-hidden="true"></i>
                     </button>
                     <button type="button" onclick={() => (draft = null)} aria-label="Discard new skill" title="Cancel">
                        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                     </button>
                  </td>
               </tr>
            {/if}
            {#key rev}
            {#each visibleEntries as item (item.id)}
               {@const category = categoryOf(item)}
               <tr>
                  <th scope="row">
                     <input aria-label="Skill name" value={item.name ?? ""} onchange={(event) => void save(item, "name", event.currentTarget.value)} />
                  </th>
                  <td>
                     <select
                        aria-label="Skill type"
                        value={category}
                        onchange={(event) => void save(item, "skillType", event.currentTarget.value)}
                     >
                        <option value="active">Active</option>
                        <option value="knowledge">Knowledge</option>
                        <option value="language">Language</option>
                     </select>
                  </td>
                  <td>
                     <select
                        aria-label="Linked attribute"
                        value={valueAt(item, linkedAttributePath(item))}
                        onchange={(event) => void save(item, linkedAttributePath(item), event.currentTarget.value)}
                     >
                        {#each attributes as attribute}
                           <option value={attribute}>{attributeLabel(attribute)}</option>
                        {/each}
                     </select>
                  </td>
                  <td>
                     {#if category === "active"}
                        <select
                           aria-label="Associated dice pool"
                           value={valueAt(item, "activeSkill.associatedDicePool")}
                           onchange={(event) => void save(item, "activeSkill.associatedDicePool", event.currentTarget.value)}
                        >
                           {#each dicePools as pool}
                              <option value={pool}>{poolLabel(pool)}</option>
                           {/each}
                        </select>
                     {:else}
                        —
                     {/if}
                  </td>
                  <td>
                     {#if category === "active"}
                        <input aria-label="Skill group" value={valueAt(item, "activeSkill.skillGroup")}
                           onchange={(event) => void save(item, "activeSkill.skillGroup", event.currentTarget.value.trim())} />
                     {:else}
                        —
                     {/if}
                  </td>
                  <td>
                     <textarea
                        aria-label="Description"
                        value={(item.system as Record<string, any>).description ?? ""}
                        onchange={(event) => void save(item, "description", event.currentTarget.value)}
                     ></textarea>
                  </td>
                  <td>
                     <div class="skill-catalog-specializations">
                        {#each specializationOptions(item) as option (option)}
                           <span class="skill-catalog-specialization">
                              {option}
                              <button
                                 type="button"
                                 aria-label={`Remove specialization option ${option}`}
                                 title={`Remove ${option}`}
                                 onclick={() => void removeSpecialization(item, option)}
                              ><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
                           </span>
                        {/each}
                        <form onsubmit={(event) => { event.preventDefault(); void addSpecialization(item); }}>
                           <input
                              aria-label="New specialization option"
                              placeholder="Add option"
                              bind:value={newSpecialization[item.id!]}
                           />
                           <button type="submit" aria-label="Add specialization option">+</button>
                        </form>
                     </div>
                  </td>
                  <td>
                     <button type="button" class="skill-catalog-delete" onclick={() => void deleteEntry(item)} aria-label={`Delete ${item.name ?? "skill"}`}>
                        <i class="fa-solid fa-trash" aria-hidden="true"></i>
                     </button>
                  </td>
               </tr>
            {:else}
               <tr><td colspan="8">No skill definitions yet.</td></tr>
            {/each}
            {/key}
         </tbody>
      </table>
   </div>
</section>
