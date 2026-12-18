<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { StoreManager } from "../../../../utilities/StoreManager.svelte";
import { localize } from "../../../../services/utilities";
import { reloadWeapon } from "../../../../services/combat/procedures/ammoService";
import { buildWeaponAttack } from "../../../../services/combat/procedures/weaponAttack";
import { setSelectedWeapon, selectedWeaponId } from "../../../../services/combat/weaponSelection";
import { openComposer } from "../../../../services/combat/procedures/composerService.svelte";
import { createWeaponRollMacro } from "../../../../services/combat/procedures/weaponMacro";
import FilterToggle from "./FilterToggle.svelte";
import { floatingMenu } from "../../../common-components/floatingMenu";
import { INVENTORY_SECONDARY_FLAG } from "./inventoryMode";
import type { GearColumn } from "./gearCategories";

const FIREARM_MODES = new Set(["manual", "semiauto", "burst", "fullauto", "energy"]);

let {
   actor: _actor,
   item: _item,
   columns,
   attributeColumnCount,
}: { actor: Actor; item: Item; columns: GearColumn[]; attributeColumnCount: number } = $props();
const actor = untrack(() => _actor);
const item = untrack(() => _item);
const storeManager = StoreManager.Instance;

storeManager.Subscribe(item);
storeManager.Subscribe(actor);

// Item/actor data is not reactive in cells, so re-evaluate them whenever this item or its ammo changes.
let version = $state(0);
const hookId = Hooks.on("updateItem", (changed: any) => {
   if (changed.parent?.id === (actor as any).id) version++;
});
const actorHookId = Hooks.on("updateActor", (changed: Actor) => {
   if (changed.id === actor.id) version++;
});
onDestroy(() => {
   Hooks.off("updateItem", hookId);
   Hooks.off("updateActor", actorHookId);
   storeManager.Unsubscribe(item);
   storeManager.Unsubscribe(actor);
});

const nameStore = storeManager.GetRWStore<string>(item, "name", true);
const equippedStore = storeManager.GetFlagStore<boolean>(item, INVENTORY_SECONDARY_FLAG.personal, false);
const linkedSkillIdStore = storeManager.GetRWStore<string>(item, "linkedSkillId");

const cells = $derived.by(() => {
   void version;
   void $linkedSkillIdStore;
   return columns.map((c) => c.value(item));
});

const isWeapon = item.type === "weapon";
const isFirearm = $derived.by(() => {
   void version;
   return isWeapon && FIREARM_MODES.has((item.system as any).mode ?? "");
});
const hasAmmo = $derived.by(() => {
   void version;
   if (!isFirearm) return true;
   const ammo = (actor as any).items?.get((item.system as any).ammoId);
   return Number(ammo?.system?.rounds ?? 0) > 0;
});
const canRoll = $derived(isWeapon && Boolean($linkedSkillIdStore) && hasAmmo);
const rollTitle = $derived(
   !isWeapon ? "" : !$linkedSkillIdStore ? "No skill selected" : !hasAmmo ? "No ammo loaded" : ""
);
const isPrimaryWeapon = $derived.by(() => {
   void version;
   return selectedWeaponId(actor, "primaryWeaponId") === item.id;
});
const isSecondaryWeapon = $derived.by(() => {
   void version;
   return selectedWeaponId(actor, "secondaryWeaponId") === item.id;
});

let menuOpen = $state(false);
let menuAnchor: HTMLElement | undefined = $state();

function toggleMenu(event: MouseEvent) {
   event.stopPropagation();
   menuOpen = !menuOpen;
}

function closeMenu() {
   menuOpen = false;
}

async function runAction(action: () => unknown) {
   menuOpen = false;
   await action();
}

function onDragStart(event: DragEvent) {
   const payload = { type: (item as any).documentName ?? "Item", uuid: (item as any).uuid };
   event.dataTransfer?.setData("text/plain", JSON.stringify(payload));
}

async function onRoll() {
   if (!canRoll) return;
   const targets = (game.user as any)?.targets?.size ?? 0;
   if (targets !== 1) {
      const confirmed = await (foundry.applications.api.DialogV2 as any).confirm({
         window: { title: "Continue attack?" },
         content: "<p>No valid target is selected. Continue anyway?</p>",
         yes: { label: "Continue" },
         defaultYes: false,
      });
      if (!confirmed) return;
   }
   openComposer(buildWeaponAttack(actor as never, item as never), actor);
}

async function chooseWeaponSlot(slot: "primaryWeaponId" | "secondaryWeaponId") {
   if (!isWeapon) return;
   await setSelectedWeapon(actor, item, slot);
}

async function onReload() {
   await reloadWeapon(actor as any, item as any);
}

async function updateQuantity(event: Event) {
   const input = event.currentTarget as HTMLInputElement;
   const quantity = input.valueAsNumber;
   if (!Number.isSafeInteger(quantity) || quantity < 1) {
      input.value = String((item.system as { quantity?: number }).quantity ?? 1);
      return;
   }
   await item.update({ "system.quantity": quantity });
}

async function onDelete() {
   const confirmed = await (foundry.applications.api.DialogV2 as any).confirm({
      window: { title: localize("sr3e.modal.deleteskilltitle") },
      content: `<p><strong>${$nameStore}</strong></p>`,
      yes: { icon: "fa-solid fa-trash-can" },
      defaultYes: false,
   });
   if (!confirmed) return;
   await (actor as any).deleteEmbeddedDocuments("Item", [(item as any).id]);
}
</script>

