<script lang="ts">
import { untrack } from "svelte";
import Image from "../common-components/Image.svelte";
import ItemSheetComponent from "../common-components/ItemSheetComponent.svelte";
import ItemSheetWrapper from "../common-components/ItemSheetWrapper.svelte";
import JournalViewer from "../common-components/JournalViewer.svelte";
import LabeledDropdown from "./LabeledDropdown.svelte";
import { isShieldingMetamagic } from "../../services/spells/metamagic";

const p = $props<{ item: Item }>();
const item = untrack(() => p.item);
const system = item.system as { technique?: string; englishName?: string; description?: string };
const technique = system.technique || (isShieldingMetamagic({ type: item.type, name: item.name, system }) ? "shielding" : "other");
const t = (key: string) => game.i18n.localize(`sr3e.metamagic.${key}`);

async function updateName(event: Event): Promise<void> {
   try {
      await item.update({ name: (event.target as HTMLInputElement).value });
   } catch (error) {
      console.error("SR3E | Could not update metamagic name", error);
      ui.notifications.error(t("saveError"));
   }
}

async function updateTechnique(value: string): Promise<void> {
   try {
      await item.update({ "system.technique": value });
   } catch (error) {
      console.error("SR3E | Could not update metamagic technique", error);
      ui.notifications.error(t("saveError"));
   }

   async function updateDescription(event: Event): Promise<void> {
      try {
         await item.update({ "system.description": (event.target as HTMLTextAreaElement).value });
      } catch (error) {
         console.error("SR3E | Could not update metamagic description", error);
         ui.notifications.error(t("saveError"));
      }
   }
}
</script>

<ItemSheetWrapper csslayout="double">
   <ItemSheetComponent>
      <Image entity={item} />
      <div class="large-input-wrapper">
         <div class="large-input-background"></div>
         <input class="large" name="name" type="text" value={item.name} aria-label={t("name")} onchange={(event) => void updateName(event)} />
      </div>
      <LabeledDropdown
         key="technique"
         label={t("type")}
         value={technique}
         options={[{ value: "other", label: t("other") }, { value: "shielding", label: t("shielding") }]}
         onUpdate={(value) => void updateTechnique(value)}
      />
      <label>
         {t("description")}
         <textarea value={system.description ?? ""} onchange={(event) => void updateDescription(event)}></textarea>
      </label>
   </ItemSheetComponent>
   <JournalViewer document={item} />
</ItemSheetWrapper>
