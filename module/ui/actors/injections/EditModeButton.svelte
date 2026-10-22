<script lang="ts">
   import { onDestroy, untrack } from "svelte";
   import { FLAGS } from "../../../constants/flags";
   import { StoreManager } from "../../../utilities/StoreManager.svelte";
   import type { IStoreManager } from "../../../utilities/IStoreManager";

   const { actor: _actor } = $props<{ actor: Actor }>();
   const actor = untrack(() => _actor);
   const storeManager: IStoreManager = StoreManager.Instance as IStoreManager;
   storeManager.Subscribe(actor);

   const editModeAllowed = storeManager.GetFlagStore<boolean>(actor, FLAGS.ACTOR.EDIT_MODE_ALLOWED, false);
   const isEditMode = storeManager.GetFlagStore<boolean>(actor, FLAGS.ACTOR.IS_EDIT_MODE, false);
   const isGM = game.user?.isGM ?? false;

   onDestroy(() => storeManager.Unsubscribe(actor));
</script>

{#if $editModeAllowed || isGM}
   <button
      type="button"
      class="header-control icon fa-solid fa-pen-to-square {$isEditMode ? 'pulsing-green-cart' : ''}"
      onclick={() => (isEditMode.set(!$isEditMode))}
      title={$isEditMode ? "Finish editing" : "Edit character"}
      aria-label={$isEditMode ? "Finish editing" : "Edit character"}
   ></button>
{/if}
