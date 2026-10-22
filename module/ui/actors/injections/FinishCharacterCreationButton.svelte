<script lang="ts">
   import { untrack } from "svelte";
   import { StoreManager } from "../../../utilities/StoreManager.svelte";
   import type { IStoreManager } from "../../../utilities/IStoreManager";
   import { FLAGS } from "../../../constants/flags";
   import { CreationPointsService } from "../../../services/character-creation/CreationPointsService";

   const { actor: _actor } = $props<{ actor: Actor }>();
   const actor = untrack(() => _actor);
   const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;
   const isCharacterCreation = storeManager.GetFlagStore<boolean>(
      actor,
      FLAGS.ACTOR.IS_CHARACTER_CREATION,
      false,
   );

   async function terminateCreation() {
      const service = CreationPointsService.Instance();
      const hasUnspentPoints = service.hasUnspentPoints(actor);

      if (hasUnspentPoints) {
         const confirmed = await showWarningDialog();
         if (!confirmed) return;
      }
      await isCharacterCreation.update(() => false);
      ui.notifications?.info("Character creation complete!");
   }

   async function showWarningDialog(): Promise<boolean> {
      const service = CreationPointsService.Instance();
      const attrPoints = service.getRemainingAttributePoints(actor);
      const activePoints = service.getRemainingSkillPoints(actor, "active");
      const knowledgePoints = service.getRemainingSkillPoints(actor, "knowledge");
      const languagePoints = service.getRemainingSkillPoints(actor, "language");

      return foundry.applications.api.DialogV2.confirm({
         window: { title: "Finish Character Creation?" },
         content: `
            <p>You have unspent creation points:</p>
            <ul>
               ${attrPoints > 0 ? `<li>Attribute points: ${attrPoints}</li>` : ""}
               ${activePoints > 0 ? `<li>Active skill points: ${activePoints}</li>` : ""}
               ${knowledgePoints > 0 ? `<li>Knowledge skill points: ${knowledgePoints}</li>` : ""}
               ${languagePoints > 0 ? `<li>Language skill points: ${languagePoints}</li>` : ""}
            </ul>
            <p>These will be discarded. Are you sure?</p>
         `,
      });
   }
</script>

{#if $isCharacterCreation}
<button
   type="button"
   class="header-control icon fa-solid fa-check"
   onclick={() => void terminateCreation()}
   title="Finish Character Creation"
   aria-label="Finish Character Creation"
></button>
{/if}
