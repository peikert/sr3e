<script lang="ts">
import { onDestroy, onMount, untrack } from "svelte";
import { writable } from "svelte/store";
import { localize } from "../../../services/utilities";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import { getAdeptMagicItem, buyPowerPoints, spendPowerPoints } from "../../../services/magic/adeptPowerPoints";
import { BuyPowerPointsDialogApp } from "../../../sheets/actors/BuyPowerPointsDialogApp";
import { SpendPowerPointsDialogApp } from "../../../sheets/actors/SpendPowerPointsDialogApp";
import DossierItemRow from "./DossierItemRow.svelte";
import ItemCatalogPicker from "./ItemCatalogPicker.svelte";
import { MagicDefenseDialogApp } from "../../../sheets/actors/MagicDefenseDialogApp";
import { isMetamagicItem } from "../../../services/spells/metamagic";
import { currentMagicDefense, deactivateMagicDefense } from "../../../services/spells/magicDefenseManager";

const p = $props<{ actor: Actor; items: Item[]; rowView?: boolean }>();
const actor = untrack(() => p.actor);
let defenseState = $state(untrack(() => currentMagicDefense(actor as never)));
let deactivatingDefense = $state<"spellDefense" | "shielding" | null>(null);
const storeManager = StoreManager.Instance;
storeManager.Subscribe(actor);

const adeptMagicItem = untrack(() => getAdeptMagicItem(actor as never));
if (adeptMagicItem) storeManager.Subscribe(adeptMagicItem);
const powerPointsStore = adeptMagicItem
   ? storeManager.GetRWStore<number>(adeptMagicItem, "adeptData.powerPoints")
   : writable(0);
const goodKarmaStore = storeManager.GetRWStore<number>(actor, "karma.goodKarma");
const magicStore = storeManager.GetSimpleStatROStore(actor, "attributes.magic");
const t = (key: string) => game.i18n.localize(`sr3e.metamagic.${key}`);

async function onBuyPowerPoints() {
   new BuyPowerPointsDialogApp($goodKarmaStore ?? 0, async (quantity: number) => {
      await buyPowerPoints(actor as never, quantity);
   }).render(true);
}

async function onSpendPowerPoints() {
   new SpendPowerPointsDialogApp($powerPointsStore ?? 0, async (quantity: number) => {
      await spendPowerPoints(actor as never, quantity);
   }).render(true);
}

function openMagicDefense(): void {
   if (!(actor as any).testUserPermission?.((game as any).user, "OWNER")) return;
   new MagicDefenseDialogApp(actor).render(true);
}

async function deactivateDefense(mode: "spellDefense" | "shielding"): Promise<void> {
   if (!(actor as any).testUserPermission?.((game as any).user, "OWNER")) return;
   deactivatingDefense = mode;
   try {
      await deactivateMagicDefense(actor as never, mode);
      defenseState = { ...defenseState, [mode]: null };
   } catch (error) {
      console.error("SR3E | Could not deactivate magic defense", error);
      ui.notifications.error("Magische Verteidigung konnte nicht aufgehoben werden. Details stehen in der Konsole.");
   } finally {
      deactivatingDefense = null;
   }
}

onMount(() => {
   if (typeof Hooks === "undefined") return;
   const hookId = Hooks.on("updateActor", (updated: Actor) => {
      if (updated.id === actor.id) defenseState = currentMagicDefense(updated as never);
   });
   return () => Hooks.off("updateActor", hookId);
});

onDestroy(() => {
   storeManager.Unsubscribe(actor);
   if (adeptMagicItem) storeManager.Unsubscribe(adeptMagicItem);
});

const spells = $derived(p.items.filter((item: Item) => item.type === "spell"));
const adeptPowers = $derived(p.items.filter((item: Item) => item.type === "adeptpower"));
const metamagics = $derived(p.items.filter(isMetamagicItem));
</script>

