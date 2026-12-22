<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../../../services/utilities";
import { StoreManager } from "../../../../utilities/StoreManager.svelte";
import GearCatalogPicker from "./GearCatalogPicker.svelte";
import GearRow from "./GearRow.svelte";
import { GEAR_CATEGORIES, GEAR_ITEM_TYPES } from "./gearCategories";
import { INVENTORY_SECONDARY_FLAG } from "./inventoryMode";
import { inventoryItemWeight } from "../../../../services/gadgets/gadgetQuantity";

const p = $props<{ actor: Actor; categoryKeys: string[]; showWeight?: boolean; emptyText?: string; freeItems?: boolean }>();
const emptyText = untrack(() => p.emptyText ?? "No gear yet.");
const actor = untrack(() => p.actor);
const categories = untrack(() => GEAR_CATEGORIES.filter((c) => p.categoryKeys.includes(c.key)));
const maxAttributeColumns = Math.max(...categories.map((category) => category.columns.length), 0);
const storeManager = StoreManager.Instance;
storeManager.Subscribe(actor);

let allItems = $state<any[]>([]);
const visibleCategories = $derived(
   categories
      .map((category) => ({
         category,
         items: allItems.filter((item) => category.itemTypes.includes(item.type)),
      }))
      .filter(({ items }) => items.length > 0)
);

function rebuild() {
   allItems = [...((actor as any).items ?? [])].filter((i: any) => GEAR_ITEM_TYPES.includes(i.type));
}
rebuild();

const onItemChange = (item: any) => {
   if (item.parent?.id === (actor as any).id) rebuild();
};
const createHookId = Hooks.on("createItem", onItemChange);
const updateHookId = Hooks.on("updateItem", onItemChange);
const deleteHookId = Hooks.on("deleteItem", onItemChange);

onDestroy(() => {
   Hooks.off("createItem", createHookId);
   Hooks.off("updateItem", updateHookId);
   Hooks.off("deleteItem", deleteHookId);
   storeManager.Unsubscribe(actor);
});

const strengthStore = storeManager.GetSimpleStatROStore(actor, "attributes.strength");
const capacity = $derived($strengthStore * 5);
const totalWeight = $derived(
   Math.round(
      allItems.reduce(
         (sum, item) =>
            item.flags?.sr3e?.[INVENTORY_SECONDARY_FLAG.personal] ? sum + inventoryItemWeight(item) : sum,
         0
      ) * 100
   ) / 100
);
const isOverencumbered = $derived(totalWeight > capacity);
</script>

{#if p.showWeight}
<div class="inventory-total-weight">
   <span class:overencumbered={isOverencumbered}>
      {localize(CONFIG.SR3E.INVENTORY.totalweight)}:
      {totalWeight} / {capacity}
      {localize(CONFIG.SR3E.PORTABILITY.weightunit)}
   </span>
</div>
{/if}

<div class="skill-table-toolbar">
   <GearCatalogPicker
      {actor}
      {categories}
      placeholder="Choose from catalog…"
      allLabel={localize(CONFIG.SR3E.INVENTORY.catalogAll)}
      categoryLabel={localize(CONFIG.SR3E.INVENTORY.catalogCategory)}
      freeItems={p.freeItems}
   />
</div>

{#if visibleCategories.length === 0}
   <p class="skill-table-empty">{emptyText}</p>
{:else}
   <div class="skill-table-scroll">
      {#each visibleCategories as entry, categoryIndex (entry.category.key)}
         {@const category = entry.category}
         <table class="skill-list-table gear-table" class:gear-table-alt={categoryIndex % 2 === 1}>
            <colgroup>
               <col class="gear-name-col" />
               <col span={maxAttributeColumns} />
               <col class="gear-primary-col" />
               <col class="gear-secondary-col" />
               <col class="gear-equipped-col" />
               <col class="gear-actions-col" />
            </colgroup>
            <thead>
               <tr class="gear-category-header" class:gear-category-header-alt={categoryIndex % 2 === 1}>
                  <th scope="col">{category.label()}</th>
                  {#each Array(maxAttributeColumns) as _, index}
                     <th scope="col">{category.columns[index]?.label() ?? ""}</th>
                  {/each}
                  <th scope="col" title={localize(CONFIG.SR3E.INVENTORY.primaryweapon)}>P.</th>
                  <th scope="col" title={localize(CONFIG.SR3E.INVENTORY.secondaryweapon)}>S.</th>
                  <th scope="col" title={localize(CONFIG.SR3E.INVENTORY.equipped)}>Eq.</th>
                  <th scope="col"></th>
               </tr>
            </thead>
            <tbody>
               {#each entry.items as item (item.id)}
                  <GearRow {actor} {item} columns={category.columns} attributeColumnCount={maxAttributeColumns} />
               {/each}
            </tbody>
         </table>
      {/each}
   </div>
{/if}

<style>
.skill-table-empty {
   margin: 0.5rem 0;
}

:global(.gear-table th),
:global(.gear-table td) {
   padding: 0.1rem 0.35rem;
   line-height: 1.2;
   font-size: 0.85em;
}

:global(.skill-table-scroll .gear-table) {
   width: 100%;
   table-layout: fixed;
   margin-bottom: 0.75rem;
   border-spacing: 0;
}

:global(.skill-table-scroll .gear-table:last-child) {
   margin-bottom: 0;
}

:global(.skill-table-scroll .gear-table .gear-category-header > th) {
   background: #111 !important;
   border-bottom: 2px solid #00ffc8 !important;
}

:global(.skill-table-scroll .gear-table-alt .gear-category-header > th) {
   background: #262629 !important;
}

:global(.gear-table .gear-category-spacer > td) {
   height: 0.75rem;
   padding: 0;
   border: 0;
   background: transparent;
   font-size: 0;
   line-height: 0;
}

:global(.gear-table .gear-name-col) {
   width: 24%;
}

:global(.gear-table tr > :first-child) {
   overflow: hidden;
   text-overflow: ellipsis;
}

:global(.skill-table-scroll .gear-table col.gear-primary-col),
:global(.skill-table-scroll .gear-table col.gear-secondary-col),
:global(.skill-table-scroll .gear-table col.gear-equipped-col) {
   width: 3.25rem !important;
}

:global(.skill-table-scroll .gear-table col.gear-actions-col) {
   width: 2.5rem !important;
}

:global(.gear-table .toggle-card) {
   width: 1.5rem;
   height: 1.5rem;
   min-height: 0;
   margin: 0 auto;
}

:global(.gear-table .gear-table-toggle) {
   text-align: center;
}

:global(.gear-table .skill-table-actions) {
   width: 2.5rem;
   text-align: center;
}

:global(.skill-table-scroll .gear-table tr > :nth-last-child(2)) {
   width: 3.25rem;
   min-width: 3.25rem;
   max-width: 3.25rem;
}

:global(.skill-table-scroll .gear-table tr > :nth-last-child(3)),
:global(.skill-table-scroll .gear-table tr > :nth-last-child(4)) {
   width: 3.25rem;
   min-width: 3.25rem;
   max-width: 3.25rem;
}

:global(.skill-table-scroll .gear-table tr > :last-child) {
   width: 2.5rem;
   min-width: 2.5rem;
   max-width: 2.5rem;
}
</style>
