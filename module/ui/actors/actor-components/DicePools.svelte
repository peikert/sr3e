<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../../services/utilities";
import type { IStoreManager } from "../../../utilities/IStoreManager";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import type SR3EActor from "../../../documents/SR3EActor";
import StatCard from "./StatCard.svelte";
import { buildDicePoolSetup } from "../../../services/combat/procedures/simpleSetups";
import { executeProcedure } from "../../../services/combat/orchestration/executeProcedure";
import { composerActorKey, getComposerState, openComposer } from "../../../services/combat/procedures/composerService.svelte";
import Foldout from "./Foldout.svelte";
import { computeDerivedDicePoolValue } from "../../../services/combat/poolCalculation";
import { availablePoolDice } from "../../../services/combat/poolAvailability";
import { MAGIC_DEFENSE_FLAG, availablePoolAfterDefense, readMagicDefense } from "../../../services/spells/magicDefenseAccess";
import { isCombatActive } from "../../../services/combat/combatState";
import { DICE_POOL_KEYS, getDisabledDicePools, isDicePoolAllowed, type DicePoolKey } from "../../../services/combat/dicePoolPermissions";
import { FLAGS } from "../../../constants/flags";
import SectionSelectionMenu from "./SectionSelectionMenu.svelte";

type GarageEntry = { uuid: string; seated: boolean; vcrId: string; jackedIn: boolean };

const p = $props<{ actor: SR3EActor }>();
const actor = untrack(() => p.actor);
const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;

const composerState = getComposerState(composerActorKey(actor));
const disabledDicePoolsStore = storeManager.GetFlagStore<unknown>(actor, FLAGS.ACTOR.DISABLED_DICE_POOLS, undefined);
const magicDefenseStore = storeManager.GetFlagStore<unknown>(actor, MAGIC_DEFENSE_FLAG, undefined);
const isEditMode = storeManager.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_EDIT_MODE, false);
let combatActive = $state(isCombatActive());

const localization = $derived(CONFIG.SR3E.DICE_POOLS);

storeManager.Subscribe(actor);

const intelligence = storeManager.GetSimpleStatROStore(actor, "attributes.intelligence");
const willpower = storeManager.GetSimpleStatROStore(actor, "attributes.willpower");
const charisma = storeManager.GetSimpleStatROStore(actor, "attributes.charisma");
const quickness = storeManager.GetSimpleStatROStore(actor, "attributes.quickness");
const strength = storeManager.GetSimpleStatROStore(actor, "attributes.strength");
const reaction = storeManager.GetSimpleStatROStore(actor, "attributes.reaction");
const magic = storeManager.GetSimpleStatROStore(actor, "attributes.magic");
const initiationGrade = storeManager.GetSimpleStatROStore(actor, "attributes.initiationGrade");

const combatValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.combat");
const combatSpent = storeManager.GetRWStore<number>(actor, "dicePools.combat.spent");
const combatValue = storeManager.GetRWStore<number>(actor, "dicePools.combat.value");

const controlValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.control");
const controlSpent = storeManager.GetRWStore<number>(actor, "dicePools.control.spent");
const controlValue = storeManager.GetRWStore<number>(actor, "dicePools.control.value");

const astralValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.astral");
const astralSpent = storeManager.GetRWStore<number>(actor, "dicePools.astral.spent");
const astralValue = storeManager.GetRWStore<number>(actor, "dicePools.astral.value");
const astralCombatValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.astralCombat");
const astralCombatSpent = storeManager.GetRWStore<number>(actor, "dicePools.astralCombat.spent");
const astralCombatValue = storeManager.GetRWStore<number>(actor, "dicePools.astralCombat.value");

const spellValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.spell");
const spellSpent = storeManager.GetRWStore<number>(actor, "dicePools.spell.spent");
const spellValue = storeManager.GetRWStore<number>(actor, "dicePools.spell.value");
const athleticsValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.athletics");
const athleticsSpent = storeManager.GetRWStore<number>(actor, "dicePools.athletics.spent");
const athleticsValue = storeManager.GetRWStore<number>(actor, "dicePools.athletics.value");
const socialValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.social");
const socialSpent = storeManager.GetRWStore<number>(actor, "dicePools.social.spent");
const socialValue = storeManager.GetRWStore<number>(actor, "dicePools.social.value");
const taskValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.task");
const taskSpent = storeManager.GetRWStore<number>(actor, "dicePools.task.spent");
const taskValue = storeManager.GetRWStore<number>(actor, "dicePools.task.value");

const hackingValueMod = storeManager.GetSimpleStatROStore(actor, "dicePools.hacking");
const hackingSpent = storeManager.GetRWStore<number>(actor, "dicePools.hacking.spent");
const hackingValue = storeManager.GetRWStore<number>(actor, "dicePools.hacking.value");

const combatAvail = $derived(availablePoolDice($combatValueMod, $combatSpent, combatActive));
const controlAvail = $derived(availablePoolDice($controlValueMod, $controlSpent, combatActive));
const astralAvail = $derived(availablePoolDice($astralValueMod, $astralSpent, combatActive));
const astralCombatAvail = $derived(availablePoolDice($astralCombatValueMod, $astralCombatSpent, combatActive));
const spellAvail = $derived(availablePoolAfterDefense($spellValueMod, $spellSpent, "spell",
    readMagicDefense({ getFlag: () => $magicDefenseStore }), combatActive));
const athleticsAvail = $derived(availablePoolDice($athleticsValueMod, $athleticsSpent, combatActive));
const socialAvail = $derived(availablePoolDice($socialValueMod, $socialSpent, combatActive));
const taskAvail = $derived(availablePoolDice($taskValueMod, $taskSpent, combatActive));
const hackingAvail = $derived(availablePoolDice($hackingValueMod, $hackingSpent, combatActive));
const poolMenuOptions = $derived(DICE_POOL_KEYS.map((key) => ({
    key,
    label: localize(localization[key]),
    checked: isDicePoolAllowed($disabledDicePoolsStore, key),
    ...(key === "task" ? { value: $taskValue } : {}),
})));

let focusPools = $state<{ id: string; name: string; available: number }[]>([]);

const isShoppingState = storeManager.GetFlagStore<boolean>(actor, "isShoppingState", false);
const attributePreview = storeManager.GetShallowStore<any>(actor, "shoppingAttributePreview", { active: false, values: {} });

