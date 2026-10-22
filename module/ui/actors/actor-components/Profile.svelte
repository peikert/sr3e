<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize, pickImagePath } from "../../../services/utilities";
import type { IStoreManager } from "../../../utilities/IStoreManager";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import type SR3EActor from "../../../documents/SR3EActor";
import { FLAGS } from "../../../constants/flags";

let { actor: _actor, config = CONFIG.SR3E }: { actor: SR3EActor; config?: any } = $props();
const actor = untrack(() => _actor);
const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;

let metatype = $state<Item | null>(null);
const isEditMode = storeManager.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_EDIT_MODE, false);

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

function onItemChange(item: any): void {
   if (item.parent?.id !== (actor as any).id && item.actor?.id !== (actor as any).id) return;
   rebuildMetatype();
}

rebuildMetatype();

const createHookId = Hooks.on("createItem", onItemChange);
const updateHookId = Hooks.on("updateItem", onItemChange);
const deleteHookId = Hooks.on("deleteItem", onItemChange);

function handleActorNameChange(event: Event) {
   const target = event.target as HTMLInputElement;
   actorNameStore.set(target.value);
}

function saveActorName(event: Event) {
   const target = event.target as HTMLInputElement;
   void actor.update({ name: target.value.trim() }, { render: false });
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

function updateMetaType(event: Event) {
   const target = event.target as HTMLElement;
   if (!$isEditMode || metatype) return;
   const text = target.innerText.trim();
   actor.update({ "system.profile.metaType": text === "—" ? "" : text }, { render: false });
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

async function editImage(): Promise<void> {
   if (!actor) return;
   const path = await pickImagePath(actor.img as string);
   const tokenSrc = (actor as any).prototypeToken?.texture?.src;
   // auto-sync token image if it was not individually set
   const syncToken = !tokenSrc || tokenSrc === actor.img;
   const updates: Record<string, string> = { img: path };
   if (syncToken) updates["prototypeToken.texture.src"] = path;
   await actor.update(updates);
}

async function editTokenImage(): Promise<void> {
   if (!actor) return;
   const current = (actor as any).prototypeToken?.texture?.src ?? (actor.img as string);
   const path = await pickImagePath(current);
   await actor.update({ "prototypeToken.texture.src": path });
}

const profile = $derived(config.PROFILE);
const metatypeName = $derived(metatype?.name || actor.system?.profile?.metaType || "—");
</script>

<div class="profile">
   <div class="profile-img-btn" onclick={editImage} oncontextmenu={(e) => { e.preventDefault(); editTokenImage(); }}
      title="Left-click: Change portrait | Right-click: Change token image"
      role="button" tabindex="0"
      onkeydown={(e) => e.key === "Enter" && editImage()}>
      <img
         src={actor.img}
         alt={actor.name}
         class="profile-img"
      />
   </div>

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

         <div class="editable-row">
            <div class="label-line-wrap">
               <div class="label">{localize(profile.metaType)}</div>
               <div class="dotted-line"></div>
            </div>
            <div class="value-unit">
               <div class="editable-field" contenteditable={$isEditMode && !metatype} role="textbox" tabindex="0" onblur={updateMetaType}>{metatypeName}</div>
            </div>
         </div>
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
