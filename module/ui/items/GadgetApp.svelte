<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../services/utilities";
import Image from "../common-components/Image.svelte";
import ItemSheetComponent from "../common-components/ItemSheetComponent.svelte";
import ItemSheetWrapper from "../common-components/ItemSheetWrapper.svelte";
import LabeledDropdown from "./LabeledDropdown.svelte";
import Commodity from "../common-components/Commodity.svelte";
import Portability from "../common-components/Portability.svelte";
import ActiveEffectsViewer from "../common-components/ActiveEffectsViewer.svelte";
import JournalViewer from "../common-components/JournalViewer.svelte";
import { gadgetTargetOptions, normalizeGadgetTargetItemType } from "../../services/gadgets/gadgetTargets";
import { gadgetTargetIcon, isDefaultGadgetIcon } from "../../services/gadgets/gadgetIcons";
import { StoreManager } from "../../utilities/StoreManager.svelte";

const p = $props<{ item: Item }>();
const item = untrack(() => p.item);
const system = item.system as Record<string, any>;
const storeManager = StoreManager.Instance;
storeManager.Subscribe(item);
onDestroy(() => storeManager.Unsubscribe(item));
const quantityStore = storeManager.GetRWStore<number>(item, "quantity");
const categoryStore = storeManager.GetRWStore<string>(item, "category");

let name = $state(item.name as string);
let imageSrc = $state(item.img ?? "");
const typeOptions = gadgetTargetOptions();
let gadgetType = $state(normalizeGadgetTargetItemType(system.type));

async function updateQuantity(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const value = input.valueAsNumber;
    if (!Number.isSafeInteger(value) || value < 1) {
        input.value = String($quantityStore ?? 1);
        return;
    }
    await item.update({ "system.quantity": value });
}

async function updateCategory(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    try {
        await item.update({ "system.category": input.value });
    } catch (error) {
        input.value = String((item.system as { category?: string }).category ?? "");
        console.error("SR3E | Gadget category update failed", error);
        ui.notifications.error(localize("sr3e.deckConsole.updateFailed"));
    }
}

function updateGadgetType(type: string): void {
    const normalized = normalizeGadgetTargetItemType(type);
    gadgetType = normalized;

    const updates: Record<string, string> = { "system.type": normalized };
    if (isDefaultGadgetIcon(item.img)) {
        updates.img = gadgetTargetIcon(normalized);
        imageSrc = updates.img;
    }
    item.update(updates);
}
</script>

<ItemSheetWrapper csslayout="triple">
    <ItemSheetComponent>
        <Image entity={item} src={imageSrc} />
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
        <div class="stat-grid single-column">
            {#if item.isEmbedded}
                <label>
                    {localize(CONFIG.SR3E.GADGET.quantity)}
                    <input type="number" min="1" step="1" value={$quantityStore ?? 1} onchange={updateQuantity} />
                </label>
            {/if}
            <LabeledDropdown
                {item}
                key="type"
                label={localize(CONFIG.SR3E.GADGET.type)}
                value={gadgetType}
                path="system"
                options={typeOptions}
                onUpdate={updateGadgetType}
            />
            <label>
                {localize(CONFIG.SR3E.GADGET.category)}
                <input type="text" value={$categoryStore ?? ""} onchange={updateCategory} />
            </label>
        </div>
    </ItemSheetComponent>

    <Commodity {item} />
    <Portability {item} />

    <ItemSheetComponent spanTwo={true}>
        <h3>{localize(CONFIG.SR3E.EFFECTS.effectview)}</h3>
        <ActiveEffectsViewer document={item} isSlim={true} />
    </ItemSheetComponent>

    <JournalViewer document={item} />
</ItemSheetWrapper>