onDestroy(() => {
    Hooks.off("createItem", createHookId);
    Hooks.off("updateItem", updateHookId);
    Hooks.off("deleteItem", deleteHookId);
    Hooks.off("updateCombat", combatHookId);
    Hooks.off("deleteCombat", deleteCombatHookId);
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
    focusPools = items
        .filter(isUsableFocus)
        .map((item: any) => {
            const force = Number(item.system?.force ?? 0);
            const spent = Number(item.system?.dice?.spent ?? 0);
            return {
                id: item.id as string,
                name: item.name as string,
                available: availablePoolDice(force, spent, combatActive),
            };
        });
}

rebuildFocusPools();

const refreshCombatAvailability = () => {
    combatActive = isCombatActive();
    rebuildFocusPools();
};
const clearCombatAvailability = () => {
    combatActive = false;
    rebuildFocusPools();
};
const combatHookId = Hooks.on("updateCombat", refreshCombatAvailability);
const deleteCombatHookId = Hooks.on("deleteCombat", clearCombatAvailability);

function rebuildHackerInterface() {
    const items = [...((actor as any).items ?? [])];
    const jackedDeck = items.find((item: any) => item.type === "cyberdeck" && item.system?.jackedIn) ?? null;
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

function selectPool(key: DicePoolKey): void {
    if (!isDicePoolAllowed($disabledDicePoolsStore, key)) return;
    composerState.selectedPoolKeys = composerState.selectedPoolKeys.includes(key)
        ? composerState.selectedPoolKeys.filter(k => k !== key)
        : [...composerState.selectedPoolKeys, key];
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

function onPoolCardClick(e: MouseEvent, poolKey: DicePoolKey, title: string, available: number): void {
    if ($isEditMode) return;
    if (!isDicePoolAllowed($disabledDicePoolsStore, poolKey)) return;
    if (available <= 0) return;
    if (composerState?.isOpen) {
        selectPool(poolKey);
        return;
    }
    const setup = buildDicePoolSetup(actor, poolKey, title);
    if (e.shiftKey) {
        openComposer(setup, actor);
    } else {
        void executeProcedure(setup, actor as never);
    }
}

async function togglePoolPermission(poolKey: DicePoolKey): Promise<void> {
    const disabledPools = getDisabledDicePools($disabledDicePoolsStore);
    const nextDisabledPools = disabledPools.includes(poolKey)
        ? disabledPools.filter((key) => key !== poolKey)
        : [...disabledPools, poolKey];

    try {
        // The flag store persists every change itself (render:false), so the UI
        // state and the stored flag can't diverge and the sheet isn't re-mounted.
        disabledDicePoolsStore.set(nextDisabledPools);
        await actor.setFlag("sr3e", FLAGS.ACTOR.DISABLED_DICE_POOLS, nextDisabledPools);
    } catch (error) {
        console.error(`SR3E | Could not change dice pool permission for "${actor.name}"`, error);
        ui.notifications.error(`Could not change dice pool permission for "${actor.name}". See the console for details.`);
    }
}

function poolAllowed(poolKey: DicePoolKey): boolean {
    return isDicePoolAllowed($disabledDicePoolsStore, poolKey);
}

function poolClass(key: DicePoolKey): string {
    if ($isEditMode) return "attribute-value";
    if (!composerState?.isOpen) return "attribute-value button";
    if (composerState.selectedPoolKeys.includes(key)) return "attribute-value button pool-active";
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

function updatePoolValue(key: string, value: number): void {
    if (key === "task") taskValue.set(value);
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
    astralValue.set(computeDerivedDicePoolValue("astral", { intelligence: int, quickness: 0, strength: str, willpower: wil, charisma: cha, magic: 0, initiationGrade: $initiationGrade }));
    astralCombatValue.set(computeDerivedDicePoolValue("astralCombat", { intelligence: int, quickness: 0, strength: 0, willpower: wil, charisma: cha, magic: 0 }));
    spellValue.set(computeDerivedDicePoolValue("spell", { intelligence: int, quickness: 0, strength: str, willpower: wil, charisma: 0, magic: mag }));
    athleticsValue.set(computeDerivedDicePoolValue("athletics", { intelligence: 0, quickness: qck, strength: str, willpower: 0, charisma: 0, magic: 0 }));
    socialValue.set(computeDerivedDicePoolValue("social", { intelligence: int, quickness: 0, strength: 0, willpower: 0, charisma: cha, magic: 0 }));
});

const garageStore = storeManager.GetROStore<GarageEntry[]>(actor, "garage");

$effect(() => {
    const riggingEntry = $garageStore.find((entry) => entry.seated && entry.jackedIn) ?? null;
    const rcDeck = riggingEntry ? (actor as any).items?.get(riggingEntry.vcrId) : null;
    controlValue.set(
        rcDeck ? $reaction + Number(rcDeck.system?.level ?? 0) * 2 : 0,
    );
});
</script>

<Foldout label={localize(localization.dicePools)} collapsible={false}>
    {#snippet headerActions()}
        {#if $isEditMode}
            <SectionSelectionMenu
                label={localize(localization.customizeDisplay)}
                hint={localize(localization.poolPermissionHint)}
                options={poolMenuOptions}
                onToggle={(key) => void togglePoolPermission(key as DicePoolKey)}
                onValueChange={updatePoolValue}
            />
        {/if}
    {/snippet}
    <div class="stat-card-grid">
        {#if $isEditMode || poolAllowed("combat")}
            <StatCard label={localize(localization?.combat)} description={localize(localization?.combatDescription)} onclick={!$isEditMode ? (e) => onPoolCardClick(e, "combat", localize(localization?.combat), combatAvail) : undefined}>
                <span class={poolClass("combat")}>{combatAvail}</span>
            </StatCard>
        {/if}

        {#if $isEditMode || poolAllowed("control")}
            <StatCard label={localize(localization?.control)} description={localize(localization?.controlDescription)} onclick={!$isEditMode ? (e) => onPoolCardClick(e, "control", localize(localization?.control), controlAvail) : undefined}>
                <span class={poolClass("control")}>{controlAvail}</span>
            </StatCard>
        {/if}

        {#if $isEditMode || poolAllowed("astral")}
            <StatCard label={localize(localization?.astral)} description={localize(localization?.astralDescription)} onclick={!$isEditMode ? (e) => onPoolCardClick(e, "astral", localize(localization?.astral), astralAvail) : undefined}>
                <span class={poolClass("astral")}>{astralAvail}</span>
            </StatCard>
        {/if}
        {#if $isEditMode || poolAllowed("astralCombat")}
            <StatCard label={localize(localization?.astralCombat)} description={localize(localization?.astralCombatDescription)} onclick={!$isEditMode ? (e) => onPoolCardClick(e, "astralCombat", localize(localization?.astralCombat), astralCombatAvail) : undefined}>
                <span class={poolClass("astralCombat")}>{astralCombatAvail}</span>
            </StatCard>
        {/if}
        {#if $isEditMode || poolAllowed("spell")}
            <StatCard label={localize(localization?.spell)} description={localize(localization?.spellDescription)} onclick={!$isEditMode ? (e) => onPoolCardClick(e, "spell", localize(localization?.spell), spellAvail) : undefined}>
                <span class={poolClass("spell")}>{spellAvail}</span>
            </StatCard>
        {/if}

        {#if $isEditMode || poolAllowed("athletics")}
            <StatCard label={localize(localization?.athletics)} description={localize(localization?.athleticsDescription)} onclick={!$isEditMode ? (e) => onPoolCardClick(e, "athletics", localize(localization?.athletics), athleticsAvail) : undefined}>
                <span class={poolClass("athletics")}>{athleticsAvail}</span>
            </StatCard>
        {/if}

        {#if $isEditMode || poolAllowed("social")}
            <StatCard label={localize(localization?.social)} description={localize(localization?.socialDescription)} onclick={!$isEditMode ? (e) => onPoolCardClick(e, "social", localize(localization?.social), socialAvail) : undefined}>
                <span class={poolClass("social")}>{socialAvail}</span>
            </StatCard>
        {/if}

        {#if $isEditMode || poolAllowed("hacking")}
            <StatCard label={localize(localization?.hacking)} description={localize(localization?.hackingDescription)} onclick={!$isEditMode ? (e) => onPoolCardClick(e, "hacking", localize(localization?.hacking), hackingAvail) : undefined}>
                <span class={poolClass("hacking")}>{hackingAvail}</span>
            </StatCard>
        {/if}

        {#if $isEditMode || poolAllowed("task")}
            <StatCard label={localize(localization?.task)} description={localize(localization?.taskDescription)} onclick={!$isEditMode ? (e) => onPoolCardClick(e, "task", localize(localization?.task), taskAvail) : undefined}>
                <span class={poolClass("task")}>{taskAvail}</span>
            </StatCard>
        {/if}

        {#each focusPools as focusPool (focusPool.id)}
            <StatCard label={focusPool.name} onclick={composerState?.isOpen ? () => onFocusCardClick(focusPool) : undefined}>
                <span class={focusClass(`focus:${focusPool.id}`)}>{focusPool.available}</span>
            </StatCard>
        {/each}
    </div>
</Foldout>