<tr
   class="skill-table-row gear-table-row"
   class:gear-equipped={$equippedStore}
   data-item-id={(item as any).id}
   draggable="true"
   ondragstart={onDragStart}
>
   <th scope="row" class="skill-table-name">
      {#if isWeapon}
         <button
            type="button"
            class="gear-cell-action gear-roll-action"
            disabled={!canRoll}
            title={rollTitle || "Roll"}
            onclick={onRoll}
         >{$nameStore}</button>
      {:else}
         <span>{$nameStore}</span>
      {/if}
   </th>
   {#each cells as cell, index}
      <td>
         {#if columns[index]?.action === "quantity" && item.type === "gadget"}
            <input type="number" min="1" step="1" value={cell}
               aria-label={localize(CONFIG.SR3E.GADGET.quantity)} onchange={updateQuantity} />
         {:else if columns[index]?.action === "reload" && isFirearm}
            <button
               type="button"
               class="gear-cell-action gear-reload-action"
               title="Reload"
               onclick={onReload}
            >{cell}</button>
         {:else}
            {cell}
         {/if}
      </td>
   {/each}
   {#each Array(Math.max(0, attributeColumnCount - cells.length)) as _}
      <td aria-hidden="true"></td>
   {/each}
   <td class="gear-table-toggle">
      {#if isWeapon}
         <button
            type="button"
            class="toggle-card button gear-weapon-slot-action"
            aria-pressed={isPrimaryWeapon}
            aria-label={localize(CONFIG.SR3E.INVENTORY.primaryweapon)}
            title={localize(CONFIG.SR3E.INVENTORY.primaryweapon)}
            onclick={() => chooseWeaponSlot("primaryWeaponId")}
         >
            <div class="stat-card-background"></div>
            <span class="svg-wrapper letter-icon">P</span>
         </button>
      {/if}
   </td>
   <td class="gear-table-toggle">
      {#if isWeapon}
         <button
            type="button"
            class="toggle-card button gear-weapon-slot-action"
            aria-pressed={isSecondaryWeapon}
            aria-label={localize(CONFIG.SR3E.INVENTORY.secondaryweapon)}
            title={localize(CONFIG.SR3E.INVENTORY.secondaryweapon)}
            onclick={() => chooseWeaponSlot("secondaryWeaponId")}
         >
            <div class="stat-card-background"></div>
            <span class="svg-wrapper letter-icon">S</span>
         </button>
      {/if}
   </td>
   <td class="gear-table-toggle">
      <FilterToggle
         bind:checked={$equippedStore}
         svgName="backpack-svgrepo-com.svg"
         tooltip={localize(CONFIG.SR3E.INVENTORY.equipped)}
      />
   </td>
   <td class="skill-table-actions gear-actions-cell">
      <button bind:this={menuAnchor} type="button" class="skill-table-action" aria-label="Actions" title="Actions" onclick={toggleMenu}>
         <i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i>
      </button>
      {#if menuOpen}
         <div class="gear-action-menu" role="menu" use:floatingMenu={{ anchor: menuAnchor }}>
            {#if isWeapon}
               <button type="button" role="menuitem" title={rollTitle} disabled={!canRoll} onclick={() => runAction(onRoll)}>
                  <i class="fa-solid fa-dice" aria-hidden="true"></i> Roll
               </button>
               <button type="button" role="menuitem" onclick={() => runAction(() => createWeaponRollMacro(actor, item))}>
                  <i class="fa-solid fa-square-plus" aria-hidden="true"></i> {localize(CONFIG.SR3E.WEAPON.createRollMacro)}
               </button>
            {/if}
            {#if isFirearm}
               <button type="button" role="menuitem" onclick={() => runAction(onReload)}>
                  <i class="fa-solid fa-repeat" aria-hidden="true"></i> Reload
               </button>
            {/if}
            <button type="button" role="menuitem" onclick={() => runAction(() => (item as any).sheet?.render(true))}>
               <i class="fa-solid fa-pen-to-square" aria-hidden="true"></i> Edit
            </button>
            <button type="button" role="menuitem" onclick={() => runAction(onDelete)}>
               <i class="fa-solid fa-trash-can" aria-hidden="true"></i> Delete
            </button>
         </div>
      {/if}
   </td>
</tr>

<svelte:window onclick={closeMenu} onscroll={closeMenu} />

<style>
.gear-actions-cell {
   position: relative;
}

.gear-cell-action {
   appearance: none;
   border: 0;
   outline: 0;
   box-shadow: none;
   margin: 0;
   padding: 0.25rem 0.75rem;
   background: transparent;
   color: inherit;
   font: inherit;
   font-weight: 700;
   cursor: pointer;
}

.gear-cell-action:hover:not(:disabled) {
   color: var(--health-highlight-color-primary, #00ffc8);
   text-shadow: 0 0 4px currentColor;
}

.gear-cell-action:disabled {
   cursor: not-allowed;
   opacity: 0.55;
}

.gear-weapon-slot-action {
   appearance: none;
   padding: 0;
   border: 0;
   font: inherit;
}

.gear-action-menu {
   display: flex;
   flex-direction: column;
   min-width: 7rem;
   padding: 0.2rem;
   background: rgba(0, 0, 0, 0.8);
   border: 1px solid #555;
   border-radius: 4px;
   box-shadow: 0 2px 8px rgba(0, 0, 0, 0.6);
}

.gear-action-menu button {
   text-align: left;
   padding: 0.2rem 0.5rem;
   white-space: nowrap;
}
</style>
