<script lang="ts">
import { createFreeActorItem, escapeHtml } from "../../../services/items/itemProvenance";

type ItemOption = {
   type: string;
   label: string;
   system?: Record<string, unknown>;
};

let { actor, options, buttonLabel = "Add free item" }: {
   actor: Actor;
   options: ItemOption[];
   buttonLabel?: string;
} = $props();

async function addFreeItem() {
   const optionMarkup = options.map((option, index) =>
      `<option value="${index}">${escapeHtml(option.label)}</option>`
   ).join("");
   const result = await foundry.applications.api.DialogV2.prompt({
      window: { title: buttonLabel },
      content: `<label>Type<select name="itemType">${optionMarkup}</select></label><label>Name<input name="itemName" type="text" required autofocus></label>`,
      ok: {
         callback: (_event: Event, button: HTMLElement) => {
            const form = (button as HTMLButtonElement).form;
            const typeInput = form?.elements.namedItem("itemType") as HTMLSelectElement | null;
            const nameInput = form?.elements.namedItem("itemName") as HTMLInputElement | null;
            return {
               optionIndex: Number(typeInput?.value),
               name: nameInput?.value.trim() ?? "",
            };
         },
      },
      rejectClose: false,
   }) as { optionIndex: number; name: string } | null;

   if (!result?.name || !Number.isInteger(result.optionIndex)) return;
   const option = options[result.optionIndex];
   if (!option) return;
   await createFreeActorItem(actor, option.type, result.name, option.system);
}
</script>

<button type="button" class="free-item-button" onclick={addFreeItem}>
   <i class="fa-solid fa-plus" aria-hidden="true"></i>
   {buttonLabel}
</button>

<style>
   .free-item-button {
      align-items: center;
      display: inline-flex;
      gap: 0.4rem;
      margin: 0.35rem;
   }
</style>
