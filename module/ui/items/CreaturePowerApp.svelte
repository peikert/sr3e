<script lang="ts">
import { untrack } from "svelte";
import Image from "../common-components/Image.svelte";
import ItemSheetComponent from "../common-components/ItemSheetComponent.svelte";
import ItemSheetWrapper from "../common-components/ItemSheetWrapper.svelte";

let { item: itemProp }: { item: Item } = $props();
const item = untrack(() => itemProp);
const t = (key: string) => game.i18n.localize(`sr3e.creaturePower.${key}`);

async function save(field: "name" | "description", event: Event): Promise<void> {
   const input = event.currentTarget as HTMLInputElement | HTMLTextAreaElement;
   try {
      await item.update({ [field === "name" ? "name" : "system.description"]: input.value });
   } catch (error) {
      console.error(`SR3E | Could not update creature power ${field}`, error);
      ui.notifications.error(t("saveError"));
      input.value = field === "name" ? item.name ?? "" : item.system?.description ?? "";
   }
}
</script>

<ItemSheetWrapper csslayout="single">
   <ItemSheetComponent>
      <Image entity={item} />
      <label>{t("name")}
         <input type="text" value={item.name} onchange={(event) => void save("name", event)} />
      </label>
      <label>{t("description")}
         <textarea rows="8" value={item.system?.description ?? ""} onchange={(event) => void save("description", event)}></textarea>
      </label>
   </ItemSheetComponent>
</ItemSheetWrapper>
