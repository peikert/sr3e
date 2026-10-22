<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../../services/utilities";
import { StoreManager } from "../../../utilities/StoreManager.svelte";

let { actor: _actor }: { actor: Actor } = $props();
const actor = untrack(() => _actor);
const storeManager = StoreManager.Instance;
storeManager.Subscribe(actor);
const notesStore = storeManager.GetRWStore<string>(actor, "profile.notes");
onDestroy(() => storeManager.Unsubscribe(actor));
</script>

<section class="runner-notes">
   <h2>{localize(CONFIG.SR3E.PROFILE.notes)}</h2>
   <textarea
      aria-label={localize(CONFIG.SR3E.PROFILE.notes)}
      rows="18"
      value={$notesStore ?? ""}
      onchange={(event) => notesStore.set((event.currentTarget as HTMLTextAreaElement).value)}
   ></textarea>
</section>
