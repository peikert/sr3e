<script lang="ts">
   import { KarmaDistributionService } from "../../../services/karma/KarmaDistributionService";
   import EditModeRow from "./EditModeRow.svelte";

   let search = $state("");
   const actors = KarmaDistributionService.Instance().getCharacterActors();
   const filteredActors = $derived(
      search
         ? actors.filter((actor) => (actor.name ?? "").toLocaleLowerCase().includes(search.toLocaleLowerCase()))
         : actors
   );
</script>

<div class="karma-manager">
   <div class="karma-manager__toolbar">
      <div class="karma-input-frame karma-manager__search">
         <input type="text" bind:value={search} placeholder="Search characters..." aria-label="Search characters" />
      </div>
   </div>

   {#if filteredActors.length > 0}
      <table class="karma-manager__table">
         <thead>
            <tr>
               <th>Portrait</th>
               <th>Name</th>
               <th>Allow edit mode</th>
               <th>Status</th>
            </tr>
         </thead>
         <tbody>
            {#each filteredActors as actor (actor.id)}
               <EditModeRow {actor} />
            {/each}
         </tbody>
      </table>
   {:else}
      <p>No characters found.</p>
   {/if}
</div>
