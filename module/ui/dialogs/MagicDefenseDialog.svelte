<script lang="ts">
import { onMount, untrack } from "svelte";
import { magicDefenseResources, currentMagicDefense, selectableDefenseTokens } from "../../services/spells/magicDefenseManager";
import type { MagicDefenseState } from "../../services/spells/magicDefense";

const p = $props<{
    actor: Actor;
    onconfirm: (state: MagicDefenseState) => void;
    oncancel: () => void;
}>();
const actor = untrack(() => p.actor);
const original = untrack(() => currentMagicDefense(actor as never));
const resources = untrack(() => magicDefenseResources(actor as never));
function visibleTargets() {
    return selectableDefenseTokens(typeof canvas !== "undefined" ? canvas.scene as never : null, String(actor.id ?? ""))
        .map(token => ({ uuid: String(token.document?.uuid ?? token.uuid), name: String(token.name ?? token.actor?.name ?? "") }));
}
let targets = $state(untrack(visibleTargets));

let spellEnabled = $state(original.spellDefense !== null);
let shieldingEnabled = $state(original.shielding !== null);
let spellSorcery = $state(original.spellDefense?.sorcery ?? 0);
let spellPool = $state(original.spellDefense?.spellPool ?? 0);
let shieldingSorcery = $state(original.shielding?.sorcery ?? 0);
let shieldingPool = $state(original.shielding?.spellPool ?? 0);
let spellTargets = $state<string[]>([...(original.spellDefense?.tokenUuids ?? [])]);
let shieldingTargets = $state<string[]>([...(original.shielding?.tokenUuids ?? [])]);

function refreshTargets(): void {
    targets = visibleTargets();
}

refreshTargets();

onMount(() => {
    if (typeof Hooks === "undefined") return;
    const hooks = ["visibilityRefresh", "canvasReady", "canvasTearDown"];
    const ids = hooks.map(name => Hooks.on(name, refreshTargets));
    return () => hooks.forEach((name, index) => Hooks.off(name, ids[index]!));
});

const reservedSorcery = $derived((spellEnabled ? spellSorcery : 0) + (shieldingEnabled ? shieldingSorcery : 0));
const reservedPool = $derived((spellEnabled ? spellPool : 0) + (shieldingEnabled ? shieldingPool : 0));
const remainingSorcery = $derived(Math.max(0, resources.sorcery - original.sorcerySpent - reservedSorcery));
const remainingPool = $derived(Math.max(0, resources.spellPoolAvailable - reservedPool));
const reservableSorcery = $derived(Math.max(0, resources.sorcery - original.sorcerySpent));
const reservablePool = $derived(resources.spellPoolAvailable);
const conflict = $derived(spellEnabled && shieldingEnabled && spellTargets.some(uuid => shieldingTargets.includes(uuid)));
const validDice = $derived([spellSorcery, spellPool, shieldingSorcery, shieldingPool].every(value => Number.isSafeInteger(value) && value >= 0));
const hiddenSpellTargets = $derived(spellTargets.filter(uuid => !targets.some(target => target.uuid === uuid)));
const hiddenShieldingTargets = $derived(shieldingTargets.filter(uuid => !targets.some(target => target.uuid === uuid)));
const newlyHidden = $derived(
    spellEnabled && hiddenSpellTargets.some(uuid => !original.spellDefense?.tokenUuids.includes(uuid))
    || shieldingEnabled && hiddenShieldingTargets.some(uuid => !original.shielding?.tokenUuids.includes(uuid))
);
const overSorcery = $derived(reservedSorcery + original.sorcerySpent > resources.sorcery);
const overSpellPool = $derived(reservedPool > resources.spellPoolAvailable);
const overSpellTargetLimit = $derived(spellEnabled && spellTargets.length > resources.sorceryRating);
const overShieldingTargetLimit = $derived(shieldingEnabled && shieldingTargets.length > resources.initiationGrade);
const canSave = $derived(validDice && !conflict && !newlyHidden
    && reservedSorcery + original.sorcerySpent <= resources.sorcery
    && reservedPool <= resources.spellPoolAvailable
    && (!spellEnabled || spellTargets.length > 0 && spellTargets.length <= resources.sorceryRating)
    && (!shieldingEnabled || resources.hasShielding && shieldingTargets.length > 0 && shieldingTargets.length <= resources.initiationGrade));

function confirm(): void {
    const visible = new Set(visibleTargets().map(target => target.uuid));
    if (!canSave || spellEnabled && spellTargets.some(uuid => !visible.has(uuid) && !original.spellDefense?.tokenUuids.includes(uuid))
        || shieldingEnabled && shieldingTargets.some(uuid => !visible.has(uuid) && !original.shielding?.tokenUuids.includes(uuid))) {
        refreshTargets();
        return;
    }
    p.onconfirm({
        spellDefense: spellEnabled ? {
            tokenUuids: spellTargets,
            sorcery: spellSorcery,
            spellPool,
            sorceryUsed: original.spellDefense?.sorceryUsed ?? 0,
            spellPoolUsed: original.spellDefense?.spellPoolUsed ?? 0,
        } : null,
        shielding: shieldingEnabled ? { tokenUuids: shieldingTargets, sorcery: shieldingSorcery, spellPool: shieldingPool } : null,
        sorcerySpent: original.sorcerySpent,
    });
}
</script>

