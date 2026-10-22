<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../../services/utilities";
import { StoreManager } from "../../../utilities/StoreManager.svelte";

type Connection = {
   name: string;
   connection: number;
   loyalty: number;
   notes: string;
};

let { actor: _actor }: { actor: Actor } = $props();
const actor = untrack(() => _actor);
const storeManager = StoreManager.Instance;
storeManager.Subscribe(actor);
const connectionsStore = storeManager.GetRWStore<Connection[]>(actor, "profile.connections");
const profile = CONFIG.SR3E.PROFILE;

onDestroy(() => storeManager.Unsubscribe(actor));

function updateConnection(index: number, field: keyof Connection, value: string | number): void {
   const updated = $connectionsStore.map((connection, connectionIndex) =>
      connectionIndex === index ? { ...connection, [field]: value } : connection,
   );
   connectionsStore.set(updated);
}

function addConnection(): void {
   connectionsStore.set([
      ...$connectionsStore,
      { name: "", connection: 1, loyalty: 1, notes: "" },
   ]);
}

function removeConnection(index: number): void {
   connectionsStore.set($connectionsStore.filter((_, connectionIndex) => connectionIndex !== index));
}
</script>

<section class="runner-connections">
   <header class="runner-section-heading">
      <h2>{localize(profile.connections)}</h2>
      <button type="button" onclick={addConnection}>
         <i class="fa-solid fa-plus" aria-hidden="true"></i>
         {localize(profile.addConnection)}
      </button>
   </header>

   {#if $connectionsStore.length}
      <div class="connections-list">
         {#each $connectionsStore as connection, index (index)}
            <article class="connection-card">
               <label>
                  <span>{localize(profile.connectionName)}</span>
                  <input type="text" value={connection.name}
                     onchange={(event) => updateConnection(index, "name", (event.currentTarget as HTMLInputElement).value)} />
               </label>
               <label>
                  <span>{localize(profile.connection)}</span>
                  <input type="number" min="0" step="1" value={connection.connection}
                     onchange={(event) => updateConnection(index, "connection", Number((event.currentTarget as HTMLInputElement).value))} />
               </label>
               <label>
                  <span>{localize(profile.loyalty)}</span>
                  <input type="number" min="0" step="1" value={connection.loyalty}
                     onchange={(event) => updateConnection(index, "loyalty", Number((event.currentTarget as HTMLInputElement).value))} />
               </label>
               <label class="connection-notes">
                  <span>{localize(profile.notes)}</span>
                  <textarea rows="2" value={connection.notes}
                     onchange={(event) => updateConnection(index, "notes", (event.currentTarget as HTMLTextAreaElement).value)}></textarea>
               </label>
               <button type="button" class="connection-remove" aria-label={localize(profile.removeConnection)}
                  title={localize(profile.removeConnection)} onclick={() => removeConnection(index)}>
                  <i class="fa-solid fa-trash" aria-hidden="true"></i>
               </button>
            </article>
         {/each}
      </div>
   {:else}
      <p class="runner-empty-state">{localize(profile.addConnection)}</p>
   {/if}
</section>
