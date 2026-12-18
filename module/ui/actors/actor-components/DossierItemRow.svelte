<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../../services/utilities";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import { buildSpellcastingSetup, canStartSpellcasting } from "../../../services/combat/procedures/spellcastingSetup";
import { buildAttributeSetup } from "../../../services/combat/procedures/simpleSetups";
import { openComposer } from "../../../services/combat/procedures/composerService.svelte";
import { canCastWithAttachedFetish, hasAttachedFetish } from "../../../services/spells/spellFetish";
import { isMetamagicItem } from "../../../services/spells/metamagic";

let { actor: _actor, item: _item }: { actor: Actor; item: Item } = $props();
const actor = untrack(() => _actor);
const item = untrack(() => _item);
const sys = item.system as Record<string, any>;
const storeManager = StoreManager.Instance;

storeManager.Subscribe(item);
storeManager.Subscribe(actor);
onDestroy(() => {
   storeManager.Unsubscribe(item);
   storeManager.Unsubscribe(actor);
});

const nameStore = storeManager.GetRWStore<string>(item, "name", true);
const isEditMode = storeManager.GetFlagStore<boolean>(actor, "isEditMode", false);
const isCharacterCreation = storeManager.GetFlagStore<boolean>(actor, "isCharacterCreation", false);
const canManage = $derived($isEditMode || $isCharacterCreation);

const isSpell = item.type === "spell";
const isAdeptPower = item.type === "adeptpower";
const isActiveAdeptPower = isAdeptPower && Boolean(sys.isActive);
const canCastSpell = $derived(isSpell && canStartSpellcasting(item as never));
const isRollable = $derived(canCastSpell || isActiveAdeptPower);
const rollTitle = $derived(isSpell && !canCastSpell ? "Ready fetish required" : "");

const cells = $derived.by((): string[] => {
   if (isSpell) {
      const type = localize(CONFIG.SR3E.SPELL_TYPES[sys.type] ?? CONFIG.SR3E.SPELL.spell);
      const category = sys.category ? ` - ${localize(CONFIG.SR3E.SPELL_CATEGORIES[sys.category] ?? sys.category)}` : "";
      const fetish = hasAttachedFetish(item)
         ? ` (${localize(canCastWithAttachedFetish(item) ? CONFIG.SR3E.SPELL.fetishReady : CONFIG.SR3E.SPELL.fetishMissing)})`
         : "";
      const drain = sys.drain?.damageLevel ? String(sys.drain.damageLevel).toUpperCase() : "—";
      return [`${type}${category}${fetish}`, String(sys.learnedForce ?? 0), drain];
   }
   if (isAdeptPower) {
      return [
         localize(sys.isActive ? CONFIG.SR3E.ADEPT_POWER.isActive : CONFIG.SR3E.ADEPT_POWER.passive),
         String(sys.rating ?? 0),
         String(sys.powerPointCost ?? 0),
      ];
   }
   if (isMetamagicItem(item)) return [];
   return [
      localize(CONFIG.SR3E.AUGMENTATION_CATEGORIES[sys.category] ?? CONFIG.SR3E.AUGMENTATION.category),
      String(sys.essenceCost ?? 0),
      `¥ ${sys.commodity?.cost ?? 0}`,
   ];
});

function onRoll(e: Event): void {
   e.preventDefault();
   if (!isRollable) return;
   if (isSpell) {
      openComposer(buildSpellcastingSetup(actor as never, item as never), actor);
   } else {
      openComposer(buildAttributeSetup(actor as never, "magic", $nameStore), actor);
   }
}

function onDrain(): void {
   openComposer(
      buildAttributeSetup(actor as never, "willpower", `${$nameStore} — ${localize(CONFIG.SR3E.SPELL.drain)}`),
      actor,
   );
}

function openEditor(): void {
   if (!canManage) return;
   (item as any).sheet?.render(true);
}

async function onDelete(): Promise<void> {
   if (!canManage) return;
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

<tr class="skill-table-row" data-item-id={(item as any).id}>
   <th scope="row" class="skill-table-name">
      {#if isRollable}
         <button type="button" class="skill-table-name-button" title={rollTitle} onclick={onRoll}>{$nameStore}</button>
      {:else}
         <span class:skill-table-muted={isSpell && !canCastSpell} title={rollTitle}>{$nameStore}</span>
      {/if}
   </th>
   {#each cells as cell}
      <td>{cell}</td>
   {/each}
   <td class="skill-table-actions">
      {#if isSpell || isActiveAdeptPower}
         <button type="button" class="skill-table-action" aria-label="Roll" disabled={!isRollable} onclick={onRoll}>
            <i class="fa-solid fa-dice" aria-hidden="true"></i>
         </button>
      {/if}
      {#if isActiveAdeptPower && sys.hasDrain}
         <button
            type="button"
            class="skill-table-action"
            aria-label={localize(CONFIG.SR3E.SPELL.drain)}
            title={localize(CONFIG.SR3E.SPELL.drain)}
            onclick={onDrain}
         >
            <i class="fa-solid fa-tornado" aria-hidden="true"></i>
         </button>
      {/if}
      <button type="button" class="skill-table-action" aria-label="Edit" title="Edit" onclick={openEditor} disabled={!canManage}>
         <i class="fa-solid fa-pen-to-square" aria-hidden="true"></i>
      </button>
      <button type="button" class="skill-table-action" aria-label="Delete" title="Delete" onclick={onDelete} disabled={!canManage}>
         <i class="fa-solid fa-trash-can" aria-hidden="true"></i>
      </button>
   </td>
</tr>
