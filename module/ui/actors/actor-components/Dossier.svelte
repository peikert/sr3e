<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../../services/utilities";
import type { IStoreManager } from "../../../utilities/IStoreManager";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import Foldout from "./Foldout.svelte";
import SectionSelectionMenu from "./SectionSelectionMenu.svelte";
import SkillsActive from "./skills/SkillsActive.svelte";
import SkillsKnowledge from "./skills/SkillsKnowledge.svelte";
import SkillsLanguage from "./skills/SkillsLanguage.svelte";
import GearTables from "./inventory/GearTables.svelte";
import RandomInventory from "./inventory/RandomInventory.svelte";
import Garage from "./Garage.svelte";
import Matrix from "./Matrix.svelte";
import Grimoire from "./Grimoire.svelte";
import Augmentations from "./Augmentations.svelte";
import ActiveEffectsViewer from "../../common-components/ActiveEffectsViewer.svelte";
import RatsRace from "./rats-race/RatsRace.svelte";
import { DOSSIER_TAB_FLAG, SHOWN_DOSSIER_TABS_FLAG, type DossierTab, isDossierTab, dossierTabForItem, canShowGrimoireTab, isDossierTabShown, isHideableDossierTab, toggleShownDossierTab } from "./dossierTabs";
import { isMetamagicItem } from "../../../services/spells/metamagic";

let { actor: _actor, section: sectionProp = "main" }: { actor: Actor; section?: "main" | "gear" } = $props();
const actor = untrack(() => _actor);
const section = untrack(() => sectionProp);
const GEAR_TABS = ["inventory", "gadgets", "garage", "ratsrace"];
const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;
const tabFlag = section === "gear" ? "gearDossierTab" : DOSSIER_TAB_FLAG;
const activeTabStore = storeManager.GetFlagStore<DossierTab>(actor, tabFlag, section === "gear" ? "inventory" : "active");
const magic = storeManager.GetSimpleStatROStore(actor, "attributes.magic");
const isBurnedOut = storeManager.GetRWStore<boolean>(actor, "attributes.isBurnedOut");
const isEditMode = storeManager.GetFlagStore<boolean>(actor, "isEditMode", false);
const shownTabsStore = storeManager.GetFlagStore<string[]>(actor, SHOWN_DOSSIER_TABS_FLAG, []);
storeManager.Subscribe(actor);
onDestroy(() => {
   Hooks.off("createItem", createHookId);
   Hooks.off("updateItem", updateHookId);
   Hooks.off("deleteItem", deleteHookId);
   storeManager.Unsubscribe(actor);
});

let skillItems = $state<any[]>([]);
let spellItems = $state<Item[]>([]);
let adeptPowerItems = $state<Item[]>([]);
let metamagicItems = $state<Item[]>([]);
let augmentationItems = $state<Item[]>([]);
let transactionItems = $state<Item[]>([]);
let magicItems = $state<Item[]>([]);
let cyberdeckItems = $state<Item[]>([]);
let matrixProgramItems = $state<Item[]>([]);

function rebuildDossierItems() {
   const items = [...((actor as any).items ?? [])];
   skillItems = items.filter((item: Record<string, unknown>) => item.type === "skill");
   spellItems = items
      .filter((item: Item) => item.type === "spell")
      .sort((a: Item, b: Item) => (a.name ?? "").localeCompare(b.name ?? ""));
   adeptPowerItems = items
      .filter((item: Item) => item.type === "adeptpower")
      .sort((a: Item, b: Item) => (a.name ?? "").localeCompare(b.name ?? ""));
   metamagicItems = items
      .filter(isMetamagicItem)
      .sort((a: Item, b: Item) => (a.name ?? "").localeCompare(b.name ?? ""));
   augmentationItems = items
      .filter((item: Item) => item.type === "augmentation")
      .sort((a: Item, b: Item) => (a.name ?? "").localeCompare(b.name ?? ""));
   transactionItems = items
      .filter((item: Item) => item.type === "transaction")
      .sort((a: Item, b: Item) => (a.name ?? "").localeCompare(b.name ?? ""));
   magicItems = items.filter((item: Item) => item.type === "magic");
   cyberdeckItems = items.filter((item: Item) => item.type === "cyberdeck");
   matrixProgramItems = items
      .filter((item: Item) => item.type === "matrixprogram")
      .sort((a: Item, b: Item) => (a.name ?? "").localeCompare(b.name ?? ""));
}
rebuildDossierItems();
function belongsToActor(item: any): boolean {
   return item.parent?.id === (actor as any).id || item.actor?.id === (actor as any).id;
}

