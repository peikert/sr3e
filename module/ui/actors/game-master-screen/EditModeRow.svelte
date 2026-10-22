<script lang="ts">
   import { onDestroy, untrack } from "svelte";
   import { FLAGS } from "../../../constants/flags";
   import { StoreManager } from "../../../utilities/StoreManager.svelte";
   import type { IStoreManager } from "../../../utilities/IStoreManager";
   import Switch from "../../common-components/Switch.svelte";

   const { actor: _actor } = $props<{ actor: Actor }>();
   const actor = untrack(() => _actor);
   const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;
   storeManager.Subscribe(actor);

   const editModeAllowed = storeManager.GetFlagStore<boolean>(actor, FLAGS.ACTOR.EDIT_MODE_ALLOWED, false);
   const isEditMode = storeManager.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_EDIT_MODE, false);

   onDestroy(() => storeManager.Unsubscribe(actor));

   async function setEditAccess(event: Event): Promise<void> {
      const input = event.currentTarget as HTMLInputElement;
      const allowed = input.checked;
      const changes: Record<string, boolean> = {
         [`flags.sr3e.${FLAGS.ACTOR.EDIT_MODE_ALLOWED}`]: allowed,
      };
      if (!allowed) changes[`flags.sr3e.${FLAGS.ACTOR.IS_EDIT_MODE}`] = false;

      try {
         await actor.update(changes);
         editModeAllowed.set(allowed);
         if (!allowed) isEditMode.set(false);
      } catch (error) {
         input.checked = $editModeAllowed;
         console.error(`SR3E | Could not change edit access for "${actor.name}"`, error);
         ui.notifications.error(`Could not change edit access for "${actor.name}". See the console for details.`);
      }
   }
</script>

<tr>
   <td><img class="portrait" src={actor.img} alt={actor.name ?? ""} /></td>
   <td>{actor.name}</td>
   <td><Switch checked={$editModeAllowed} onChange={setEditAccess} ariaLabel={`Allow edit mode for ${actor.name}`} /></td>
   <td>{$isEditMode ? "Editing" : "Not editing"}</td>
</tr>
