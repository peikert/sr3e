<script lang="ts">
import type { IStoreManager } from "../../../utilities/IStoreManager";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import { FLAGS } from "../../../constants/flags";
import { AttributeSpendingService } from "../../../services/character-creation/AttributeSpendingService";
import { KarmaSpendingService } from "../../../services/karma/KarmaSpendingService";
import type SR3EActor from "../../../documents/SR3EActor";
import { buildAttributeSetup } from "../../../services/combat/procedures/simpleSetups";
import { openComposer } from "../../../services/combat/procedures/composerService.svelte";
import { executeProcedure } from "../../../services/combat/orchestration/executeProcedure";
import { claimPendingResponse } from "../../../services/combat/engine/responseInterceptor";
import { submitContestResponse } from "../../../services/combat/engine/contestCoordinator";
import type { RollSnapshot } from "../../../services/combat/engine/types";
import type { ProcedureSetup } from "../../../services/combat/procedures/simpleSetups";
import { resolveInitiativeFormula } from "../../../services/effects/matrixInitiativeFormula";
import FieldLabel from "../../common-components/FieldLabel.svelte";

interface Props {
   actor: SR3EActor;
   attributeKey: string;
   label: string;
   readOnly?: boolean;
   scalarValue?: boolean;
}

import { untrack } from "svelte";
let {
   actor: _actor,
   attributeKey: _attributeKey,
   label,
   readOnly: readOnlyProp = false,
   scalarValue: scalarValueProp = false,
}: Props = $props();
const actor = untrack(() => _actor);
const attributeKey = untrack(() => _attributeKey);
const readOnly = untrack(() => readOnlyProp);
const scalarValue = untrack(() => scalarValueProp);
const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;
const attributeValueStore = storeManager.GetRWStore<number>(
   actor,
   `attributes.${attributeKey}${scalarValue ? "" : ".value"}`,
);
const attributeTotalStore = scalarValue
   ? attributeValueStore
   : storeManager.GetSimpleStatROStore(actor, `attributes.${attributeKey}`);
const isCharacterCreation = storeManager.GetFlagStore(actor, FLAGS.ACTOR.IS_CHARACTER_CREATION, false);
const attributeLocked = storeManager.GetFlagStore(actor, FLAGS.ACTOR.ATTRIBUTE_ASSIGNMENT_LOCKED, false);
const isShoppingState = storeManager.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_SHOPPING_STATE, false);
const isEditMode = storeManager.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_EDIT_MODE, false);
const creatureCategory = storeManager.GetRWStore<string>(actor, "creature.category");
const creationPointsStore = storeManager.GetRWStore<number>(actor, "creation.attributePoints");
const attrKarmaSession = storeManager.GetShallowStore<{ active: boolean; attrSnapshot: Record<string, number>; stagedDeltas: Record<string, number> }>(
    actor, "shoppingKarmaSession", { active: false, attrSnapshot: {}, stagedDeltas: {} }
);
const spendingService = AttributeSpendingService.Instance();
const isDerivedAttribute = $derived(
   (attributeKey === "reaction" && ($creatureCategory ?? "metahuman") === "metahuman") ||
   attributeKey === "essence" ||
   attributeKey === "essence.bioIndex" ||
   (attributeKey === "magic" && ($creatureCategory ?? "metahuman") === "metahuman") ||
   (attributeKey === "initiative" && ($creatureCategory ?? "metahuman") === "metahuman")
);
const canRoll = !readOnly && attributeKey !== "essence" && attributeKey !== "essence.bioIndex";
const isKarmaMode = $derived($isShoppingState && !$isCharacterCreation && !$isEditMode);
const rawDisplayValue = $derived(
    scalarValue
        ? $attributeTotalStore
        : isKarmaMode && $attrKarmaSession?.active
        ? ($attrKarmaSession.attrSnapshot[attributeKey] ?? $attributeValueStore) + ($attrKarmaSession.stagedDeltas?.[attributeKey] ?? 0)
        : $attributeTotalStore
);
// Essence is the one attribute expressed to a decimal place (see EssenceStat)
// — summing its .value and .mod as floats can land on e.g. 5.699999999999999.
const reactionTotalStore = storeManager.GetSimpleStatROStore(actor, "attributes.reaction");
const displayValue = $derived.by(() => {
    if (attributeKey === "initiative") {
        $attributeTotalStore;
        $reactionTotalStore;
        const { dice, base } = resolveInitiativeFormula(actor as never);
        return `${dice}D6+${base}`;
    }
    return attributeKey === "essence" ? rawDisplayValue.toFixed(1) : rawDisplayValue;
});
const showChevrons = $derived(!readOnly && !isDerivedAttribute && $isEditMode);
function canIncrease(): boolean {
   if (!actor) return false;
   if ($isEditMode) return !isDerivedAttribute;
   $attrKarmaSession; // reactive dep — session changes drive re-eval in karma mode
   $attributeValueStore;
   if (isKarmaMode) {
      return KarmaSpendingService.Instance().canStageAttrIncrement(actor, attributeKey);
   }
   $creationPointsStore;
   return spendingService.canIncreaseAttribute(actor, attributeKey);
}

