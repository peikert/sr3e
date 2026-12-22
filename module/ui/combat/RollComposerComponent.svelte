<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { writable } from "svelte/store";
import { sumMods, poolCap, upsertMod, removeMod } from "../../services/combat/modifierList";
import { computeDefaulting, defaultingAttributeRating } from "../../services/combat/defaultingRules";
import { resolveLinkedSkill, listDefaultingCandidates, type DefaultingCandidate } from "../../services/combat/procedures/resolveLinkedSkill";
import { difficultyLabel } from "../../services/combat/procedures/composerHelpers";
import {
    getComposerState,
    clearComposerState,
} from "../../services/combat/procedures/composerService.svelte";
import { executeProcedure } from "../../services/combat/orchestration/executeProcedure";
import { spendProcedureFocus, spendProcedurePool } from "../../services/combat/procedures/poolSpend";
import { availablePoolDice } from "../../services/combat/poolAvailability";
import { MAGIC_DEFENSE_FLAG, availablePoolAfterDefense, availableSorceryDice, readMagicDefense } from "../../services/spells/magicDefenseAccess";
import { reservedDefenseDice } from "../../services/spells/magicDefense";
import { isCombatActive } from "../../services/combat/combatState";
import { DICE_POOL_KEYS, isDicePoolAllowed, isDicePoolKey } from "../../services/combat/dicePoolPermissions";
import { FLAGS } from "../../constants/flags";
import { localize } from "../../services/utilities";
import type { IStoreManager } from "../../utilities/IStoreManager";
import { StoreManager } from "../../utilities/StoreManager.svelte";
import type { ProcedureSetup } from "../../services/combat/procedures/simpleSetups";
import type { RollState, Modifier } from "../../services/combat/engine/types";

const p = $props<{ actor?: unknown; actorId?: string; onClose?: () => void | Promise<void>; shouldClearState?: () => boolean }>();
const hasActorProp = untrack(() => !!p.actor);
const actor = untrack(() => p.actor) as any ?? { uuid: "sr3e-roll-composer-test", id: "sr3e-roll-composer-test", system: { karma: { karmaPool: { value: 0 } } } };
const actorId = untrack(() => p.actorId ?? actor.id ?? "sr3e-roll-composer-test");

const storeManager = StoreManager.Instance as IStoreManager;
if (hasActorProp) storeManager.Subscribe(actor);

const karmaPoolStore = hasActorProp
    ? storeManager.GetRWStore<number>(actor, "karma.karmaPool.value")
    : writable(0);
const disabledDicePoolsStore = hasActorProp
    ? storeManager.GetFlagStore<unknown>(actor, FLAGS.ACTOR.DISABLED_DICE_POOLS, undefined)
    : writable(undefined);
const magicDefenseStore = hasActorProp
    ? storeManager.GetFlagStore<unknown>(actor, MAGIC_DEFENSE_FLAG, undefined)
    : writable(undefined);

const composerState = getComposerState(actorId);

let setup: ProcedureSetup | null = $state(null);
let targetNumber = $state(4);
// User-editable modifiers only (add/remove/adjust). The auto-computed
// defaulting modifier is layered on top via the `modifiers` derived below —
// it must never live in this array, since defaultingResult itself reads
// baseModifiers (for the pre-default TN >= 8 guard) and writing the
// defaulting mod back into the same array it depends on would loop.
let baseModifiers: Modifier[] = $state([]);
let poolDiceByKey: Record<string, number> = $state({});
let showPoolMenu = $state(false);
let focusDice = $state(0);
let karmaDice = $state(0);
let isDefaulting = $state(false);
let selectedForce = $state(1);
let selectedDamageLevel = $state("m");
let combatActive = $state(isCombatActive());
// "" means default straight to the linked attribute; otherwise a
// linkedSkillId-shaped value ("skillId" or "skillId::specIndex") picked
// from defaultingCandidates.
let selectedDefaultCandidateId = $state("");

const DEFAULTING_MOD_ID = "defaulting-attribute";