<p>Vor der Konfiguration reservierbar: Hexerei {reservableSorcery} · Zauberpool {reservablePool}</p>
<p>Nach dieser Reservierung verfügbar: Hexerei {remainingSorcery} · Zauberpool {remainingPool}</p>
<p role="status">Die Spruchabwehrprobe muss noch manuell abgewickelt werden.</p>
<fieldset>
    <legend><label><input type="checkbox" bind:checked={spellEnabled} /> Spruchabwehr</label></legend>
    {#if spellEnabled}
        <label>Hexereiwürfel <input type="number" min="0" step="1" bind:value={spellSorcery} /></label>
        <label>Zauberpoolwürfel <input type="number" min="0" step="1" bind:value={spellPool} /></label>
        <p>Maximale Ziele: {resources.sorceryRating}</p>
        {#each targets as target (target.uuid)}
            <label><input type="checkbox" bind:group={spellTargets} value={target.uuid} /> {target.name}</label>
        {/each}
        {#if targets.length === 0 && hiddenSpellTargets.length === 0}
            <p role="status">Keine aktuell sichtbaren, nicht feindlichen Charakter-Tokens in dieser Szene.</p>
        {/if}
        {#each hiddenSpellTargets as uuid}
            <div>Nicht sichtbares ausgewähltes Ziel <button type="button" onclick={() => spellTargets = spellTargets.filter(target => target !== uuid)}>Entfernen</button></div>
        {/each}
    {/if}
</fieldset>
<fieldset>
    <legend><label><input type="checkbox" bind:checked={shieldingEnabled} disabled={!resources.hasShielding} /> Abschirmung</label></legend>
    {#if shieldingEnabled}
        <label>Hexereiwürfel <input type="number" min="0" step="1" bind:value={shieldingSorcery} /></label>
        <label>Zauberpoolwürfel <input type="number" min="0" step="1" bind:value={shieldingPool} /></label>
        <p>Maximale Ziele: {resources.initiationGrade}</p>
        {#each targets as target (target.uuid)}
            <label><input type="checkbox" bind:group={shieldingTargets} value={target.uuid} /> {target.name}</label>
        {/each}
        {#if targets.length === 0 && hiddenShieldingTargets.length === 0}
            <p role="status">Keine aktuell sichtbaren, nicht feindlichen Charakter-Tokens in dieser Szene.</p>
        {/if}
        {#each hiddenShieldingTargets as uuid}
            <div>Nicht sichtbares ausgewähltes Ziel <button type="button" onclick={() => shieldingTargets = shieldingTargets.filter(target => target !== uuid)}>Entfernen</button></div>
        {/each}
    {/if}
</fieldset>
{#if conflict}<p role="alert">Ein Ziel kann nicht gleichzeitig beide Schutzarten dieses Magiers erhalten.</p>{/if}
{#if newlyHidden}<p role="alert">Ein neu ausgewähltes Ziel ist nicht mehr sichtbar. Bitte entferne es oder stelle die Sicht wieder her.</p>{/if}
{#if spellEnabled && spellTargets.length === 0}<p role="alert">Wähle mindestens ein Ziel für die Spruchabwehr.</p>{/if}
{#if shieldingEnabled && shieldingTargets.length === 0}<p role="alert">Wähle mindestens ein Ziel für die Abschirmung.</p>{/if}
{#if !validDice}<p role="alert">Die Würfelanzahlen müssen ganze Zahlen ab 0 sein.</p>{/if}
{#if overSorcery}<p role="alert">Die reservierten Hexereiwürfel überschreiten die verfügbaren Würfel.</p>{/if}
{#if overSpellPool}<p role="alert">Die reservierten Zauberpoolwürfel überschreiten den verfügbaren Zauberpool.</p>{/if}
{#if overSpellTargetLimit}<p role="alert">Die Anzahl der Spruchabwehr-Ziele darf die Hexereistufe ({resources.sorceryRating}) nicht überschreiten.</p>{/if}
{#if overShieldingTargetLimit}<p role="alert">Die Anzahl der Abschirmungs-Ziele darf den Initiatengrad ({resources.initiationGrade}) nicht überschreiten.</p>{/if}
{#if shieldingEnabled && !resources.hasShielding}<p role="alert">Für Abschirmung ist die Metatechnik erforderlich.</p>{/if}
<div class="form-footer">
    <button type="button" onclick={confirm} disabled={!canSave}>Speichern</button>
    <button type="button" onclick={p.oncancel}>Abbrechen</button>
</div>
