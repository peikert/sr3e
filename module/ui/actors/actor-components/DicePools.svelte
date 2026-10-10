<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../../services/utilities";
import type { IStoreManager } from "../../../utilities/IStoreManager";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import type SR3EActor from "../../../documents/SR3EActor";
import StatCard from "./StatCard.svelte";
import { buildDicePoolSetup } from "../../../services/combat/procedures/simpleSetups";
import { executeProcedure } from "../../../services/combat/orchestration/executeProcedure";
import { getComposerState, openComposer } from "../../../services/combat/procedures/composerService.svelte";
import Foldout from "./Foldout.svelte";
import { canAstrallyProject, isMagicianMagic } from "../../../services/magic/awakenActor";
import { showAllDicePoolsStore } from "../../../services/settings/dicePoolVisibilitySettings";
import { computeDerivedDicePoolValue } from "../../../services/combat/poolCalculation";

type GarageEntry = { uuid: string; seated: boolean; vcrId: string; jackedIn: boolean };

const p = $props<{ actor: SR3EActor }>();
const actor = untrack(() => p.actor);
const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;

const composerState = getComposerState((actor as any).id);

const localization = $derived(CONFIG.SR3E.DICE_POOLS);

storeManager.Subscribe(actor);

const intelligence = storeManager.GetSimpleStatROStore(actor, "attributes.intelligence");
const willpower = storeManager.GetSimpleStatROStore(actor, "attributes.willpower");
const charisma = storeManager.GetSimpleStatROStore(actor, "attributes.charisma");
const quickness = storeManager.GetSimpleStatROStore(actor, "attributes.quickness");
const strength = storeManager.GetSimpleStatROStore(actor, "attributes.strength");
const reaction = storeManager.GetSimpleStatROStore(actor, "attributes.reaction");
const magic = storeManager.GetSimpleStatROStore(actor, "attributes.magic");

const combatValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.combat");
const combatSpent = storeManager.GetRWStore<number>(actor, "dicePools.combat.spent");
const combatValue = storeManager.GetRWStore<number>(actor, "dicePools.combat.value");

const controlValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.control");
const controlSpent = storeManager.GetRWStore<number>(actor, "dicePools.control.spent");
const controlValue = storeManager.GetRWStore<number>(actor, "dicePools.control.value");

const astralValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.astral");
const astralSpent = storeManager.GetRWStore<number>(actor, "dicePools.astral.spent");
const astralValue = storeManager.GetRWStore<number>(actor, "dicePools.astral.value");

const spellValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.spell");
const spellSpent = storeManager.GetRWStore<number>(actor, "dicePools.spell.spent");
const spellValue = storeManager.GetRWStore<number>(actor, "dicePools.spell.value");
const athleticsValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.athletics");
const athleticsSpent = storeManager.GetRWStore<number>(actor, "dicePools.athletics.spent");
const athleticsValue = storeManager.GetRWStore<number>(actor, "dicePools.athletics.value");
const socialValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.social");
const socialSpent = storeManager.GetRWStore<number>(actor, "dicePools.social.spent");
const socialValue = storeManager.GetRWStore<number>(actor, "dicePools.social.value");
const isBurnedOut = storeManager.GetRWStore<boolean>(actor, "attributes.isBurnedOut");

const hackingValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.hacking");
const hackingSpent = storeManager.GetRWStore<number>(actor, "dicePools.hacking.spent");
const hackingValue = storeManager.GetRWStore<number>(actor, "dicePools.hacking.value");

const combatAvail = $derived(Math.max(0, $combatValueMod - $combatSpent));
const controlAvail = $derived(Math.max(0, $controlValueMod - $controlSpent));
const astralAvail = $derived(Math.max(0, $astralValueMod - $astralSpent));
const spellAvail = $derived(Math.max(0, $spellValueMod - $spellSpent));
const athleticsAvail = $derived(Math.max(0, $athleticsValueMod - $athleticsSpent));
const socialAvail = $derived(Math.max(0, $socialValueMod - $socialSpent));
const hackingAvail = $derived(Math.max(0, $hackingValueMod - $hackingSpent));
const alwaysShowMainPools = $derived($showAllDicePoolsStore);

let hasRiggerInterface = $state(false);
let hasHackerInterface = $state(false);
let magicItem = $state<Item | null>(null);
let focusPools = $state<{ id: string; name: string; available: number }[]>([]);

