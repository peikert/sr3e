<script lang="ts">
import { untrack } from "svelte";
import { gadgetTargetLabel } from "../../../../../services/gadgets/gadgetTargets";
import { localize } from "../../../../../services/utilities";
import { StoreManager } from "../../../../../utilities/StoreManager.svelte";

const p = $props<{ item: Item }>();
const item = untrack(() => p.item);
const sys = item.system as Record<string, any>;
const quantityStore = StoreManager.Instance.GetRWStore<number>(item, "quantity");
</script>

{#if sys.type === "fetish"}
    <h4 class="no-margin uppercase">{item.name}</h4>
{/if}
<h4 class="no-margin uppercase">{gadgetTargetLabel(sys.type)}</h4>
<h4 class="no-margin uppercase">{localize(CONFIG.SR3E.GADGET.quantity)}: {$quantityStore ?? 1}</h4>
<h4 class="no-margin uppercase">¥ {(sys.commodity?.cost ?? 0) * ($quantityStore ?? 1)}</h4>
