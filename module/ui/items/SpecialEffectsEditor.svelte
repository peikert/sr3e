<script lang="ts">
import { untrack } from "svelte";
import { localize } from "../../services/utilities";
import ItemSheetComponent from "../common-components/ItemSheetComponent.svelte";

const p = $props<{ item: Item; label: string }>();
const item = untrack(() => p.item);
const effects = [
    "traumaDampener",
    "smartgunConnection",
    "improvedSkill",
    "improvedReflexes",
    "killingHands",
] as const;
let selected = $state("");
let specialEffects = $state<string[]>([...(((item.system as Record<string, any>).specialEffects ?? []) as string[])]);

function addEffect() {
    if (!selected || specialEffects.includes(selected)) return;
    specialEffects = [...specialEffects, selected];
    selected = "";
    item.update({ "system.specialEffects": specialEffects }, { render: false });
}

function removeEffect(effect: string) {
    specialEffects = specialEffects.filter((entry) => entry !== effect);
    item.update({ "system.specialEffects": specialEffects }, { render: false });
}
</script>

<ItemSheetComponent>
    <h3>{p.label}</h3>
    <div class="adeptpower-list-header">
        <select bind:value={selected} aria-label={localize(CONFIG.SR3E.ITEM_EFFECTS.addEffect)}>
            <option value="">{localize(CONFIG.SR3E.ITEM_EFFECTS.addEffect)}</option>
            {#each effects as effect}
                {#if !specialEffects.includes(effect)}
                    <option value={effect}>{localize(CONFIG.SR3E.ITEM_EFFECTS[effect])}</option>
                {/if}
            {/each}
        </select>
        <button
            type="button"
            class="sr3e-toolbar-button fa-solid fa-plus"
            aria-label={localize(CONFIG.SR3E.ITEM_EFFECTS.addEffect)}
            disabled={!selected}
            onclick={addEffect}
        ></button>
    </div>
    {#each specialEffects as effect}
        <div class="adeptpower-list-row">
            <span>{localize(CONFIG.SR3E.ITEM_EFFECTS[effect] ?? effect)}</span>
            <button
                type="button"
                class="sr3e-toolbar-button fa-solid fa-trash-can"
                aria-label={localize(CONFIG.SR3E.ITEM_EFFECTS.removeEffect)}
                onclick={() => removeEffect(effect)}
            ></button>
        </div>
    {/each}
</ItemSheetComponent>
