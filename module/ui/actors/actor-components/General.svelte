<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { derived, type Readable } from "svelte/store";
import { localize } from "../../../services/utilities";
import { KarmaPoolBurnService } from "../../../services/karma/KarmaPoolBurnService";
import {
   DEFAULT_KARMA_FACTOR,
   karmaPoolCeiling,
   resolveBurnedKarma,
} from "../../../services/karma/karmaPoolMath";
import type { IStoreManager } from "../../../utilities/IStoreManager";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import StatCard from "./StatCard.svelte";
import Foldout from "./Foldout.svelte";
import SectionSelectionMenu from "./SectionSelectionMenu.svelte";
import { FLAGS } from "../../../constants/flags";

let { actor: _actor }: { actor: Actor } = $props();
const actor = untrack(() => _actor);
const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;
const localization = $derived(CONFIG.SR3E.GENERAL);
const modal = $derived(CONFIG.SR3E.MODAL);
let metatype = $state<Item | null>(null);

storeManager.Subscribe(actor);

const karmaPool = storeManager.GetSimpleStatROStore(actor, "karma.karmaPool");
const karmaPoolValue = storeManager.GetRWStore<number>(actor, "karma.karmaPool.value");
const goodKarmaStore = storeManager.GetRWStore<number>(actor, "karma.goodKarma");
const lifetimeKarma = storeManager.GetRWStore<number>(actor, "karma.lifetimeKarma");
const walking = storeManager.GetSimpleStatROStore(actor, "movement.walking");
const walkingValue = storeManager.GetRWStore<number>(actor, "movement.walking.value");
const running = storeManager.GetSimpleStatROStore(actor, "movement.running");
const runningValue = storeManager.GetRWStore<number>(actor, "movement.running.value");
const quicknessStore = storeManager.GetSimpleStatROStore(actor, "attributes.quickness");
const essenceValue = storeManager.GetSimpleStatROStore(actor, "attributes.essence");
const bioIndex = storeManager.GetSimpleStatROStore(actor, "attributes.essence.bioIndex");
const initiationGrade = storeManager.GetSimpleStatROStore(actor, "attributes.initiationGrade");
const initiationGradeValue = storeManager.GetRWStore<number>(actor, "attributes.initiationGrade.value");
const hiddenGeneralStore = storeManager.GetFlagStore<unknown>(actor, FLAGS.ACTOR.HIDDEN_GENERAL, undefined);
const isEditMode = storeManager.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_EDIT_MODE, false);
const creatureCategory = storeManager.GetRWStore<string>(actor, "creature.category");
const generalKeys = [
   "karmaPool",
   "karmaTotal",
   "burnedKarma",
   "goodKarma",
   "walking",
   "running",
   "essence",
   "bioIndex",
   "initiateGrade",
] as const;
const defaultHiddenGeneralKeys: (typeof generalKeys[number])[] = ["walking", "running"];
const hiddenGeneralKeys = $derived(
   Array.isArray($hiddenGeneralStore)
      ? generalKeys.filter((key) => $hiddenGeneralStore.includes(key))
      : ($creatureCategory ?? "metahuman") === "metahuman"
         ? generalKeys.filter((key) => defaultHiddenGeneralKeys.includes(key))
         : [],
);
const generalMenuOptions = $derived(generalKeys.map((key) => ({
   key,
   label: localize(localization[key]),
   checked: !hiddenGeneralKeys.includes(key),
})));
const isShoppingState = storeManager.GetFlagStore<boolean>(actor, "isShoppingState", false);
const shoppingKarmaSession = storeManager.GetShallowStore<any>(
   actor,
   "shoppingKarmaSession",
   { active: false, stagedSpent: 0, attrSnapshot: {} },
);
const skillKarmaRegistry = storeManager.GetShallowStore<Record<string, { stagedSpent: number }>>(
   actor,
   "skillKarmaRegistry",
   {},
);
const attributePreview = storeManager.GetShallowStore<any>(
   actor,
   "shoppingAttributePreview",
   { active: false, values: {} },
);

const goodKarmaDisplay: Readable<number> = derived(
   [isShoppingState, shoppingKarmaSession, skillKarmaRegistry, goodKarmaStore],
   ([$shopping, $session, $registry, $good]) => {
      if (!$shopping) return $good ?? 0;
      const attrSpend = $session?.active ? ($session.stagedSpent ?? 0) : 0;
      const skillSpend = Object.values($registry ?? {}).reduce((sum, value) => sum + value.stagedSpent, 0);
      return ($good ?? 0) - attrSpend - skillSpend;
   },
);