const isShoppingState = storeManager.GetFlagStore<boolean>(actor, "isShoppingState", false);
const attributePreview = storeManager.GetShallowStore<any>(actor, "shoppingAttributePreview", { active: false, values: {} });

const isAwakened = $derived(
    $magic > 0 &&
    magicItem !== null &&
    !$isBurnedOut,
);
const hasSpellPool = $derived(isAwakened && isMagicianMagic(magicItem));
const hasAstralPool = $derived(isAwakened && canAstrallyProject(magicItem));

onDestroy(() => {
    Hooks.off("createItem", createHookId);
    Hooks.off("updateItem", updateHookId);
    Hooks.off("deleteItem", deleteHookId);
    storeManager.Unsubscribe(actor);
});

function isUsableFocus(item: any): boolean {
    return item?.type === "focus" &&
        Boolean(item.system?.bonded) &&
        Boolean(item.system?.active) &&
        Boolean(item.getFlag?.("sr3e", "isEquipped"));
}

function rebuildFocusPools() {
    const items = [...((actor as any).items ?? [])];
    magicItem = items.find((item: Item) => item.type === "magic") ?? null;
    focusPools = items
        .filter(isUsableFocus)
        .map((item: any) => {
            const force = Number(item.system?.force ?? 0);
            const spent = Number(item.system?.dice?.spent ?? 0);
            return {
                id: item.id as string,
                name: item.name as string,
                available: Math.max(0, force - spent),
            };
        });
}

rebuildFocusPools();

function rebuildHackerInterface() {
    const items = [...((actor as any).items ?? [])];
    const jackedDeck = items.find((item: any) => item.type === "cyberdeck" && item.system?.jackedIn) ?? null;
    hasHackerInterface = !!jackedDeck;
    hackingValue.set(jackedDeck ? Number(jackedDeck.system?.derived?.hackingPool ?? 0) : 0);
}

rebuildHackerInterface();

const onItemChange = (item: any) => {
    if (item.parent?.id !== (actor as any).id && item.actor?.id !== (actor as any).id) return;
    rebuildFocusPools();
    rebuildHackerInterface();
};

const createHookId = Hooks.on("createItem", onItemChange);
const updateHookId = Hooks.on("updateItem", onItemChange);
const deleteHookId = Hooks.on("deleteItem", onItemChange);

function selectPool(key: string, available: number): void {
    if (composerState.selectedPoolKey === key) {
        composerState.selectedPoolKey = null;
        composerState.poolAvailable = 0;
    } else {
        const cap = composerState.poolAvailableOverrides?.[key];
        composerState.selectedPoolKey = key;
        composerState.poolAvailable = cap != null ? Math.min(available, cap) : available;
    }
}

function selectFocus(key: string, available: number): void {
    if (composerState.selectedFocusKey === key) {
        composerState.selectedFocusKey = null;
        composerState.focusAvailable = 0;
    } else {
        composerState.selectedFocusKey = key;
        composerState.focusAvailable = available;
    }
}

function onPoolCardClick(e: MouseEvent, poolKey: string, title: string, available: number): void {
    if (available <= 0) return;
    if (composerState?.isOpen) {
        selectPool(poolKey, available);
        return;
    }
    const setup = buildDicePoolSetup(actor, poolKey, title);
    if (e.shiftKey) {
        openComposer(setup, actor);
    } else {
        void executeProcedure(setup, actor as never);
    }
}

function poolClass(key: string): string {
    if (!composerState?.isOpen) return "attribute-value button";
    if (composerState.selectedPoolKey === key) return "attribute-value button pool-active";
    return "attribute-value button pool-pick-me";
}

function focusClass(key: string): string {
    if (!composerState?.isOpen) return "attribute-value";
    const allowed = composerState.focusOptions.some(option => option.key === key);
    if (!allowed) return "attribute-value";
    if (composerState.selectedFocusKey === key) return "attribute-value button pool-active";
    return "attribute-value button pool-pick-me";
}

function onFocusCardClick(focusPool: { id: string; available: number }): void {
    if (!composerState?.isOpen) return;
    const key = `focus:${focusPool.id}`;
    const allowed = composerState.focusOptions.some(option => option.key === key);
    if (!allowed) return;
    selectFocus(key, focusPool.available);
}