const onItemChange = (item: any) => {
   if (!belongsToActor(item)) return;
   rebuildDossierItems();
};

const onItemCreate = (item: Item) => {
   onItemChange(item);
   if (!belongsToActor(item)) return;
   const tab = dossierTabForItem(item);
   if (tab === "grimoire" && !canShowGrimoireTab($magic, $isBurnedOut)) return;
   if (tab && isHideableDossierTab(tab) && !isDossierTabShown(tab, $shownTabsStore)) {
      $shownTabsStore = toggleShownDossierTab($shownTabsStore, tab, true);
   }
   if (tab && (section === "gear" ? GEAR_TABS.includes(tab) : !GEAR_TABS.includes(tab))) {
      $activeTabStore = tab;
   }
};

const createHookId = Hooks.on("createItem", onItemCreate);
const updateHookId = Hooks.on("updateItem", onItemChange);
const deleteHookId = Hooks.on("deleteItem", onItemChange);
function bySkillType(skillType: string) {
   return skillItems
      .filter((item: Record<string, unknown>) => (item.system as Record<string, unknown>)?.skillType === skillType)
      .sort((a: Record<string, unknown>, b: Record<string, unknown>) =>
         (a.name as string).localeCompare(b.name as string)
      );
}

const activeSkills = $derived(bySkillType("active"));
const knowledgeSkills = $derived(bySkillType("knowledge"));
const languageSkills = $derived(bySkillType("language"));
const isAwakened = $derived(canShowGrimoireTab($magic, $isBurnedOut));
const hasCyberdeck = $derived(cyberdeckItems.length > 0);
const hasMatrixTab = $derived(hasCyberdeck || matrixProgramItems.length > 0);
const hasAugmentationsTab = $derived(isDossierTabShown("augmentations", $shownTabsStore));
const hasGrimoireTab = $derived(isAwakened && isDossierTabShown("grimoire", $shownTabsStore));
const tabMenuOptions = $derived([
   ...(isAwakened ? [{ key: "grimoire", label: "Grimoire", checked: isDossierTabShown("grimoire", $shownTabsStore) }] : []),
   {
      key: "augmentations",
      label: localize(CONFIG.SR3E.INVENTORY.augmentations),
      checked: isDossierTabShown("augmentations", $shownTabsStore),
   },
]);

function toggleTabVisibility(key: string) {
   if (key !== "grimoire" && key !== "augmentations") return;
   $shownTabsStore = toggleShownDossierTab($shownTabsStore, key, !isDossierTabShown(key, $shownTabsStore));
}

$effect(() => {
   const isGearTab = GEAR_TABS.includes($activeTabStore);
   if (!isDossierTab($activeTabStore) || (section === "gear" ? !isGearTab : isGearTab)) {
      $activeTabStore = section === "gear" ? "inventory" : "active";
   }
   if (!hasGrimoireTab && $activeTabStore === "grimoire") $activeTabStore = "active";
   if (!hasMatrixTab && $activeTabStore === "matrix") $activeTabStore = "active";
   if (!hasAugmentationsTab && $activeTabStore === "augmentations") $activeTabStore = "active";
});
</script>