type EditableGeneralValue = "karmaTotal" | "burnedKarma" | "goodKarma" | "initiateGrade";

const burnedKarmaStore = storeManager.GetRWStore<number | null>(actor, "karma.burnedKarma");
const karmaPoolCeilingStore = storeManager.GetRWStore<number>(actor, "karma.karmaPoolCeiling");
const miraculousSurvival = storeManager.GetFlagStore<boolean>(actor, "miraculousSurvival", false);
const karmaFactor = $derived(
   typeof metatype?.system?.karma?.factor === "number" ? metatype.system.karma.factor : DEFAULT_KARMA_FACTOR,
);
const burnedKarmaDisplay = $derived(
   resolveBurnedKarma(
      { lifetimeKarma: $lifetimeKarma, karmaPoolCeiling: $karmaPoolCeilingStore, burnedKarma: $burnedKarmaStore },
      karmaFactor,
   ),
);

async function saveGeneralValue(field: EditableGeneralValue, event: Event): Promise<void> {
   const input = event.currentTarget as HTMLInputElement;
   if (!input.checkValidity()) {
      input.reportValidity();
      return;
   }
   const value = input.valueAsNumber;
   if (!Number.isFinite(value) || value < 0) return;

   const integerFields: EditableGeneralValue[] = ["karmaTotal", "burnedKarma", "goodKarma", "initiateGrade"];
   const normalizedValue = integerFields.includes(field) ? Math.floor(value) : Math.round(value * 10) / 10;
   const resetsMiraculousSurvival =
      field === "burnedKarma" && normalizedValue === 0 && ($miraculousSurvival || burnedKarmaDisplay > 0);
   const marksMiraculousSurvivalUsed =
      field === "burnedKarma" && normalizedValue > 0 && (!$miraculousSurvival || normalizedValue !== burnedKarmaDisplay);
   if (resetsMiraculousSurvival || marksMiraculousSurvivalUsed) {
      const health = CONFIG.SR3E.HEALTH;
      const confirmed = await foundry.applications.api.DialogV2.confirm({
         window: { title: localize(health?.miraculousSurvival) },
         content: `<p>${localize(resetsMiraculousSurvival
            ? health?.miraculousSurvivalResetConfirm
            : health?.burnKarmaEditConfirm)}</p>`,
      });
      if (!confirmed) {
         input.value = String(burnedKarmaDisplay);
         return;
      }
   }

   const paths: Record<EditableGeneralValue, string> = {
      karmaTotal: "system.karma.lifetimeKarma",
      burnedKarma: "system.karma.burnedKarma",
      goodKarma: "system.karma.goodKarma",
      initiateGrade: "system.attributes.initiationGrade.value",
   };
   const update: Record<string, number | boolean> = { [paths[field]]: normalizedValue };
   if (resetsMiraculousSurvival) update["flags.sr3e.miraculousSurvival"] = false;
   if (marksMiraculousSurvivalUsed) update["flags.sr3e.miraculousSurvival"] = true;
   if (field === "karmaTotal" || field === "burnedKarma") {
      const lifetime = field === "karmaTotal" ? normalizedValue : ($lifetimeKarma ?? 0);
      const burned = field === "burnedKarma" ? normalizedValue : burnedKarmaDisplay;
      if (field === "karmaTotal") update["system.karma.burnedKarma"] = burned;
      const newPoolCeiling = karmaPoolCeiling(lifetime, karmaFactor, burned);
      update["system.karma.karmaPoolCeiling"] = newPoolCeiling;
      if (field === "karmaTotal") {
         update["system.karma.karmaPool.value"] = newPoolCeiling;
      } else {
         const restoredPool = ($karmaPoolValue ?? 0) + burnedKarmaDisplay - normalizedValue;
         update["system.karma.karmaPool.value"] = Math.max(0, restoredPool);
      }
   }

   try {
      await actor.update(update, { render: false });
      if (resetsMiraculousSurvival) miraculousSurvival.set(false);
      if (marksMiraculousSurvivalUsed) miraculousSurvival.set(true);
   } catch (error) {
      console.error(`SR3E | Could not update ${field} for "${actor.name}"`, error);
      ui.notifications.error(`Could not update ${field} for "${actor.name}". See the console for details.`);
   }
}