// Defaulting is always a choice among linked attribute / sibling skill /
// sibling specialization (SR3E p.84) — shown whenever Defaulting mode is
// selected, regardless of whether the current skill itself has dice.
const showDefaultingPicker = $derived(isDefaulting);
const linkedAttributeRating = $derived(
    setup?.defaultingAttributeKey ? defaultingAttributeRating(actor, setup.defaultingAttributeKey) : null,
);
const linkedAttributeLabel = $derived.by(() => {
    const key = setup?.defaultingAttributeKey;
    if (!key) return "";
    const translation = (CONFIG.SR3E.ATTRIBUTES as Record<string, string> | undefined)?.[key];
    return translation ? localize(translation) : key;
});

const defaultingCandidates = $derived.by<DefaultingCandidate[]>(() => {
    if (!showDefaultingPicker || !setup?.defaultingAttributeKey) return [];
    return listDefaultingCandidates(actor, setup.defaultingAttributeKey, setup.defaultingExcludeSkillId ?? null);
});

const defaultingResult = $derived.by(() => {
    if (!isDefaulting || !setup) return null;
    const attrKey = setup.defaultingAttributeKey ?? null;
    const caller = { system: actor.system, getFlag: () => $magicDefenseStore };
    const nonDefaultingMods = [...baseModifiers, ...composerState.programModifiers];

    if (selectedDefaultCandidateId) {
        if (!defaultingCandidates.some(candidate => candidate.linkedSkillId === selectedDefaultCandidateId)) {
            return { mode: "none" as const, dice: 0, mods: [] };
        }
        const resolved = resolveLinkedSkill(actor, selectedDefaultCandidateId);
        if (resolved) return computeDefaulting(resolved.skill, resolved.specIndex, resolved.linkedAttribute, caller, targetNumber, nonDefaultingMods, setup.openTest);
        return { mode: "none" as const, dice: 0, mods: [] };
    }

    if (!attrKey) return null;
    return computeDefaulting(null, null, attrKey, caller, targetNumber, nonDefaultingMods, setup.openTest);
});

const defaultingMod = $derived.by<Modifier | null>(() => {
    if (!defaultingResult || defaultingResult.mode === "none") return null;
    const base = defaultingResult.mods[0];
    if (!base) return null;
    return { id: DEFAULTING_MOD_ID, name: base.name, value: base.value, poolCap: base.poolCap, forbidPool: base.forbidPool };
});

const modifiers = $derived<Modifier[]>([
    ...baseModifiers,
    ...(defaultingMod ? [defaultingMod] : []),
    ...composerState.programModifiers,
]);
const visibleModifiers = $derived(modifiers.filter(mod => mod.poolCap === undefined || mod.value !== 0));

const modifiersTotal = $derived(sumMods(modifiers));
const poolDiceCap = $derived(poolCap(modifiers));
const drainPowerModifier = $derived(modifiers.find(mod => mod.id === "drain-power")?.value ?? 0);
const finalTN = $derived(Math.max(2, targetNumber + modifiersTotal));
const difficulty = $derived(difficultyLabel(finalTN));
// Defaulting was requested but SR3E p.85's TN>=8-before-defaulting guard
// blocked it (computeDefaulting returned mode "none") — rolling now would
// silently use the linked skill's own (0) rating with no defaulting bonus
// at all, which is never what the player intended by selecting Defaulting.
const defaultingBlocked = $derived(isDefaulting && (!defaultingResult || defaultingResult.mode === "none"));
const canSubmit = $derived(finalTN >= 2 && !!setup && !defaultingBlocked && !setup.blockReason);
const effectiveDice = $derived.by(() => {
    if (isDefaulting) return defaultingResult?.mode !== "none" ? (defaultingResult?.dice ?? 0) : 0;
    if (setup?.sorceryBaseDice !== undefined) {
        return Math.max(0, availableSorceryDice({ getFlag: () => $magicDefenseStore }, { type: "skill", name: "Sorcery" }, setup.sorceryBaseDice)
            + (setup.sorceryBonusDice ?? 0));
    }
    return setup?.rollState.dice ?? 0;
});
const poolForbidden = $derived(!!defaultingMod?.forbidPool);
const karmaCost = $derived(Math.round(0.5 * karmaDice * (karmaDice + 1)));
const karmaBalance = $derived($karmaPoolStore ?? 0);
const maxAffordable = $derived(
    karmaBalance > 0 ? Math.floor((-1 + Math.sqrt(1 + 8 * karmaBalance)) * 0.5) : 0
);
const karmaCap = $derived(Math.min(maxAffordable, effectiveDice));
const poolDice = $derived(
    composerState.selectedPoolKeys.reduce((sum, key) => sum + (poolDiceByKey[key] ?? 0), 0)
);
function rawPoolAvailable(key: string): number {
    const pool = (actor.system as any)?.dicePools?.[key];
    const defense = key === "spell" ? readMagicDefense({ getFlag: () => $magicDefenseStore }) : null;
    const value = defense && reservedDefenseDice(defense).spellPool > 0
        ? pool?.total ?? ((pool?.value ?? 0) + (pool?.mod ?? 0))
        : pool?.value;
    const raw = defense
        ? availablePoolAfterDefense(value, pool?.spent, key, defense, combatActive)
        : availablePoolDice(value, pool?.spent, combatActive);
    const cap = composerState.poolAvailableOverrides?.[key];
    return cap != null ? Math.min(raw, cap) : raw;
}

