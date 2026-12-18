<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../../services/utilities";
import type { IStoreManager } from "../../../utilities/IStoreManager";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import type SR3EActor from "../../../documents/SR3EActor";
import AttributeCard from "./AttributeCard.svelte";
import Foldout from "./Foldout.svelte";
import SectionSelectionMenu from "./SectionSelectionMenu.svelte";
import { FLAGS } from "../../../constants/flags";

let { actor: _actor }: { actor: SR3EActor } = $props();
const actor = untrack(() => _actor);
const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;

let attributes = $derived(actor?.system?.attributes || {});
const allAttributeKeys = [
   "body",
   "quickness",
   "strength",
   "charisma",
   "intelligence",
   "willpower",
   "reaction",
   "magic",
] as const;
const hiddenAttributesStore = storeManager.GetFlagStore<unknown>(actor, FLAGS.ACTOR.HIDDEN_ATTRIBUTES, undefined);
const isEditMode = storeManager.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_EDIT_MODE, false);
const hiddenAttributeKeys = $derived(
   Array.isArray($hiddenAttributesStore)
      ? allAttributeKeys.filter((key) => $hiddenAttributesStore.includes(key))
      : [],
);
const attributeKeys = $derived(Object.keys(attributes).slice(0, 7).filter((key) => !hiddenAttributeKeys.includes(key as typeof allAttributeKeys[number])));

const localization = $derived(CONFIG.SR3E.ATTRIBUTES);

storeManager.Subscribe(actor);

const intelligence = storeManager.GetSimpleStatROStore(actor, "attributes.intelligence");
const quickness = storeManager.GetSimpleStatROStore(actor, "attributes.quickness");
const reaction = storeManager.GetSimpleStatROStore(actor, "attributes.reaction");
const magic = storeManager.GetSimpleStatROStore(actor, "attributes.magic");
const isBurnedOut = storeManager.GetRWStore<boolean>(actor, "attributes.isBurnedOut");
const creatureCategory = storeManager.GetRWStore<string>(actor, "creature.category");

let magicItem = $state<Item | null>(null);

function getActorItems(): Item[] {
   const items = (actor as any)?.items;
   if (!items) return [];
   if (Array.isArray(items)) return items as Item[];
   const contents = (items as any)?.contents;
   if (Array.isArray(contents)) return contents as Item[];
   if (typeof (items as any)?.values === "function") {
      return Array.from((items as any).values() as Iterable<Item>);
   }
   return [];
}

function rebuildMagicItem(): void {
   magicItem = getActorItems().find((item: Item) => item.type === "magic") ?? null;
}

const hasMagicItem = $derived(magicItem !== null || getActorItems().some((item: Item) => item.type === "magic"));
const isAwakened = $derived(($magic > 0 || hasMagicItem) && !$isBurnedOut);
const attributeMenuOptions = $derived(allAttributeKeys.map((key) => ({
   key,
   label: localize(localization[key === "essence.bioIndex" ? "bioIndex" : key as keyof typeof localization]),
   checked: !hiddenAttributeKeys.includes(key),
})));

async function toggleAttributeVisibility(key: string): Promise<void> {
   if (!allAttributeKeys.some((attributeKey) => attributeKey === key)) return;
   const hiddenAttributes = [...hiddenAttributeKeys];
   const nextHiddenAttributes = hiddenAttributes.includes(key as typeof allAttributeKeys[number])
      ? hiddenAttributes.filter((attributeKey) => attributeKey !== key)
      : [...hiddenAttributes, key as typeof allAttributeKeys[number]];
   try {
      await actor.update({ [`flags.sr3e.${FLAGS.ACTOR.HIDDEN_ATTRIBUTES}`]: nextHiddenAttributes });
      hiddenAttributesStore.set(nextHiddenAttributes);
   } catch (error) {
      console.error(`SR3E | Could not change attribute visibility for "${actor.name}"`, error);
      ui.notifications.error(`Could not change attribute visibility for "${actor.name}". See the console for details.`);
   }
}

onDestroy(() => {
   Hooks.off("createItem", createHookId);
   Hooks.off("updateItem", updateHookId);
   Hooks.off("deleteItem", deleteHookId);
   storeManager.Unsubscribe(actor);
});

function belongsToActor(item: any): boolean {
   const actorId = (actor as any).id;
   return item.parent?.id === actorId || item.actor?.id === actorId;
}

function onItemChange(item: any): void {
   if (!belongsToActor(item)) return;
   rebuildMagicItem();
}

rebuildMagicItem();

const createHookId = Hooks.on("createItem", onItemChange);
const updateHookId = Hooks.on("updateItem", onItemChange);
const deleteHookId = Hooks.on("deleteItem", onItemChange);

$effect(() => {
   if (($creatureCategory ?? "metahuman") !== "metahuman") return;
   const intelSum = $intelligence;
   const quickSum = $quickness;
   const reactionVal = Math.floor((intelSum + quickSum) * 0.5);
   const reactionValueStore = storeManager.GetRWStore<number>(actor, "attributes.reaction.value");
   reactionValueStore.set(reactionVal);
});

</script>

<Foldout label={localize(localization?.attributes)} collapsible={false}>
   {#snippet headerActions()}
      {#if $isEditMode}
         <SectionSelectionMenu
            label={localize(localization.customizeDisplay)}
            hint={localize(localization.attributeVisibilityHint)}
            options={attributeMenuOptions}
            onToggle={(key) => void toggleAttributeVisibility(key)}
         />
      {/if}
   {/snippet}
   <div class="attribute-grid">
      {#each attributeKeys as key}
         <AttributeCard
            {actor}
            attributeKey={key}
            label={localize(localization[key as keyof typeof localization])}
         />
      {/each}

      <AttributeCard
         {actor}
         attributeKey="initiative"
         label={localize(localization?.initiative)}
      />

      {#if (isAwakened || ($isEditMode && ($creatureCategory ?? "metahuman") !== "metahuman")) && !hiddenAttributeKeys.includes("magic")}
         <AttributeCard
            {actor}
            attributeKey="magic"
            label={localize(localization?.magic)}
         />
      {/if}

   </div>
</Foldout>
