<script lang="ts">
import { untrack } from "svelte";
import { localize } from "../../services/utilities";
import Image from "../common-components/Image.svelte";
import ItemSheetComponent from "../common-components/ItemSheetComponent.svelte";
import ItemSheetWrapper from "../common-components/ItemSheetWrapper.svelte";
import Commodity from "../common-components/Commodity.svelte";
import Portability from "../common-components/Portability.svelte";
import JournalViewer from "../common-components/JournalViewer.svelte";
import GadgetViewer from "../common-components/GadgetViewer.svelte";
import LabeledNumberInput from "./LabeledNumberInput.svelte";
import LabeledBoolean from "./LabeledBoolean.svelte";
import { baseNumber } from "../../models/common/modifiableNumber";
import { MATRIX_UTILITY_TYPES } from "../../services/matrix/deckOperations";
import { matrixUtilityMetadata } from "../../services/matrix/matrixUtilityMetadata";

const p = $props<{ item: Item }>();
const item = untrack(() => p.item);
const sys = $derived(item.system as Record<string, any>);
const matrixProgram = $derived(CONFIG.SR3E.MATRIX_PROGRAM);
const utilityMetadata = $derived(matrixUtilityMetadata(item));

let name = $state(item.name as string);

async function setUtilityType(select: HTMLSelectElement): Promise<void> {
    try {
        await item.update({ "system.utilityType": select.value });
    } catch (error) {
        select.value = String((item.system as { utilityType?: string }).utilityType ?? "");
        console.error("SR3E | Matrix program utility type update failed", error);
        ui.notifications.error(localize("sr3e.deckConsole.updateFailed"));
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
            <LabeledNumberInput {item} key="value" label={localize(matrixProgram.tnModifier)} value={baseNumber(sys.tnModifier)} path="system.tnModifier" />
            <LabeledNumberInput {item} key="rating" label={localize(matrixProgram.rating)} value={sys.rating ?? 0} path="system" />
            <LabeledNumberInput {item} key="size" label={localize(matrixProgram.size)} value={sys.size ?? 0} path="system" />
            <LabeledBoolean {item} key="isSleaze" label={localize(matrixProgram.isSleaze)} value={sys.isSleaze ?? false} path="system" />
        </div>
        <label>{localize(matrixProgram.utilityType)}
            <select value={sys.utilityType ?? ""} onchange={(event) => void setUtilityType(event.currentTarget)}>
                <option value="">{localize("sr3e.deckConsole.utilityUnclassified")}</option>
                {#each MATRIX_UTILITY_TYPES as utility}
                    <option value={utility}>{localize(`sr3e.deckConsole.utilities.${utility}`)}</option>
                {/each}
            </select>
        </label>
        {#if utilityMetadata}
            <p>{localize("sr3e.matrixProgram.setupHint")}</p>
            {#if !sys.utilityType}
                <p>{localize(sys.isSleaze ? "sr3e.matrixProgram.sleazeHint" : "sr3e.matrixProgram.additionalUtilityHint")}</p>
            {/if}
            {#if utilityMetadata.englishName}<p>{localize("sr3e.matrixProgram.englishName")}: {utilityMetadata.englishName}</p>{/if}
            {#if utilityMetadata.category}<p>{localize("sr3e.matrixProgram.category")}: {utilityMetadata.category}</p>{/if}
            {#if utilityMetadata.multiplier}<p>{localize("sr3e.matrixProgram.multiplier")}: {utilityMetadata.multiplier}</p>{/if}
            {#if utilityMetadata.description}<p>{utilityMetadata.description}</p>{/if}
        {/if}
    </ItemSheetComponent>

    <Commodity {item} />
    <Portability {item} />

    <ItemSheetComponent>
        <h3>{localize(CONFIG.SR3E.GADGET_TYPES.patch)}</h3>
        <GadgetViewer document={item} />
    </ItemSheetComponent>

    <JournalViewer document={item} />
</ItemSheetWrapper>