function refreshCombatAvailability(active = isCombatActive()): void {
    combatActive = active;
    if (!setup) return;
    composerState.focusOptions = (setup.poolOptions ?? []).map(option => {
        const item = option.itemId ? actor.items?.get?.(option.itemId) : null;
        return {
            key: option.key,
            label: option.label,
            available: item
                ? availablePoolDice(item.system?.force, item.system?.dice?.spent, combatActive)
                : availablePoolDice(option.available, 0, combatActive),
        };
    });
    const selectedFocus = composerState.focusOptions.find(option => option.key === composerState.selectedFocusKey);
    composerState.focusAvailable = selectedFocus?.available ?? 0;
}

const combatHookId = Hooks.on("updateCombat", refreshCombatAvailability);
const deleteCombatHookId = Hooks.on("deleteCombat", () => refreshCombatAvailability(false));
// Defaulting's pool cap applies to the combined pool dice, not per pool.
function poolMax(key: string): number {
    const available = rawPoolAvailable(key);
    if (!Number.isFinite(poolDiceCap)) return available;
    const others = poolDice - (poolDiceByKey[key] ?? 0);
    return Math.max(0, Math.min(available, poolDiceCap - others));
}
const poolLabel = (key: string) => localize((CONFIG.SR3E.DICE_POOLS as Record<string, string>)[key] ?? key);
const focusAvailable = $derived(composerState.focusAvailable);
const forceControl = $derived(setup?.forceControl ?? null);
const forceMin = $derived(forceControl?.min ?? 1);
const forceMax = $derived(forceControl?.max ?? 1);
const damageLevelControl = $derived(setup?.damageLevelControl ?? null);
const selectedFocusLabel = $derived(
    composerState.focusOptions.find(option => option.key === composerState.selectedFocusKey)?.label ?? composerState.selectedFocusKey
);

$effect(() => {
    if (poolForbidden) {
        if (poolDice > 0) poolDiceByKey = {};
        return;
    }
    for (const key of composerState.selectedPoolKeys) {
        const max = poolMax(key);
        if ((poolDiceByKey[key] ?? 0) > max) poolDiceByKey[key] = max;
    }
});
$effect(() => { if (focusDice > focusAvailable) focusDice = Math.max(0, focusAvailable); });
$effect(() => { if (isDefaulting && focusDice > 0) focusDice = 0; });
$effect(() => { if (karmaDice > karmaCap) karmaDice = Math.max(0, karmaCap); });
$effect(() => { if (!showDefaultingPicker && selectedDefaultCandidateId) selectedDefaultCandidateId = ""; });

