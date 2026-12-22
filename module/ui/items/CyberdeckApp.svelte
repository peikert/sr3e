<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize, pickImagePath } from "../../services/utilities";
import { placeFreeMatrixPersona } from "../../services/matrix/matrixScene";
import Image from "../common-components/Image.svelte";
import ItemSheetComponent from "../common-components/ItemSheetComponent.svelte";
import ItemSheetWrapper from "../common-components/ItemSheetWrapper.svelte";
import Commodity from "../common-components/Commodity.svelte";
import Portability from "../common-components/Portability.svelte";
import JournalViewer from "../common-components/JournalViewer.svelte";
import LabeledNumberInput from "./LabeledNumberInput.svelte";
import LabeledTextInput from "./LabeledTextInput.svelte";
import {
    computeDetectionFactor,
    cyberdeckMetricUpdates,
    deckSleazeRating,
    numberValue,
    personaKeys,
    responseIncreaseMax,
} from "./cyberdeckCalculations";

const p = $props<{ item: Item }>();
const item = untrack(() => p.item);
const system = $derived((item.system as Record<string, any>));
const cyberdeck = $derived(CONFIG.SR3E.CYBERDECK);
let version = $state(0);
const hooks = ["createItem", "updateItem", "deleteItem"].map((name) => [name, Hooks.on(name, (changed: Item) => {
    if (changed === item || (item.parent && changed.parent?.uuid === item.parent.uuid)) version++;
})] as const);
onDestroy(() => hooks.forEach(([name, id]) => Hooks.off(name, id)));

let name = $state(item.name as string);

const mpcp = $derived(numberValue(system.mpcp));
const responseMax = $derived(responseIncreaseMax(mpcp));
const responseIncrease = $derived(Math.min(numberValue(system.stats?.responseIncrease), responseMax));
const personaSum = $derived(personaKeys.reduce((sum, key) => sum + numberValue(system.persona?.[key]), 0));
const personaMax = $derived(mpcp * 3);
const personaImage = $derived.by(() => {
    void version;
    return typeof system.personaImage === "string" ? system.personaImage : "";
});
const sleazeRating = $derived.by(() => {
    void version;
    const actor = item.parent;
    return deckSleazeRating(item.id, actor instanceof Actor ? actor.items : []);
});
const detectionFactor = $derived.by(() => {
    void version;
    return computeDetectionFactor(system.persona?.masking, sleazeRating);
});

async function update(path: string, value: unknown): Promise<void> {
    await (item as any).update({ [path]: value, ...metricUpdates() }, { render: false });
}

async function updateMpcp(value: number): Promise<void> {
    const nextMpcp = Math.max(0, Math.round(value));
    const updates: Record<string, unknown> = { "system.mpcp": nextMpcp };
    for (const key of personaKeys) updates[`system.persona.${key}`] = Math.min(numberValue(system.persona?.[key]), nextMpcp);
    updates["system.stats.responseIncrease"] = Math.min(numberValue(system.stats?.responseIncrease), responseIncreaseMax(nextMpcp));
    await (item as any).update({ ...updates, ...metricUpdates(nextMpcp, Math.min(numberValue(system.persona?.masking), nextMpcp)) }, { render: false });
}

async function updatePersona(key: string, value: number): Promise<void> {
    const current = personaKeys.reduce<Record<string, number>>((acc, k) => ({ ...acc, [k]: numberValue(system.persona?.[k]) }), {});
    const otherSum = personaKeys.filter(k => k !== key).reduce((sum, k) => sum + current[k], 0);
    const capped = Math.max(0, Math.min(Math.round(value), mpcp, Math.max(0, personaMax - otherSum)));
    await (item as any).update({
        [`system.persona.${key}`]: capped,
        ...metricUpdates(mpcp, key === "masking" ? capped : system.persona?.masking),
    }, { render: false });
}

async function updateResponse(value: number): Promise<void> {
    await update("system.stats.responseIncrease", Math.max(0, Math.min(Math.round(value), responseMax)));
}

function metricUpdates(nextMpcp = mpcp, masking = system.persona?.masking): Record<string, unknown> {
    return cyberdeckMetricUpdates(item, masking, nextMpcp, sleazeRating);
}

