<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../../services/utilities";
import type { IStoreManager } from "../../../utilities/IStoreManager";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import { ElectroCardiogramService } from "../../../services/health/ElectroCardiogramService";
import { calculateHealthPenalty } from "../../../services/health/healthPenalty";
import { disableEcgStore } from "../../../services/settings/healthAnimationRuntime";
import { KarmaPoolBurnService } from "../../../services/karma/KarmaPoolBurnService";
import type SR3EActor from "../../../documents/SR3EActor";
import StatCard from "./StatCard.svelte";

let { actor: _actor }: { actor: SR3EActor } = $props();
   const actor = untrack(() => _actor);
const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;

storeManager.Subscribe(actor);
const stun = storeManager.GetRWStore<number>(actor, "health.stun.value");
const physical = storeManager.GetRWStore<number>(actor, "health.physical.value");
const penalty = storeManager.GetRWStore<number>(actor, "health.penalty.value");
const overflow = storeManager.GetRWStore<number>(actor, "health.overflow.value");
const body = storeManager.GetRWStore<number>(actor, "attributes.body.value");
const miraculousSurvival = storeManager.GetFlagStore<boolean>(actor, "miraculousSurvival", false);

let ecgCanvas = $state<HTMLCanvasElement | null>(null);
let ecgPointCanvas = $state<HTMLCanvasElement | null>(null);
let ecgContainer = $state<HTMLElement | null>(null);
let ecgService = $state<ElectroCardiogramService | null>(null);

const stunBoxes = $derived(Array.from({ length: 10 }, (_, i) => i < $stun));
const physicalBoxes = $derived(Array.from({ length: 10 }, (_, i) => i < $physical));
const isDead = $derived($overflow > $body);

const localization = $derived(CONFIG.SR3E.HEALTH);
const severityLabels = ["light", "medium", "serious", "deadly"];
const severityAbbreviations = ["L", "M", "S", "D"];
const severityIndices = [0, 2, 5, 9];

function severityForDamageIndex(index: number): string {
   if (index >= severityIndices[3]!) return severityLabels[3]!;
   if (index >= severityIndices[2]!) return severityLabels[2]!;
   if (index >= severityIndices[1]!) return severityLabels[1]!;
   return severityLabels[0]!;
}

$effect(() => {
   if ($disableEcgStore) {
      ecgService?.destroy();
      ecgService = null;
      return;
   }
   if (ecgCanvas && ecgPointCanvas && ecgContainer && !ecgService) {
      ecgService = new ElectroCardiogramService(
         ecgCanvas,
         ecgPointCanvas,
         ecgContainer
      );
   }
});
$effect(() => {
   if (!ecgService) return;

   if (isDead) {
      ecgService.flatline();
   } else {
      ecgService.resume();
   }
});
$effect(() => {
   if ($overflow > 0) {
      if ($stun < 10) stun.set(10);
      if ($physical < 10) physical.set(10);
   }
});
$effect(() => {
   const calculatedPenalty = ecgService
      ? ecgService.calculatePenalty($stun, $physical, $overflow, $body)
      : calculateHealthPenalty($stun, $physical);
   penalty.set(calculatedPenalty);
});
onDestroy(() => {
   storeManager.Unsubscribe(actor);
   ecgService?.destroy();
});

function toggle(localIndex: number, isStun: boolean, willBeChecked: boolean) {
   const newValue = willBeChecked ? localIndex + 1 : localIndex;
   if (isStun) {
      stun.set(newValue);
   } else {
      physical.set(newValue);
   }
}

function incrementOverflow() {
   overflow.set(Math.min($overflow + 1, 10));
}

function decrementOverflow() {
   overflow.set(Math.max($overflow - 1, 0));
}

async function revive() {
   const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: localize(localization?.reviveConfirm) },
      content: `<p>${localize(localization?.miraculousSurvivalConfirm)}</p>`,
   });
   if (!confirmed) return;

   KarmaPoolBurnService.Instance().burnAll(actor);
   overflow.set(0);
   miraculousSurvival.set(true);
}

function handleButtonKeypress(e: KeyboardEvent, fn: () => void) {
   if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fn();
   }
}
</script>