$effect(() => {
    const preview = (key: string, fallback: number) =>
        $isShoppingState ? ($attributePreview?.values?.[key] ?? fallback) : fallback;

    const int = preview("intelligence", $intelligence);
    const qck = preview("quickness", $quickness);
    const str = preview("strength", $strength);
    const wil = preview("willpower", $willpower);
    const cha = preview("charisma", $charisma);
    const mag = preview("magic", $magic);

    controlValue.set(computeDerivedDicePoolValue("control", { intelligence: int, quickness: qck, strength: str, willpower: 0, charisma: 0, magic: 0 }));
    combatValue.set(computeDerivedDicePoolValue("combat", { intelligence: int, quickness: qck, strength: str, willpower: wil, charisma: 0, magic: 0 }));
    astralValue.set(computeDerivedDicePoolValue("astral", { intelligence: int, quickness: 0, strength: str, willpower: wil, charisma: cha, magic: 0 }));
    spellValue.set(computeDerivedDicePoolValue("spell", { intelligence: int, quickness: 0, strength: str, willpower: wil, charisma: 0, magic: mag }));
    athleticsValue.set(computeDerivedDicePoolValue("athletics", { intelligence: 0, quickness: qck, strength: str, willpower: 0, charisma: 0, magic: 0 }));
    socialValue.set(computeDerivedDicePoolValue("social", { intelligence: int, quickness: 0, strength: 0, willpower: 0, charisma: cha, magic: 0 }));
});

const garageStore = storeManager.GetROStore<GarageEntry[]>(actor, "garage");

$effect(() => {
    const riggingEntry = $garageStore.find((entry) => entry.seated && entry.jackedIn) ?? null;
    const rcDeck = riggingEntry ? (actor as any).items?.get(riggingEntry.vcrId) : null;
    hasRiggerInterface = !!rcDeck;
    controlValue.set(
        rcDeck ? $reaction + Number(rcDeck.system?.level ?? 0) * 2 : 0,
    );
});
</script>

<Foldout label={localize(localization.dicePools)}>
    <div class="stat-card-grid">
        <StatCard label={localize(localization?.combat)} onclick={(e) => onPoolCardClick(e, "combat", localize(localization?.combat), combatAvail)}>
            <span class={poolClass("combat")}>{combatAvail}</span>
        </StatCard>

        {#if alwaysShowMainPools || hasRiggerInterface}
            <StatCard label={localize(localization?.control)} onclick={(e) => onPoolCardClick(e, "control", localize(localization?.control), controlAvail)}>
                <span class={poolClass("control")}>{controlAvail}</span>
            </StatCard>
        {/if}

        {#if alwaysShowMainPools || hasAstralPool}
            <StatCard label={localize(localization?.astral)} onclick={(e) => onPoolCardClick(e, "astral", localize(localization?.astral), astralAvail)}>
                <span class={poolClass("astral")}>{astralAvail}</span>
            </StatCard>
        {/if}
        {#if alwaysShowMainPools || hasSpellPool}
            <StatCard label={localize(localization?.spell)} onclick={(e) => onPoolCardClick(e, "spell", localize(localization?.spell), spellAvail)}>
                <span class={poolClass("spell")}>{spellAvail}</span>
            </StatCard>
        {/if}

        <StatCard label={localize(localization?.athletics)} onclick={(e) => onPoolCardClick(e, "athletics", localize(localization?.athletics), athleticsAvail)}>
            <span class={poolClass("athletics")}>{athleticsAvail}</span>
        </StatCard>

        <StatCard label={localize(localization?.social)} onclick={(e) => onPoolCardClick(e, "social", localize(localization?.social), socialAvail)}>
            <span class={poolClass("social")}>{socialAvail}</span>
        </StatCard>

        {#if alwaysShowMainPools || hasHackerInterface}
            <StatCard label={localize(localization?.hacking)} onclick={(e) => onPoolCardClick(e, "hacking", localize(localization?.hacking), hackingAvail)}>
                <span class={poolClass("hacking")}>{hackingAvail}</span>
            </StatCard>
        {/if}

        {#each focusPools as focusPool (focusPool.id)}
            <StatCard label={focusPool.name} onclick={composerState?.isOpen ? () => onFocusCardClick(focusPool) : undefined}>
                <span class={focusClass(`focus:${focusPool.id}`)}>{focusPool.available}</span>
            </StatCard>
        {/each}
    </div>
</Foldout>