export function open(newSetup: ProcedureSetup): void {
    setup = newSetup;
    // Never display a base TN under 2, regardless of what the setup
    // supplied — mirrors the decrement button's own floor below.
    targetNumber = Math.max(2, newSetup.rollState.targetNumber);
    const woundPenalty = Number((actor.system as any)?.health?.penalty?.value ?? 0);
    baseModifiers = [
        ...(newSetup.rollState.modifiers ?? []),
        ...(woundPenalty > 0 ? [{ id: "wound-penalty", name: "Wound Penalty", value: woundPenalty }] : []),
    ];
    poolDiceByKey = {};
    showPoolMenu = false;
    focusDice = 0;
    karmaDice = 0;
    selectedForce = newSetup.forceControl?.value ?? 1;
    selectedDamageLevel = newSetup.damageLevelControl?.value ?? "m";
    // Required requests cannot be switched back to a regular roll; item-configured
    // defaulting is only preselected and remains optional.
    isDefaulting = newSetup.defaultingRequired ?? newSetup.itemDefaultsOnRoll ?? false;
    selectedDefaultCandidateId = newSetup.defaultingPreselectedSkillId ?? "";
    composerState.isOpen = true;
    composerState.programModifiers = [];
    composerState.selectedFocusKey = null;
    composerState.focusAvailable = 0;
    composerState.focusOptions = (newSetup.poolOptions ?? []).map(option => ({
        key: option.key,
        label: option.label,
        available: option.available,
    }));
    composerState.poolAvailableOverrides = newSetup.poolAvailableOverrides ?? null;

    if (newSetup.initialPoolKey && isDicePoolKey(newSetup.initialPoolKey) && isDicePoolAllowed($disabledDicePoolsStore, newSetup.initialPoolKey)) {
        composerState.selectedPoolKeys = [newSetup.initialPoolKey];
    } else {
        composerState.selectedPoolKeys = [];
    }
}

// Pools still offered by "Add dice pool": allowed, not yet added, and with dice left.
const poolChoices = $derived.by(() => {
    if (!composerState.isOpen) return [];
    return DICE_POOL_KEYS
        .filter(key => isDicePoolAllowed($disabledDicePoolsStore, key) && !composerState.selectedPoolKeys.includes(key))
        .map(key => ({ key, label: poolLabel(key), available: poolMax(key) }))
        .filter(choice => choice.available > 0);
});

function addPool(key: string): void {
    composerState.selectedPoolKeys = [...composerState.selectedPoolKeys, key];
    showPoolMenu = false;
}

function removePool(key: string): void {
    composerState.selectedPoolKeys = composerState.selectedPoolKeys.filter(k => k !== key);
    poolDiceByKey[key] = 0;
}

async function onFireModeChange(mode: string): Promise<void> {
    const control = setup?.fireModeControl;
    if (!control || mode === control.value) return;
    const next = await control.onChange(mode);
    const isFireMod = (m: { id?: string; name: string }) => m.name === "recoil" || m.id === "multi-target";
    const rebuilt = (next.rollState.modifiers ?? []).filter(isFireMod);
    baseModifiers = [...baseModifiers.filter(m => !isFireMod(m)), ...rebuilt];
    setup = next;
}

function onReset(): void {
    targetNumber = 4;
    baseModifiers = [];
    poolDiceByKey = {};
    showPoolMenu = false;
    focusDice = 0;
    karmaDice = 0;
    selectedForce = setup?.forceControl?.value ?? 1;
    selectedDamageLevel = setup?.damageLevelControl?.value ?? "m";
    isDefaulting = setup?.defaultingRequired ?? false;
    selectedDefaultCandidateId = "";
    composerState.selectedPoolKeys = [];
    composerState.selectedFocusKey = null;
    composerState.focusAvailable = 0;
    composerState.programModifiers = [];
}

function onClose(): void {
    composerState.isOpen = false;
    composerState.selectedPoolKeys = [];
    composerState.selectedFocusKey = null;
    composerState.poolAvailableOverrides = null;
    composerState.programModifiers = [];
    setup = null;
    void p.onClose?.();
}