async function toggleGeneralVisibility(key: string): Promise<void> {
   if (!generalKeys.some((generalKey) => generalKey === key)) return;
   const nextHiddenGeneral = hiddenGeneralKeys.includes(key as typeof generalKeys[number])
      ? hiddenGeneralKeys.filter((generalKey) => generalKey !== key)
      : [...hiddenGeneralKeys, key as typeof generalKeys[number]];
   try {
      await actor.update({ [`flags.sr3e.${FLAGS.ACTOR.HIDDEN_GENERAL}`]: nextHiddenGeneral });
      hiddenGeneralStore.set(nextHiddenGeneral);
   } catch (error) {
      console.error(`SR3E | Could not change general stat visibility for "${actor.name}"`, error);
      ui.notifications.error(`Could not change general stat visibility for "${actor.name}". See the console for details.`);
   }
}

async function handleUseKarmaPool(): Promise<void> {
   const result = await (foundry.applications.api.DialogV2 as any).wait({
      window: { title: localize(CONFIG.SR3E.KARMA.useKarmaPool) },
      content: `<p>${localize(CONFIG.SR3E.KARMA.useKarmaPoolConfirm)}</p>`,
      buttons: [
         { action: "spend", label: localize(CONFIG.SR3E.KARMA.spendKarmaPool), default: true },
         { action: "burn", label: localize(CONFIG.SR3E.KARMA.burnKarmaPool) },
         { action: "cancel", label: localize(modal.cancel) },
      ],
      rejectClose: false,
   });
   if (result === "spend") KarmaPoolBurnService.Instance().spend(actor);
   else if (result === "burn") KarmaPoolBurnService.Instance().burn(actor);
}

function rebuildMetatype(): void {
   metatype = [...((actor as any).items ?? [])].find((item: Item) => item.type === "metatype") ?? null;
}

function onItemChange(item: any): void {
   if (item.parent?.id !== (actor as any).id && item.actor?.id !== (actor as any).id) return;
   rebuildMetatype();
}

async function saveMovement(field: "walking" | "running", event: Event): Promise<void> {
   const input = event.currentTarget as HTMLInputElement;
   if (!$isEditMode || ($creatureCategory ?? "metahuman") === "metahuman") return;
   if (!input.checkValidity()) {
      input.reportValidity();
      return;
   }
   try {
      await actor.update({ [`system.movement.${field}.value`]: input.valueAsNumber }, { render: false });
   } catch (error) {
      console.error(`SR3E | Could not update movement ${field}`, error);
      ui.notifications.error(localize(CONFIG.SR3E.PROFILE.creatureSaveError));
      input.value = String(field === "walking" ? $walkingValue : $runningValue);
   }
}

rebuildMetatype();
const createHookId = Hooks.on("createItem", onItemChange);
const updateHookId = Hooks.on("updateItem", onItemChange);
const deleteHookId = Hooks.on("deleteItem", onItemChange);

$effect(() => {
   if (($creatureCategory ?? "metahuman") !== "metahuman") return;
   if (!metatype) return;
   const runningMod = metatype.system?.movement?.factor ?? 3;
   const quickness = $quicknessStore ?? 0;
   const quicknessPreview = $isShoppingState
      ? ($attributePreview?.values?.quickness ?? quickness)
      : quickness;
   walkingValue.set(quicknessPreview);
   runningValue.set(Math.floor(quicknessPreview * runningMod));
});

onDestroy(() => {
   Hooks.off("createItem", createHookId);
   Hooks.off("updateItem", updateHookId);
   Hooks.off("deleteItem", deleteHookId);
   storeManager.Unsubscribe(actor);
});
</script>