<Foldout label={section === "gear" ? localize(CONFIG.SR3E.CHARACTER_SHEET.gear) : "Dossier"} collapsible={false} hideHeader={section === "gear"}>
   {#snippet headerActions()}
      {#if section === "main" && $isEditMode}
         <SectionSelectionMenu
            label="Customize display"
            hint="Choose which optional tabs are shown in the dossier."
            options={tabMenuOptions}
            onToggle={toggleTabVisibility}
         />
      {/if}
   {/snippet}
   <div class="skills-component" class:gear-section={section === "gear"}>
      <div class="skills-register">
         {#if section === "main"}
         <button
            type="button"
            class="skills-register-tab"
            class:active={$activeTabStore === "active"}
            onclick={() => ($activeTabStore = "active")}
         ><span>Active</span></button>
         <button
            type="button"
            class="skills-register-tab"
            class:active={$activeTabStore === "knowledge"}
            onclick={() => ($activeTabStore = "knowledge")}
         ><span>Knowledge</span></button>
         <button
            type="button"
            class="skills-register-tab"
            class:active={$activeTabStore === "language"}
            onclick={() => ($activeTabStore = "language")}
         ><span>Language</span></button>
         {#if hasGrimoireTab}
            <button
               type="button"
               class="skills-register-tab"
               class:active={$activeTabStore === "grimoire"}
               onclick={() => ($activeTabStore = "grimoire")}
            ><span>Grimoire</span></button>
         {/if}
         {#if hasMatrixTab}
            <button
               type="button"
               class="skills-register-tab"
               class:active={$activeTabStore === "matrix"}
               onclick={() => ($activeTabStore = "matrix")}
            ><span>{localize(CONFIG.SR3E.INVENTORY.matrix)}</span></button>
         {/if}
         {#if hasAugmentationsTab}
            <button
               type="button"
               class="skills-register-tab"
               class:active={$activeTabStore === "augmentations"}
               onclick={() => ($activeTabStore = "augmentations")}
            ><span>{localize(CONFIG.SR3E.INVENTORY.augmentations)}</span></button>
         {/if}
         <button
            type="button"
            class="skills-register-tab"
            class:active={$activeTabStore === "effects"}
            onclick={() => ($activeTabStore = "effects")}
         ><span>{localize(CONFIG.SR3E.INVENTORY.effects)}</span></button>
         {:else}
            <button type="button" class="skills-register-tab" class:active={$activeTabStore === "inventory"}
               onclick={() => ($activeTabStore = "inventory")}><span>{localize(CONFIG.SR3E.INVENTORY.inventory)}</span></button>
            <button type="button" class="skills-register-tab" class:active={$activeTabStore === "gadgets"}
               onclick={() => ($activeTabStore = "gadgets")}><span>{localize(CONFIG.SR3E.ITEM_TYPES.gadget)}</span></button>
            <button type="button" class="skills-register-tab" class:active={$activeTabStore === "garage"}
               onclick={() => ($activeTabStore = "garage")}><span>{localize(CONFIG.SR3E.INVENTORY.garage)}</span></button>
            <button type="button" class="skills-register-tab" class:active={$activeTabStore === "ratsrace"}
               onclick={() => ($activeTabStore = "ratsrace")}><span>Rat's Race</span></button>
         {/if}
      </div>
      <div class="skills-content">
         <div class="skills-content-inner">
            {#if $activeTabStore === "active"}
               <SkillsActive {actor} skills={activeSkills} />
            {:else if $activeTabStore === "knowledge"}
               <SkillsKnowledge {actor} skills={knowledgeSkills} />
            {:else if $activeTabStore === "language"}
               <SkillsLanguage {actor} skills={languageSkills} />
            {:else if $activeTabStore === "grimoire" && hasGrimoireTab}
               {#key `${magicItems[0]?.id ?? ""}:${magicItems[0]?.system?.awakened?.archetype ?? ""}`}
                  <Grimoire {actor} items={[...spellItems, ...adeptPowerItems, ...metamagicItems]} />
               {/key}
            {:else if section === "gear" && $activeTabStore === "inventory"}
               <RandomInventory {actor} />
               <GearTables {actor} categoryKeys={["weapon", "ammunition", "wearable", "focus", "tech"]} showWeight />
            {:else if section === "gear" && $activeTabStore === "gadgets"}
               <GearTables {actor} categoryKeys={["gadget"]} emptyText="No gadgets yet." />
            {:else if section === "gear" && $activeTabStore === "garage"}
               <Garage {actor} />
            {:else if $activeTabStore === "matrix" && hasMatrixTab}
               <Matrix {actor} cyberdecks={cyberdeckItems} programs={matrixProgramItems} />
            {:else if $activeTabStore === "augmentations" && hasAugmentationsTab}
               <Augmentations {actor} items={augmentationItems} />
            {:else if $activeTabStore === "effects"}
               <ActiveEffectsViewer document={actor} />
            {:else if section === "gear" && $activeTabStore === "ratsrace"}
               <RatsRace {actor} transactions={transactionItems} />
            {/if}
         </div>
      </div>
   </div>
</Foldout>