async function onConfirm(): Promise<void> {
    if (!setup || !canSubmit) return;
    const usedPools = composerState.selectedPoolKeys
        .map(key => ({ key, dice: poolDiceByKey[key] ?? 0 }))
        .filter(entry => entry.dice > 0);
    if (usedPools.some(entry => !isDicePoolKey(entry.key) || !isDicePoolAllowed($disabledDicePoolsStore, entry.key))) {
        ui.notifications.warn(localize(CONFIG.SR3E.DICE_POOLS.poolNotAllowedWarning));
        return;
    }
    if (usedPools.some(entry => entry.dice > rawPoolAvailable(entry.key))) {
        ui.notifications.warn(localize(CONFIG.SR3E.DICE_POOLS.poolAvailabilityChanged));
        return;
    }
    const poolKey = usedPools.map(entry => `${entry.key} ${entry.dice}`).join(", ");

    const currentSetup = withSelectedSpellOptions(setup, selectedForce, selectedDamageLevel);
    const finalState: RollState = {
        dice: effectiveDice,
        poolDice,
        focusDice,
        focusKey: composerState.selectedFocusKey ?? undefined,
        focusLabel: selectedFocusLabel ?? undefined,
        karmaDice,
        targetNumber,
        modifiers,
    };

    const focusKey = composerState.selectedFocusKey;
    const usedFocus = focusDice;
    const usedKarma = karmaCost;

    composerState.isOpen = false;
    composerState.selectedPoolKeys = [];
    composerState.selectedFocusKey = null;
    composerState.programModifiers = [];
    setup = null;
    poolDiceByKey = {};
    showPoolMenu = false;

    await p.onClose?.();

    const updates: Record<string, unknown> = {};
    for (const entry of usedPools) {
        Object.assign(updates, await spendProcedurePool(actor, entry.key, entry.dice));
    }
    await spendProcedureFocus(actor, focusKey, usedFocus);
    if (usedKarma > 0) {
        updates["system.karma.karmaPool.value"] = Math.max(0, karmaBalance - usedKarma);
    }
    if (Object.keys(updates).length > 0) {
        await actor.update?.(updates, { render: false });
    }

    const targets = typeof game !== "undefined"
        ? Array.from((game.user as any)?.targets ?? [])
        : [];
    await executeProcedure(currentSetup, actor, { targets: targets as never[], rollState: finalState, poolKey: poolKey ?? undefined, advanced: true });
}

function withSelectedSpellOptions(base: ProcedureSetup, force: number, damageLevel: string): ProcedureSetup {
    if (!base.extraOptions?.spell) return base;
    const bounded = base.forceControl
        ? Math.min(Math.max(force, base.forceControl.min), base.forceControl.max)
        : force;
    const level = base.damageLevelControl ? damageLevel : (base.extraOptions.spell as Record<string, unknown>).damageLevel;
    return {
        ...base,
        forceControl: base.forceControl ? { ...base.forceControl, value: bounded } : undefined,
        damageLevelControl: base.damageLevelControl ? { ...base.damageLevelControl, value: String(level) } : undefined,
        extraOptions: {
            ...base.extraOptions,
            spell: { ...(base.extraOptions.spell as Record<string, unknown>), force: bounded, damageLevel: level },
        },
        exportFn: () => {
            const ctx = base.exportFn();
            return {
                ...ctx,
                next: {
                    ...ctx.next,
                    args: { ...ctx.next.args, force: bounded, damageLevel: level },
                },
            };
        },
    };
}

function addMod(): void {
    baseModifiers = upsertMod(baseModifiers, { id: `manual-${Date.now()}`, name: "modifier", value: 0 });
}

function removeModById(id: string): void {
    baseModifiers = removeMod(baseModifiers, id);
}

onDestroy(() => {
    Hooks.off("updateCombat", combatHookId);
    Hooks.off("deleteCombat", deleteCombatHookId);
    if (p.shouldClearState?.() ?? true) clearComposerState(actorId);
    if (hasActorProp) storeManager.Unsubscribe(actor);
});
</script>