<Foldout label={localize(localization.general)} collapsible={false}>
   {#snippet headerActions()}
      {#if $isEditMode}
         <SectionSelectionMenu
            label={localize(localization.customizeDisplay)}
            hint={localize(localization.generalVisibilityHint)}
            options={generalMenuOptions}
            onToggle={(key) => void toggleGeneralVisibility(key)}
         />
      {/if}
   {/snippet}
   <div class="stat-card-grid">
      {#if !hiddenGeneralKeys.includes("karmaPool")}
      <StatCard label={localize(localization.karmaPool)} description={localize(CONFIG.SR3E.DICE_POOLS.karmaDescription)} onclick={($karmaPoolValue ?? 0) > 0 ? () => { void handleUseKarmaPool(); } : undefined}>
         <span class="attribute-value">{$karmaPool ?? 0}</span>
      </StatCard>
      {/if}
      {#if !hiddenGeneralKeys.includes("karmaTotal")}
      <StatCard label={localize(localization.karmaTotal)}>
         {#if $isEditMode}
            <input class="attribute-value general-stat-input" type="number" min="0" step="1"
               value={$lifetimeKarma ?? 0} aria-label={localize(localization.karmaTotal)}
               onclick={(event) => event.stopPropagation()}
               onchange={(event) => void saveGeneralValue("karmaTotal", event)} />
         {:else}
            <span class="attribute-value">{$lifetimeKarma ?? 0}</span>
         {/if}
      </StatCard>
      {/if}
      {#if !hiddenGeneralKeys.includes("burnedKarma")}
      <StatCard label={localize(localization.burnedKarma)}>
         {#if $isEditMode}
            <input class="attribute-value general-stat-input" type="number" min="0" step="1"
               value={burnedKarmaDisplay} aria-label={localize(localization.burnedKarma)}
               onclick={(event) => event.stopPropagation()}
               onchange={(event) => void saveGeneralValue("burnedKarma", event)} />
         {:else}
            <span class="attribute-value">{burnedKarmaDisplay}</span>
         {/if}
      </StatCard>
      {/if}
      {#if !hiddenGeneralKeys.includes("goodKarma")}
      <StatCard label={localize(localization.goodKarma)}>
         {#if $isEditMode}
            <input class="attribute-value general-stat-input" type="number" min="0" step="1"
               value={$goodKarmaStore ?? 0} aria-label={localize(localization.goodKarma)}
               onclick={(event) => event.stopPropagation()}
               onchange={(event) => void saveGeneralValue("goodKarma", event)} />
         {:else}
            <span class="attribute-value">{$goodKarmaDisplay ?? 0}</span>
         {/if}
      </StatCard>
      {/if}
      {#if !hiddenGeneralKeys.includes("walking") || !hiddenGeneralKeys.includes("running")}
      <div class="stat-card-grid general-movement-cards">
         {#if !hiddenGeneralKeys.includes("walking")}
         <StatCard label={localize(localization.walking)}>
            {#if $isEditMode && ($creatureCategory ?? "metahuman") !== "metahuman"}
            <input class="attribute-value general-stat-input" type="number" min="0" step="1" required
               value={$walkingValue ?? 0} aria-label={localize(localization.walking)}
               onchange={(event) => void saveMovement("walking", event)} />
            {:else}
            <span class="attribute-value">{$walking ?? 0}</span>
            {/if}
         </StatCard>
         {/if}
         {#if !hiddenGeneralKeys.includes("running")}
         <StatCard label={localize(localization.running)}>
            {#if $isEditMode && ($creatureCategory ?? "metahuman") !== "metahuman"}
            <input class="attribute-value general-stat-input" type="number" min="0" step="1" required
               value={$runningValue ?? 0} aria-label={localize(localization.running)}
               onchange={(event) => void saveMovement("running", event)} />
            {:else}
            <span class="attribute-value">{$running ?? 0}</span>
            {/if}
         </StatCard>
         {/if}
      </div>
      {/if}
      {#if !hiddenGeneralKeys.includes("essence")}
      <StatCard label={localize(localization.essence)}>
         <span class="attribute-value">{($essenceValue ?? 6).toFixed(1)}</span>
      </StatCard>
      {/if}
      {#if !hiddenGeneralKeys.includes("bioIndex")}
      <StatCard label={localize(localization.bioIndex)}>
         <span class="attribute-value">{($bioIndex ?? 0).toFixed(1)}</span>
      </StatCard>
      {/if}
      {#if !hiddenGeneralKeys.includes("initiateGrade")}
      <StatCard label={localize(localization.initiateGrade)}>
         {#if $isEditMode}
            <input class="attribute-value general-stat-input" type="number" min="0" step="1"
               value={$initiationGradeValue ?? 0} aria-label={localize(localization.initiateGrade)}
               onclick={(event) => event.stopPropagation()}
               onchange={(event) => void saveGeneralValue("initiateGrade", event)} />
         {:else}
            <span class="attribute-value">{$initiationGrade ?? 0}</span>
         {/if}
      </StatCard>
      {/if}
   </div>
</Foldout>
