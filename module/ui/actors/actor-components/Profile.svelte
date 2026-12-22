<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../../services/utilities";
import type { IStoreManager } from "../../../utilities/IStoreManager";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import type SR3EActor from "../../../documents/SR3EActor";
import { FLAGS } from "../../../constants/flags";
import {
   getMetatypeKarmaFactor,
   recalculateKarmaPoolForMetatype,
} from "../../../services/karma/karmaPoolMath";
import { updateActorDisplayName } from "../../../foundry/hooks/tokenActorName";
import ActorImage from "./ActorImage.svelte";
import CreatureDetails from "./CreatureDetails.svelte";
import MagicSelection from "./MagicSelection.svelte";

let { actor: _actor, config = CONFIG.SR3E }: { actor: SR3EActor; config?: any } = $props();
const actor = untrack(() => _actor);
const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;

let metatype = $state<Item | null>(null);
let metatypeOptions = $state<Item[]>([]);
let selectedMetatypeId = $state("");
const isEditMode = storeManager.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_EDIT_MODE, false);
const creatureCategory = storeManager.GetRWStore<string>(actor, "creature.category");

storeManager.Subscribe(actor);

const actorNameStore = storeManager.GetShallowStore<string>(actor, "actorName", actor.name);
onDestroy(() => {
   Hooks.off("createItem", createHookId);
   Hooks.off("updateItem", updateHookId);
   Hooks.off("deleteItem", deleteHookId);
   storeManager.Unsubscribe(actor);
});

function rebuildMetatype(): void {
   metatype = [...((actor as any).items ?? [])].find((item: Item) => item.type === "metatype") ?? null;
}

function rebuildMetatypeOptions(): void {
   metatypeOptions = game.items?.filter((item: Item) => item.type === "metatype") ?? [];
   const currentName = metatype?.name || actor.system?.profile?.metaType;
   const currentOption =
      metatypeOptions.find((item) => item.id === metatype?.id) ??
      metatypeOptions.find((item) => item.name === currentName);
   const humanOption = metatypeOptions.find((item) => item.name.trim().toLowerCase() === "human");
   selectedMetatypeId = currentOption?.id ?? humanOption?.id ?? "";
}

function onItemChange(item: any): void {
   if (item.parent?.id === (actor as any).id || item.actor?.id === (actor as any).id) {
      rebuildMetatype();
      rebuildMetatypeOptions();
      return;
   }
   if (item.type === "metatype") rebuildMetatypeOptions();
}

rebuildMetatype();
rebuildMetatypeOptions();

const createHookId = Hooks.on("createItem", onItemChange);
const updateHookId = Hooks.on("updateItem", onItemChange);
const deleteHookId = Hooks.on("deleteItem", onItemChange);

function handleActorNameChange(event: Event) {
   const target = event.target as HTMLInputElement;
   actorNameStore.set(target.value);
}

async function saveActorName(event: Event): Promise<void> {
   const target = event.target as HTMLInputElement;
   try {
      await updateActorDisplayName(actor, target.value.trim());
   } catch (error) {
      console.error(`SR3E | Could not update name for "${actor.name}"`, error);
      ui.notifications?.error("Could not update the actor name. See the console for details.");
   }
}

function updateRealName(event: Event) {
   const target = event.target as HTMLInputElement;
   actor.update({ "system.profile.realName": target.value.trim() }, { render: false });
}
function updateAge(event: Event) {
   const target = event.target as HTMLElement;
   actor?.update({ "system.profile.age": Number(target.innerText.trim()) }, { render: false });
}

function updateHeight(event: Event) {
   const target = event.target as HTMLElement;
   actor?.update({ "system.profile.height": Number(target.innerText.trim()) }, { render: false });
}

function updateWeight(event: Event) {
   const target = event.target as HTMLElement;
   actor?.update({ "system.profile.weight": Number(target.innerText.trim()) }, { render: false });
}

function updateText(field: "eyeColor" | "hairColor", event: Event) {
   const target = event.target as HTMLElement;
   if (!$isEditMode) return;
   const text = target.innerText.trim();
   actor.update({ [`system.profile.${field}`]: text === "—" ? "" : text }, { render: false });
}

async function updateMetaType(event: Event): Promise<void> {
   if (!$isEditMode) return;
   const target = event.currentTarget as HTMLSelectElement;
   const selected = metatypeOptions.find((item) => item.id === target.value);
   if (!selected || selected.id === metatype?.id) return;

   const selectedFactor = getMetatypeKarmaFactor({ items: [selected] });
   const currentFactor = getMetatypeKarmaFactor(actor);
   const karmaPoolState = recalculateKarmaPoolForMetatype(
      actor.system?.karma,
      currentFactor,
      selectedFactor,
   );

   await actor.createEmbeddedDocuments("Item", [selected.toObject()]);
   if (metatype?.id) await actor.deleteEmbeddedDocuments("Item", [metatype.id]);
   await actor.update({
      "system.profile.metaType": selected.name,
      "system.karma.burnedKarma": karmaPoolState.burnedKarma,
      "system.karma.karmaPoolCeiling": karmaPoolState.karmaPoolCeiling,
      "system.karma.karmaPool.value": karmaPoolState.karmaPoolValue,
   }, { render: false });
}