async function choosePersonaImage(): Promise<void> {
    try {
        const path = await pickImagePath(personaImage || item.img, "tiles");
        await item.update({ "system.personaImage": path });
    } catch (error) {
        console.error("SR3E | Could not update persona image", error);
        ui.notifications.error(localize("sr3e.cyberdeck.personaImageError"));
    }
}

async function createPersonaToken(): Promise<void> {
    try {
        const actor = item.parent;
        if (!(actor instanceof Actor)) throw new Error(localize("sr3e.cyberdeck.personaActorRequired"));
        await placeFreeMatrixPersona(actor, item);
    } catch (error) {
        console.error("SR3E | Could not create persona token", error);
        ui.notifications.error(error instanceof Error ? error.message : localize("sr3e.cyberdeck.personaTokenError"));
    }
}
</script>

<ItemSheetWrapper csslayout="double">
    <ItemSheetComponent>
        <Image entity={item} />
        <div class="large-input-wrapper">
            <div class="large-input-background"></div>
            <input
                class="large"
                name="name"
                type="text"
                value={name}
                onchange={(e) => item.update({ name: (e.target as HTMLInputElement).value })}
            />
        </div>
        <div class="stat-grid two-column">
            <LabeledNumberInput key="mpcp" label={localize(cyberdeck.mpcp)} value={mpcp} onUpdate={updateMpcp} />
            <LabeledNumberInput key="responseIncrease" label={localize(cyberdeck.responseIncrease)} value={responseIncrease} onUpdate={updateResponse} />
            <LabeledNumberInput {item} key="hardening" label={localize(cyberdeck.hardening)} value={system.stats?.hardening ?? 0} path="system.stats" />
            <LabeledNumberInput {item} key="ioSpeed" label={localize(cyberdeck.ioSpeed)} value={system.stats?.ioSpeed ?? 0} path="system.stats" />
            <LabeledNumberInput {item} key="essenceCost" label={localize(cyberdeck.essenceCost)} value={system.essenceCost ?? 0} path="system" step="0.01" />
        </div>
    </ItemSheetComponent>

    <ItemSheetComponent>
        <h3>{localize(cyberdeck.persona)}</h3>
        <div class="cyberdeck-persona-image">
            {#if personaImage}
                <img src={personaImage} alt={localize("sr3e.cyberdeck.personaImage")} />
            {:else}
                <span>{localize("sr3e.cyberdeck.personaImageDefault")}</span>
            {/if}
            <button type="button" onclick={() => void choosePersonaImage()}>{localize("sr3e.cyberdeck.personaImageChoose")}</button>
            {#if item.parent instanceof Actor}
                <button type="button" onclick={() => void createPersonaToken()}>{localize("sr3e.cyberdeck.personaTokenCreate")}</button>
            {/if}
        </div>
        <div class="stat-grid two-column">
            <LabeledTextInput
                key="personaName"
                label={localize("sr3e.cyberdeck.personaName")}
                value={typeof system.personaName === "string" ? system.personaName : ""}
                onUpdate={(value) => void update("system.personaName", value)}
            />
        </div>
        <div class="stat-grid two-column">
            {#each personaKeys as key}
                <LabeledNumberInput key={key} label={localize(cyberdeck[key])} value={system.persona?.[key] ?? 0} onUpdate={(value) => updatePersona(key, value)} />
            {/each}
            <LabeledNumberInput key="detectionFactor" label={localize(cyberdeck.detectionFactor)} value={detectionFactor} disabled={true} />
        </div>
        <p class:warning={personaSum > personaMax}>{localize(cyberdeck.personaSum)}: {personaSum} / {personaMax}</p>
    </ItemSheetComponent>

    <ItemSheetComponent>
        <h3>{localize(cyberdeck.memory)}</h3>
        <div class="stat-grid two-column">
            <LabeledNumberInput {item} key="active.max" label={localize(cyberdeck.activeMemory)} value={system.memory?.active?.max ?? 0} path="system.memory" />
            <LabeledNumberInput {item} key="storage.max" label={localize(cyberdeck.storageMemory)} value={system.memory?.storage?.max ?? 0} path="system.memory" />
        </div>
    </ItemSheetComponent>

    <Commodity {item} />
    <Portability {item} />
    <JournalViewer document={item} />
</ItemSheetWrapper>