{#if composerState.isOpen && setup}
<div class="sheet-card-component roll-composer-panel">
    <div class="sheet-card-shadow"></div>
    <div class="sheet-card-outline">
        <div class="sheet-card-displayarea"></div>

        <!-- Header: title, roll type, reset/close -->
        <div class="attribute-card composer-unit">
            <div class="attribute-card-shadow"></div>
            <div class="attribute-card-outline">
                <div class="attribute-card-displayarea"></div>
                <div class="roll-composer-header">
                    <h2 class="roll-composer-title">{setup.title}</h2>
                    <div class="roll-composer-header-actions">
                        <button class="composer-btn-reset" onclick={onReset} title="Reset">↺</button>
                        <button class="composer-btn-close" onclick={onClose} title="Close">✕</button>
                    </div>
                    <p class="composer-unit-meta">{localize(CONFIG.SR3E.COMMON.baseDice)}: {effectiveDice}</p>
                </div>
                {#if setup.defaultingAttributeKey && !setup.defaultingRequired}
                <select bind:value={isDefaulting} class="roll-composer-type-select">
                    <option value={false}>Regular roll</option>
                    <option value={true}>Defaulting</option>
                </select>
                {/if}
            </div>
        </div>

        {#if showDefaultingPicker}
        <!-- Default to the linked attribute or an eligible related skill. -->
        <div class="attribute-card composer-unit">
            <div class="attribute-card-shadow"></div>
            <div class="attribute-card-outline">
                <div class="attribute-card-displayarea"></div>
                <h3 class="no-margin">Default To</h3>
                <select bind:value={selectedDefaultCandidateId} class="roll-composer-type-select">
                    <option value="">{localize(CONFIG.SR3E.COMMON.linkedDefaultAttribute)}: {linkedAttributeLabel} ({linkedAttributeRating ?? 0})</option>
                    {#each defaultingCandidates as candidate (candidate.linkedSkillId)}
                        <option value={candidate.linkedSkillId}>{candidate.label} ({candidate.rating})</option>
                    {/each}
                </select>
                {#if !selectedDefaultCandidateId && linkedAttributeRating === null}
                    <p class="composer-unit-meta composer-unit-meta--warning">{localize(CONFIG.SR3E.COMMON.defaultAttributeUnavailable)}</p>
                {/if}
                {#if setup.openTest && defaultingMod}
                    <p class="composer-unit-meta">Open test: subtract {defaultingMod.value} from the highest die.</p>
                {/if}
                {#if setup.openTest && defaultingBlocked}
                    <p class="composer-unit-meta composer-unit-meta--warning">Can't default: the selected skill is unavailable.</p>
                {/if}
            </div>
        </div>
        {/if}

        {#if !setup.openTest}
        {#if forceControl}
        <!-- Spell Force -->
        <div class="attribute-card composer-unit">
            <div class="attribute-card-shadow"></div>
            <div class="attribute-card-outline">
                <div class="attribute-card-displayarea"></div>
                <h3 class="no-margin">Force</h3>
                <p class="composer-unit-meta composer-unit-meta--center">Max: {forceMax}</p>
                <div class="composer-counter">
                    <button class="composer-hud-btn" onclick={() => selectedForce = Math.max(forceMin, selectedForce - 1)} aria-label="Decrease Force">
                        <i class="fa-solid fa-minus"></i>
                    </button>
                    <h1 class="counter-value">{selectedForce}</h1>
                    <button class="composer-hud-btn" onclick={() => selectedForce = Math.min(forceMax, selectedForce + 1)} aria-label="Increase Force">
                        <i class="fa-solid fa-plus"></i>
                    </button>
                </div>
            </div>
        </div>
        {/if}

        {#if setup.fireModeControl}
        <!-- Weapon fire mode (persisted on the item) -->
        <div class="attribute-card composer-unit">
            <div class="attribute-card-shadow"></div>
            <div class="attribute-card-outline">
                <div class="attribute-card-displayarea"></div>
                <h3 class="no-margin">Fire Mode</h3>
                <select value={setup.fireModeControl.value} onchange={(e) => onFireModeChange((e.currentTarget as HTMLSelectElement).value)} class="roll-composer-type-select">
                    {#each setup.fireModeControl.options as option (option.value)}
                        <option value={option.value}>{option.label}</option>
                    {/each}
                </select>
            </div>
        </div>
        {/if}

        {#if damageLevelControl}
        <!-- Spell Damage Level -->
        <div class="attribute-card composer-unit">
            <div class="attribute-card-shadow"></div>
            <div class="attribute-card-outline">
                <div class="attribute-card-displayarea"></div>
                <h3 class="no-margin">Damage Level</h3>
                <select bind:value={selectedDamageLevel} class="roll-composer-type-select">
                    {#each damageLevelControl.options as option (option.value)}
                        <option value={option.value}>{option.label}</option>
                    {/each}
                </select>
            </div>
        </div>
        {/if}

        <!-- Target Number -->
        <div class="attribute-card composer-unit">
            <div class="attribute-card-shadow"></div>
            <div class="attribute-card-outline">
                <div class="attribute-card-displayarea"></div>
                <h3 class="no-margin">Target Number</h3>
                <p class="composer-unit-meta composer-unit-meta--center">{difficulty} · Final: {finalTN}</p>
                {#if setup.kind === "spell-drain"}
                    <p class="composer-unit-meta composer-unit-meta--center">
                        Drain Power Modifier: {drainPowerModifier > 0 ? `+${drainPowerModifier}` : drainPowerModifier}
                    </p>
                    <p class="composer-unit-meta composer-unit-meta--final-tn">Final Drain T.N.: {finalTN}</p>
                {/if}
                <div class="composer-counter">
                    <button class="composer-hud-btn" onclick={() => targetNumber = Math.max(2, targetNumber - 1)} aria-label="Decrease TN">
                        <i class="fa-solid fa-minus"></i>
                    </button>
                    <h1 class="counter-value">{targetNumber}</h1>
                    <button class="composer-hud-btn" onclick={() => targetNumber++} aria-label="Increase TN">
                        <i class="fa-solid fa-plus"></i>
                    </button>
                </div>
                {#if defaultingBlocked}
                    <p class="composer-unit-meta composer-unit-meta--center composer-unit-meta--warning">
                        Can't default: the selected skill is unavailable or TN is 8 or higher before the defaulting modifier.
                    </p>
                {/if}
            </div>
        </div>

        <!-- T.N. Modifiers -->
        <div class="attribute-card composer-unit">
            <div class="attribute-card-shadow"></div>
            <div class="attribute-card-outline">
                <div class="attribute-card-displayarea"></div>
                <div class="composer-unit-row">
                    <h3 class="no-margin">T.N. Modifiers</h3>
                    <span class="composer-unit-meta">Total: {modifiersTotal > 0 ? `+${modifiersTotal}` : modifiersTotal}</span>
                </div>
                {#if setup.kind === "resistance"}
                    <p class="composer-unit-meta composer-unit-meta--final-tn">Final Target Number: {finalTN}</p>
                {/if}
                <button class="composer-hud-btn composer-hud-btn--add" onclick={addMod}>
                    <span>Add</span>
                </button>
                {#each visibleModifiers as mod (mod.id ?? mod.name)}
                    {@const isAuto = mod.id === DEFAULTING_MOD_ID || mod.id?.startsWith("program-")}
                    <div class="mod-row">
                        <input class="mod-name" bind:value={mod.name} readonly={isAuto} disabled={isAuto} />
                        <div class="composer-counter composer-counter--compact">
                            <button class="composer-hud-btn" aria-label="-1" onclick={() => mod.value--} disabled={isAuto}>
                                <i class="fa-solid fa-minus"></i>
                            </button>
                            <h1 class="counter-value counter-value--sm">{mod.value}</h1>
                            <button class="composer-hud-btn" aria-label="+1" onclick={() => mod.value++} disabled={isAuto}>
                                <i class="fa-solid fa-plus"></i>
                            </button>
                        </div>
                        {#if !isAuto}
                            <button class="composer-hud-btn composer-hud-btn--danger" onclick={() => removeModById(mod.id ?? mod.name)} aria-label="Remove">
                                <i class="fa-solid fa-xmark"></i>
                            </button>
                        {/if}
                    </div>
                {/each}
            </div>
        </div>
        {/if}

        <!-- Dice Pools: one tile per added pool. Hidden only when defaulting
             fully forbids pools (skill-to-attribute); skill/specialization
             defaulting still allows pools, capped via poolMax. -->
        {#if !poolForbidden}
            {#each composerState.selectedPoolKeys as key (key)}
                <div class="attribute-card composer-unit composer-unit--pool-active">
                    <div class="attribute-card-shadow"></div>
                    <div class="attribute-card-outline">
                        <div class="attribute-card-displayarea"></div>
                        <div class="composer-unit-row">
                            <h3 class="no-margin">{poolLabel(key)}</h3>
                            <span class="composer-unit-meta">Available: {poolMax(key)}</span>
                            <button class="composer-btn-close" onclick={() => removePool(key)} title="Remove" aria-label="Remove pool">✕</button>
                        </div>
                        <div class="composer-counter composer-counter--compact">
                            <button class="composer-hud-btn" aria-label="Fewer dice" onclick={() => poolDiceByKey[key] = Math.max(0, (poolDiceByKey[key] ?? 0) - 1)}>
                                <i class="fa-solid fa-minus"></i>
                            </button>
                            <h1 class="counter-value counter-value--sm">{poolDiceByKey[key] ?? 0}</h1>
                            <button class="composer-hud-btn" aria-label="More dice" onclick={() => poolDiceByKey[key] = Math.min(poolMax(key), (poolDiceByKey[key] ?? 0) + 1)}>
                                <i class="fa-solid fa-plus"></i>
                            </button>
                        </div>
                    </div>
                </div>
            {/each}
                {#if poolChoices.length > 0}
                    <div class="attribute-card composer-unit composer-unit--hint">
                        <div class="attribute-card-shadow"></div>
                        <div class="attribute-card-outline">
                            <div class="attribute-card-displayarea"></div>
                            <button class="composer-add-pool" onclick={() => showPoolMenu = !showPoolMenu}>
                                <i class="fa-solid fa-plus"></i> Add dice pool
                            </button>
                            {#if showPoolMenu}
                                <div class="composer-pool-picker">
                                    {#each poolChoices as choice (choice.key)}
                                        <button class="composer-pool-choice" onclick={() => addPool(choice.key)}>
                                            {choice.label} ({choice.available})
                                        </button>
                                    {/each}
                                </div>
                            {/if}
                        </div>
                    </div>
            {/if}
        {/if}

        {#if !isDefaulting && composerState.selectedFocusKey}
            <div class="attribute-card composer-unit composer-unit--pool-active">
                <div class="attribute-card-shadow"></div>
                <div class="attribute-card-outline">
                    <div class="attribute-card-displayarea"></div>
                    <div class="composer-unit-row">
                        <h3 class="no-margin">{selectedFocusLabel}</h3>
                        <span class="composer-unit-meta">Available: {focusAvailable}</span>
                    </div>
                    <div class="composer-counter composer-counter--compact">
                        <button class="composer-hud-btn" aria-label="-1" onclick={() => focusDice = Math.max(0, focusDice - 1)}>
                            <i class="fa-solid fa-minus"></i>
                        </button>
                        <h1 class="counter-value counter-value--sm">{focusDice}</h1>
                        <button class="composer-hud-btn" aria-label="+1" onclick={() => focusDice = Math.min(focusAvailable, focusDice + 1)}>
                            <i class="fa-solid fa-plus"></i>
                        </button>
                    </div>
                </div>
            </div>
        {/if}

        <!-- Karma dice double the character's base skill/attribute dice, so a
             roll with no base dice (e.g. Dodge, which is Combat-Pool-only)
             can never have any to add — hide the control instead of showing
             a permanently-stuck-at-zero one. -->
        {#if !isDefaulting && (setup?.rollState.dice ?? 0) > 0}
            <div class="attribute-card composer-unit">
                <div class="attribute-card-shadow"></div>
                <div class="attribute-card-outline">
                    <div class="attribute-card-displayarea"></div>
                    <div class="composer-unit-row">
                        <h3 class="no-margin">Karma</h3>
                        <span class="composer-unit-meta">Pool: {karmaBalance} · Cost: {karmaCost}</span>
                    </div>
                    <div class="composer-counter composer-counter--compact">
                        <button class="composer-hud-btn" aria-label="-1" onclick={() => karmaDice = Math.max(0, karmaDice - 1)}>
                            <i class="fa-solid fa-minus"></i>
                        </button>
                        <h1 class="counter-value counter-value--sm">{karmaDice}</h1>
                        <button class="composer-hud-btn" aria-label="+1" onclick={() => karmaDice = Math.min(karmaCap, karmaDice + 1)}>
                            <i class="fa-solid fa-plus"></i>
                        </button>
                    </div>
                </div>
            </div>
        {/if}

        {#if setup?.blockReason}
            <p class="composer-block-reason" style="color: #e66; margin: 0 0 0.4em;">{setup.blockReason}</p>
        {/if}

        <button class="composer-hud-btn composer-hud-btn--add" onclick={onConfirm} disabled={!canSubmit}>
            <span>Roll</span>
        </button>
    </div>
</div>
{/if}
