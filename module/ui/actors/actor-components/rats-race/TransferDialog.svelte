<script lang="ts">
import { untrack } from "svelte";
import { formatNuyen } from "./ratRaceEconomy";

const p = $props<{
   source: Item;
   targets: Item[];
   recipients?: { id: string; name: string }[];
   onconfirm: (target: Item, amount: number) => void;
   onrecipientconfirm?: (recipientId: string, amount: number) => void;
   onpayconfirm?: (amount: number) => void;
   oncancel: () => void;
}>();

const sourceBalance = untrack(() => (p.source.system as any).amount as number);
let amount = $state(sourceBalance);
let selectedId = $state(untrack(() => (p.targets[0] as Item | undefined)?.id ?? ""));
let targetKind = $state<"stick" | "actor" | "pay">(untrack(() =>
   p.targets.length > 0 ? "stick" : (p.recipients?.length ? "actor" : "pay")
));
let recipientId = $state(untrack(() => p.recipients?.[0]?.id ?? ""));

function confirm() {
   if (targetKind === "actor" && recipientId && amount > 0 && amount <= sourceBalance) {
      p.onrecipientconfirm?.(recipientId, amount);
      return;
   }
   if (targetKind === "pay" && amount > 0 && amount <= sourceBalance) {
      p.onpayconfirm?.(amount);
      return;
   }
   const target = (p.targets as Item[]).find((t) => t.id === selectedId);
   if (target && amount > 0 && amount <= sourceBalance) p.onconfirm(target, amount);
}
</script>

<div class="transfer-dialog">
   <input type="number" min="0" max={sourceBalance} bind:value={amount} />
      <select bind:value={targetKind}>
         {#if p.targets.length > 0}<option value="stick">Credit stick</option>{/if}
         {#if p.recipients?.length}<option value="actor">Scene token</option>{/if}
         <option value="pay">Pay</option>
      </select>
      {#if targetKind === "stick"}
         <select bind:value={selectedId}>
            {#each p.targets as target (target.id)}
               <option value={target.id}>{target.name} ({formatNuyen((target.system as any).amount)})</option>
            {/each}
         </select>
      {:else if targetKind === "actor"}
         <select bind:value={recipientId}>
            {#each p.recipients as recipient (recipient.id)}
               <option value={recipient.id}>{recipient.name}</option>
            {/each}
         </select>
      {/if}
      <button type="button" onclick={confirm}>Confirm</button>
   <button type="button" onclick={p.oncancel}>Cancel</button>
</div>