function updateReputation(field: "streetReputation" | "publicReputation", event: Event) {
   const target = event.target as HTMLInputElement;
   const value = Number(target.value);
   if (Number.isFinite(value)) actor.update({ [`system.profile.${field}`]: value }, { render: false });
}

function updateStrengthsWeaknesses(event: Event) {
   const target = event.target as HTMLTextAreaElement;
   actor?.update({ "system.profile.strengthsWeaknesses": target.value.trim() }, { render: false });
}

const profile = $derived(config.PROFILE);
const metatypeName = $derived(metatype?.name || actor.system?.profile?.metaType || "Human");
</script>

<div class="profile">
   <ActorImage {actor} />

   <div class="runner-identity">
      <label class="runner-field">
         <span>{localize(profile.streetName)}</span>
         <input
            type="text"
            id="actor-name"
            name="name"
            value={$actorNameStore}
            oninput={handleActorNameChange}
            onblur={saveActorName}
            onkeypress={(e) => e.key === "Enter" && saveActorName(e)}
         />
      </label>
      <label class="runner-field runner-reputation">
         <span>{localize(profile.streetReputation)}</span>
         <input type="number" step="1" value={actor.system?.profile?.streetReputation ?? 0}
            onchange={(event) => updateReputation("streetReputation", event)} />
      </label>
      <label class="runner-field runner-reputation">
         <span>{localize(profile.publicReputation)}</span>
         <input type="number" step="1" value={actor.system?.profile?.publicReputation ?? 0}
            onchange={(event) => updateReputation("publicReputation", event)} />
      </label>
   </div>

   <details class="runner-details">
      <summary>{localize(profile.details)}</summary>
      <CreatureDetails {actor} />
      <label class="runner-field runner-real-name">
         <span>{localize(profile.realName)}</span>
         <input type="text" readonly={!$isEditMode} value={actor.system?.profile?.realName ?? ""} onchange={updateRealName} />
      </label>
      <div class="flavor-edit-block">
         <div class="editable-row">
            <div class="label-line-wrap">
               <div class="label">{localize(profile.age)}</div>
               <div class="dotted-line"></div>
            </div>
            <div class="value-unit">
               <div class="editable-field" contenteditable={$isEditMode} onblur={updateAge}>
                  {actor.system?.profile?.age || 0}
               </div>
               <span class="unit">yrs</span>
            </div>
         </div>

         <div class="editable-row">
            <div class="label-line-wrap">
               <div class="label">{localize(profile.height)}</div>
               <div class="dotted-line"></div>
            </div>
            <div class="value-unit">
               <div class="editable-field" contenteditable={$isEditMode} onblur={updateHeight}>
                  {actor.system?.profile?.height || 0}
               </div>
               <span class="unit">cm</span>
            </div>
         </div>

         <div class="editable-row">
            <div class="label-line-wrap">
               <div class="label">{localize(profile.weight)}</div>
               <div class="dotted-line"></div>
            </div>
            <div class="value-unit">
               <div class="editable-field" contenteditable={$isEditMode} onblur={updateWeight}>
                  {actor.system?.profile?.weight || 0}
               </div>
               <span class="unit">kg</span>
            </div>
         </div>

         <div class="editable-row">
            <div class="label-line-wrap">
               <div class="label">{localize(profile.eyeColor)}</div>
               <div class="dotted-line"></div>
            </div>
            <div class="value-unit">
               <div class="editable-field" contenteditable={$isEditMode} role="textbox" tabindex="0" onblur={(e) => updateText("eyeColor", e)}>{actor.system?.profile?.eyeColor || "—"}</div>
            </div>
         </div>

         <div class="editable-row">
            <div class="label-line-wrap">
               <div class="label">{localize(profile.hairColor)}</div>
               <div class="dotted-line"></div>
            </div>
            <div class="value-unit">
               <div class="editable-field" contenteditable={$isEditMode} role="textbox" tabindex="0" onblur={(e) => updateText("hairColor", e)}>{actor.system?.profile?.hairColor || "—"}</div>
            </div>
         </div>

         {#if ($creatureCategory ?? "metahuman") === "metahuman"}
         <div class="editable-row">
            <div class="label-line-wrap">
               <div class="label">{localize(profile.metaType)}</div>
               <div class="dotted-line"></div>
            </div>
            <div class="value-unit">
               {#if $isEditMode}
                  <select
                     class="editable-field"
                     aria-label={localize(profile.metaType)}
                     value={selectedMetatypeId}
                     onchange={updateMetaType}
                     disabled={metatypeOptions.length === 0}
                  >
                     {#each metatypeOptions as option (option.id)}
                        <option value={option.id}>{option.name}</option>
                     {/each}
                  </select>
               {:else}
                  <div class="editable-field">{metatypeName}</div>
               {/if}
            </div>
         </div>
         {/if}

         {#if ($creatureCategory ?? "metahuman") === "metahuman"}
            <MagicSelection {actor} />
         {/if}
      </div>
   </details>

   <div class="flavor-edit-block strengths-weaknesses-block">
      <h4>{localize(profile.strengthsWeaknesses)}</h4>
      <div class="input-frame">
         <textarea
            class="strengths-weaknesses-input"
            rows="4"
            value={actor.system?.profile?.strengthsWeaknesses || ""}
            onblur={updateStrengthsWeaknesses}
         ></textarea>
      </div>
   </div>
</div>
