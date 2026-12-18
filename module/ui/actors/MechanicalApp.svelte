<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../services/utilities";
import { StoreManager } from "../../utilities/StoreManager.svelte";
import ActorImage from "./actor-components/ActorImage.svelte";
import SheetCard from "../common-components/SheetCard.svelte";
import LabeledNumberInput from "../items/LabeledNumberInput.svelte";
import VehicleConditionMonitor from "./actor-components/VehicleConditionMonitor.svelte";
import MechanicalIdentity from "./mechanical/MechanicalIdentity.svelte";
import MechanicalPerformance from "./mechanical/MechanicalPerformance.svelte";
import MechanicalCapacity from "./mechanical/MechanicalCapacity.svelte";
import MechanicalMounts from "./mechanical/MechanicalMounts.svelte";
import MechanicalCommodity from "./mechanical/MechanicalCommodity.svelte";
import Foldout from "./actor-components/Foldout.svelte";
import MechanicalRegister from "./mechanical/MechanicalRegister.svelte";

const p = $props<{ actor: Actor }>();
const actor = untrack(() => p.actor);
const system = actor.system as Record<string, any>;
const storeManager = StoreManager.Instance;
storeManager.Subscribe(actor);
const condition = storeManager.GetROStore<number>(actor, "condition.value");
onDestroy(() => storeManager.Unsubscribe(actor));

let name = $state(actor.name as string);

function update(path: string, value: string | number | boolean) {
    actor.update({ [path]: value }, { render: false });
}
</script>

<div class="runner-sheet mechanical-sheet">
    <div class="runner-sheet-content">
        <div class="mechanical-sheet-layout">
            <SheetCard itemClass="mechanical-sheet-profile">
                <div class="mechanical-profile-content">
                    <ActorImage {actor} />
                    <div class="large-input-wrapper">
                        <div class="large-input-background"></div>
                        <input
                            class="large"
                            name="name"
                            type="text"
                            value={name}
                            onchange={(e) => actor.update({ name: (e.target as HTMLInputElement).value })}
                        />
                    </div>
                    <MechanicalIdentity {system} {update} />
                </div>
            </SheetCard>

            <SheetCard itemClass="mechanical-sheet-performance">
                <MechanicalPerformance {system} {update} />
            </SheetCard>

            <SheetCard itemClass="mechanical-sheet-condition">
                <VehicleConditionMonitor
                    boxesFilled={$condition ?? 0}
                    onUpdate={(v) => update("system.condition.value", v)}
                    collapsible={false}
                />
            </SheetCard>

            <SheetCard itemClass="mechanical-sheet-electronic-warfare">
                <Foldout label={localize(CONFIG.SR3E.MECHANICAL.electronicWarfare)} collapsible={false}>
                    <div class="stat-grid two-column">
                        <LabeledNumberInput key="ecm" label={localize(CONFIG.SR3E.MECHANICAL.ecm)} value={system.ecm?.value ?? 0} onUpdate={(v) => update("system.ecm.value", v)} />
                        <LabeledNumberInput key="eccm" label={localize(CONFIG.SR3E.MECHANICAL.eccm)} value={system.eccm?.value ?? 0} onUpdate={(v) => update("system.eccm.value", v)} />
                        <LabeledNumberInput key="flux" label={localize(CONFIG.SR3E.MECHANICAL.flux)} value={system.flux?.value ?? 0} onUpdate={(v) => update("system.flux.value", v)} />
                    </div>
                </Foldout>
            </SheetCard>

            <SheetCard itemClass="mechanical-sheet-capacity">
                <MechanicalCapacity {system} {update} />
            </SheetCard>

            <SheetCard itemClass="mechanical-sheet-mounts">
                <MechanicalMounts mounts={system.mounts} {update} />
            </SheetCard>

            <SheetCard itemClass="mechanical-sheet-commodity">
                <MechanicalCommodity commodity={system.commodity} {update} />
            </SheetCard>

            <SheetCard itemClass="mechanical-sheet-register">
                <MechanicalRegister {actor} />
            </SheetCard>
        </div>
    </div>
</div>
