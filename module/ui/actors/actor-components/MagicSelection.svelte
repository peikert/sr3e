<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../../services/utilities";
import { awakenActor } from "../../../services/magic/awakenActor";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import { FLAGS } from "../../../constants/flags";

let { actor: actorProp }: { actor: Actor } = $props();
const actor = untrack(() => actorProp);
const stores = StoreManager.Instance;
const editMode = stores.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_EDIT_MODE, false);
stores.Subscribe(actor);

let current = $state<Item | null>(null);
let currentName = $state("");
let options = $state<Item[]>([]);
let busy = $state(false);

function refresh() {
    current = [...actor.items].find((item) => item.type === "magic") ?? null;
    currentName = current?.name ?? "";
    options = game.items?.filter((item: Item) => item.type === "magic") ?? [];
}

const selectedId = $derived.by(() => {
    if (!current) return "";
    const saved = current.getFlag("sr3e", "magicTemplateId");
    const match = options.find((item) => item.id === saved)
        ?? options.find((item) => item.name === current?.name);
    return match?.id ?? "__current";
});

function itemChanged(item: Item) {
    if (item.type === "magic") refresh();
}

refresh();
const createHook = Hooks.on("createItem", itemChanged);
const updateHook = Hooks.on("updateItem", itemChanged);
const deleteHook = Hooks.on("deleteItem", itemChanged);
onDestroy(() => {
    Hooks.off("createItem", createHook);
    Hooks.off("updateItem", updateHook);
    Hooks.off("deleteItem", deleteHook);
    stores.Unsubscribe(actor);
});

async function selectMagic(event: Event) {
    const input = event.currentTarget as HTMLSelectElement;
    if (!$editMode || busy) return;
    const id = input.value;
    if (id === selectedId) return;
    busy = true;
    try {
        if (!id) {
            if (!current) return;
            const confirmed = await foundry.applications.api.DialogV2.confirm({
                window: { title: localize(CONFIG.SR3E.MAGIC.selection) },
                content: `<p>${localize(CONFIG.SR3E.MAGIC.removeConfirm)}</p>`,
                rejectClose: false,
            });
            if (!confirmed) return;
            await actor.deleteEmbeddedDocuments("Item", [current.id!]);
            await actor.update({ "system.attributes.magic.value": 0, "flags.sr3e.hasAwakened": false });
        } else {
            const template = options.find((item) => item.id === id);
            if (!template) throw new Error("Magic template no longer exists");
            if (current) {
                const source = template.system as {
                    awakened: { archetype: string; priority: string };
                    magicianData: {
                        magicianType: string; tradition: string; drainResistanceAttribute: string;
                        aspect: string; canAstrallyProject: boolean;
                    };
                };
                await current.update({
                    name: template.name,
                    img: template.img,
                    "system.awakened.archetype": source.awakened.archetype,
                    "system.awakened.priority": source.awakened.priority,
                    "system.magicianData.magicianType": source.magicianData.magicianType,
                    "system.magicianData.tradition": source.magicianData.tradition,
                    "system.magicianData.drainResistanceAttribute": source.magicianData.drainResistanceAttribute,
                    "system.magicianData.aspect": source.magicianData.aspect,
                    "system.magicianData.canAstrallyProject": source.magicianData.canAstrallyProject,
                    "flags.sr3e.magicTemplateId": template.id,
                });
            } else {
                const created = await actor.createEmbeddedDocuments("Item", [template.toObject()]);
                const item = created[0];
                if (!item) throw new Error("Magic item was not created");
                await item.setFlag("sr3e", "magicTemplateId", template.id);
                await awakenActor(actor);
            }
        }
    } catch (error) {
        console.error("SR3E | Could not change magical ability", error);
        ui.notifications.error(localize(CONFIG.SR3E.MAGIC.saveError));
    } finally {
        refresh();
        input.value = selectedId;
        busy = false;
    }
}
</script>

<div class="editable-row">
    <div class="label-line-wrap">
        <div class="label">{localize(CONFIG.SR3E.MAGIC.selection)}</div>
        <div class="dotted-line"></div>
    </div>
    <div class="value-unit">
        {#if $editMode}
            <select class="editable-field" aria-label={localize(CONFIG.SR3E.MAGIC.selection)}
                value={selectedId} onchange={selectMagic} disabled={busy}>
                <option value="">{localize(CONFIG.SR3E.MAGIC.unawakened)}</option>
                {#if current && selectedId === "__current"}
                    <option value="__current">{currentName}</option>
                {/if}
                {#each options as option (option.id)}
                    <option value={option.id}>{option.name}</option>
                {/each}
            </select>
            {#if current}
                <button type="button" aria-label={localize(CONFIG.SR3E.MAGIC.editMagic)}
                    title={localize(CONFIG.SR3E.MAGIC.editMagic)} onclick={() => current?.sheet?.render(true)}>
                    <i class="fa-solid fa-pen"></i>
                </button>
            {/if}
        {:else}
            <div class="editable-field">{currentName || localize(CONFIG.SR3E.MAGIC.unawakened)}</div>
        {/if}
    </div>
</div>