{#if !$disableEcgStore}
   <div bind:this={ecgContainer} class="ecg-container">
      <div class="ecg-viewport">
         <canvas bind:this={ecgCanvas} id="ecg-canvas" class="ecg-animation"></canvas>
         <canvas bind:this={ecgPointCanvas} id="ecg-point-canvas"></canvas>
         <div class="left-gradient"></div>
         <div class="right-gradient"></div>
      </div>
   </div>
{/if}

   <div class="condition-monitor">
      <div class="condition-meter">
         <div class="stun-damage">
            <h3 class="no-margin checkbox-label">{localize(localization?.stun)}</h3>
            {#each stunBoxes as checked, i}
               <div class="damage-input" style={`grid-column: ${i + 2}; grid-row: 2;`}>
                  <input
                     class={`checkbox severity-${severityForDamageIndex(i)}`}
                     type="checkbox"
                     id={`healthBox${i + 1}`}
                     {checked}
                     onchange={(e) => toggle(i, true, (e.target as HTMLInputElement).checked)}
                  />
                  {#if severityIndices.includes(i)}
                     {@const severity = severityLabels[severityIndices.indexOf(i)]}
                     <h3 class={`no-margin checkbox-label damage-description severity-${severity}`}
                        title={localize(localization?.[severity as keyof typeof localization] || "")}>
                        {severityAbbreviations[severityIndices.indexOf(i)]}
                     </h3>
                  {/if}
               </div>
            {/each}
         </div>
         <div class="physical-damage">
            <h3 class="no-margin checkbox-label">{localize(localization?.physical)}</h3>
            {#each physicalBoxes as checked, i}
               <div class="damage-input" style={`grid-column: ${i + 2}; grid-row: 2;`}>
                  <input
                     class={`checkbox severity-${severityForDamageIndex(i)}`}
                     type="checkbox"
                     id={`healthBox${i + 11}`}
                     {checked}
                     onchange={(e) => toggle(i, false, (e.target as HTMLInputElement).checked)}
                  />
                  {#if severityIndices.includes(i)}
                     {@const severity = severityLabels[severityIndices.indexOf(i)]}
                     <h3 class={`no-margin checkbox-label damage-description severity-${severity}`}
                        title={localize(localization?.[severity as keyof typeof localization] || "")}>
                        {severityAbbreviations[severityIndices.indexOf(i)]}
                     </h3>
                  {/if}
               </div>
            {/each}
            <div class="damage-control" style="grid-column: 12; grid-row: 2;">
               <div class="overflow-button">
                  <i
                     class="fa-solid fa-plus"
                     role="button"
                     tabindex="0"
                     aria-label="Increase overflow"
                     onclick={incrementOverflow}
                     onkeydown={(e) => handleButtonKeypress(e, incrementOverflow)}
                  ></i>
               </div>
            </div>
            <div class="damage-control" style="grid-column: 13; grid-row: 2;">
               <div class="overflow-button">
                  <i
                     class="fa-solid fa-minus"
                     role="button"
                     tabindex="0"
                     aria-label="Decrease overflow"
                     onclick={decrementOverflow}
                     onkeydown={(e) => handleButtonKeypress(e, decrementOverflow)}
                  ></i>
               </div>
            </div>
            <i
               class={`fa-solid fa-heart-circle-bolt miraculous-survival-icon${$miraculousSurvival ? " used" : ""}${isDead && !$miraculousSurvival ? " active" : ""}`}
               role="button"
               tabindex={isDead && !$miraculousSurvival ? 0 : -1}
               aria-label={localize(localization?.miraculousSurvival)}
               aria-disabled={!isDead || $miraculousSurvival}
               onclick={isDead && !$miraculousSurvival ? () => void revive() : undefined}
               onkeydown={isDead && !$miraculousSurvival ? (e) => handleButtonKeypress(e, () => void revive()) : undefined}
            ></i>
         </div>
      </div>
<div class="stat-card-grid health-stat-cards">
         <StatCard label={localize(localization?.penalty)}>
            <span class="attribute-value">{$penalty}</span>
         </StatCard>
         <StatCard label={localize(localization?.overflow)}>
            <span class="attribute-value">{$overflow > 0 ? `${$overflow} / ${$body}` : 0}</span>
         </StatCard>
      </div>
   </div>