<div class="skill-table-toolbar">
   <ItemCatalogPicker {actor} type="spell" placeholder="Choose from spell catalog…" />
   {#if ($magicStore ?? 0) > 0}
      <button type="button" class="grimoire-buy-power-points" onclick={openMagicDefense}>
         Spruchabwehr / Abschirmung
      </button>
   {/if}
   {#if adeptMagicItem}
      <span class="grimoire-power-points">
         {localize(CONFIG.SR3E.ADEPT_POWER.powerPointsAvailable)}: {$powerPointsStore ?? 0}
      </span>
      <button type="button" class="grimoire-buy-power-points" onclick={onSpendPowerPoints}>
         {localize(CONFIG.SR3E.ADEPT_POWER.spendPowerPoints)}
      </button>
      <button type="button" class="grimoire-buy-power-points" onclick={onBuyPowerPoints}>
         {localize(CONFIG.SR3E.ADEPT_POWER.buyPowerPoints)}
      </button>
   {/if}
</div>
{#if defenseState.spellDefense}
   <div class="skill-table-toolbar">
      <span>Spruchabwehr aktiv · {defenseState.spellDefense.sorcery} Hexerei / {defenseState.spellDefense.spellPool} Zauberpool</span>
      <button type="button" class="grimoire-buy-power-points" disabled={deactivatingDefense !== null} onclick={() => deactivateDefense("spellDefense")}>
         Spruchabwehr beenden
      </button>
   </div>
{/if}
{#if defenseState.shielding}
   <div class="skill-table-toolbar">
      <span>Abschirmung aktiv · {defenseState.shielding.sorcery} Hexerei / {defenseState.shielding.spellPool} Zauberpool</span>
      <button type="button" class="grimoire-buy-power-points" disabled={deactivatingDefense !== null} onclick={() => deactivateDefense("shielding")}>
         Abschirmung beenden
      </button>
   </div>
{/if}

<div class="skill-table-toolbar">
   <ItemCatalogPicker {actor} type="metamagic" catalogTypes={["metamagic", "metamagical_technique"]} placeholder={t("catalog")} />
</div>
<div class="skill-table-scroll">
   <table class="skill-list-table">
      <thead>
         <tr>
            <th scope="col">{localize("sr3e.itemTypes.metamagic")}</th>
            <th scope="col">{t("actions")}</th>
         </tr>
      </thead>
      <tbody>
         {#each metamagics as item (item.id)}
            <DossierItemRow {actor} {item} />
         {:else}
            <tr><td colspan="2" class="skill-table-empty">{t("empty")}</td></tr>
         {/each}
      </tbody>
   </table>
</div>

<div class="skill-table-scroll">
   <table class="skill-list-table">
      <thead>
         <tr>
            <th scope="col">{localize(CONFIG.SR3E.SPELL.spell)}</th>
            <th scope="col">{localize(CONFIG.SR3E.SPELL.type)} / {localize(CONFIG.SR3E.SPELL.category)}</th>
            <th scope="col">{localize(CONFIG.SR3E.FOCUS.force)}</th>
            <th scope="col">{localize(CONFIG.SR3E.SPELL.drainDamageLevel)}</th>
            <th scope="col">Actions</th>
         </tr>
      </thead>
      <tbody>
         {#each spells as item (item.id)}
            <DossierItemRow {actor} {item} />
         {:else}
            <tr><td colspan="5" class="skill-table-empty">No spells yet.</td></tr>
         {/each}
      </tbody>
   </table>
</div>

<div class="skill-table-scroll">
   <table class="skill-list-table">
      <thead>
         <tr>
            <th scope="col">{localize(CONFIG.SR3E.ADEPT_POWER.adeptpower)}</th>
            <th scope="col">{localize(CONFIG.SR3E.ADEPT_POWER.isActive)}</th>
            <th scope="col">{localize(CONFIG.SR3E.ADEPT_POWER.rating)}</th>
            <th scope="col">{localize(CONFIG.SR3E.ADEPT_POWER.powerPointCost)}</th>
            <th scope="col">Actions</th>
         </tr>
      </thead>
      <tbody>
         {#each adeptPowers as item (item.id)}
            <DossierItemRow {actor} {item} />
         {:else}
            <tr><td colspan="5" class="skill-table-empty">No adept powers yet.</td></tr>
         {/each}
      </tbody>
   </table>
</div>