function canDecrease(): boolean {
   if (!actor) return false;
   if ($isEditMode) return !isDerivedAttribute && $attributeValueStore > minimumEditableValue();
   $attrKarmaSession; // reactive dep
   $attributeValueStore;
   if (isKarmaMode) {
      return KarmaSpendingService.Instance().canStageAttrDecrement(actor, attributeKey);
   }
   return spendingService.canDecreaseAttribute(actor, attributeKey);
}
function minimumEditableValue(): number {
   return ($creatureCategory ?? "metahuman") !== "metahuman" && (attributeKey === "magic" || attributeKey === "reaction") ? 0 : 1;
}
function increaseAttribute(): void {
   if (!actor) return;
   if ($isEditMode) {
      attributeValueStore.set($attributeValueStore + 1);
      return;
   }
   if (isKarmaMode) {
      if (!KarmaSpendingService.Instance().canStageAttrIncrement(actor, attributeKey)) return;
      KarmaSpendingService.Instance().stageAttrIncrement(actor, attributeKey);
      return;
   }
   spendingService.increaseAttribute(actor, attributeKey);
}

function onRollClick(e: MouseEvent): void {
    if ($isEditMode || !canRoll) return;
    if (attributeKey === "initiative") {
        void actor.rollInitiative();
        return;
    }
    const setup = buildAttributeSetup(actor, attributeKey, label);
    const actorId = (actor as unknown as { id?: string }).id ?? "";
    const pendingContest = claimPendingResponse(actorId);
    if (pendingContest) {
        const responseSetup: ProcedureSetup = { ...setup, selfPublish: false, defenseHint: null, commitFn: async (roll: unknown) => { submitContestResponse(pendingContest, roll as RollSnapshot); } };
        openComposer(responseSetup, actor);
        return;
    }
    // Plain click opens the composer so the target number and modifiers can be set;
    // Ctrl-click rolls immediately with the default target number.
    if (e.ctrlKey || e.metaKey) {
        void executeProcedure(setup, actor as never);
    } else {
        openComposer(setup, actor);
    }
}

function decreaseAttribute(): void {
   if (!actor) return;
   if ($isEditMode) {
      if ($attributeValueStore <= minimumEditableValue()) return;
      attributeValueStore.set($attributeValueStore - 1);
      return;
   }
   if (isKarmaMode) {
      if (!KarmaSpendingService.Instance().canStageAttrDecrement(actor, attributeKey)) return;
      KarmaSpendingService.Instance().stageAttrDecrement(actor, attributeKey);
      return;
   }
   spendingService.decreaseAttribute(actor, attributeKey);
}
</script>

<div class="attribute-card">
   <div class="attribute-card-shadow"></div>
   <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
   <div
      class="attribute-card-outline{canRoll && !$isEditMode ? ' rollable' : ''}"
      role={canRoll && !$isEditMode ? 'button' : undefined}
      tabindex={canRoll && !$isEditMode ? 0 : undefined}
      onclick={(e) => onRollClick(e)}
      onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && onRollClick(new MouseEvent('click'))}
   >
      <div class="attribute-card-displayarea"></div>
      <FieldLabel {label} className="attribute-label" />
      <div class="attribute-value-row">
         {#if showChevrons}
            <button
               type="button"
               class="attr-chevron attr-chevron-down"
               disabled={!canDecrease()}
               onclick={(e) => { e.stopPropagation(); decreaseAttribute(); }}
               title="Decrease {attributeKey}"
               aria-label="Decrease {attributeKey}"
            >
               <i class="fa-solid fa-circle-chevron-down"></i>
            </button>
         {/if}
         <span class="attribute-value">{displayValue}</span>
         {#if showChevrons}
            <button
               type="button"
               class="attr-chevron attr-chevron-up"
               disabled={!canIncrease()}
               onclick={(e) => { e.stopPropagation(); increaseAttribute(); }}
               title="Increase {attributeKey}"
               aria-label="Increase {attributeKey}"
            >
               <i class="fa-solid fa-circle-chevron-up"></i>
            </button>
         {/if}
      </div>
   </div>
</div>
