<script lang="ts">
import SkillCard from "./SkillCard.svelte";
import SkillCatalogPicker from "./SkillCatalogPicker.svelte";

interface Props {
   actor: Actor;
   skills: Item[];
   rowView?: boolean;
}

let { actor, skills, rowView = false }: Props = $props();
</script>

<div class="skill-table-toolbar">
   <SkillCatalogPicker {actor} category="language" />
</div>

<div class="skill-table-scroll">
   <table class="skill-list-table">
      <thead>
         <tr>
            <th scope="col">Language</th>
            <th scope="col">Attribute</th>
            <th scope="col">Description</th>
            <th scope="col">Rating</th>
            <th scope="col">Read / Write</th>
            <th scope="col">Specializations</th>
            <th scope="col">Actions</th>
         </tr>
      </thead>
      <tbody>
         {#each skills as item (item.id)}
            <SkillCard {actor} {item} category="language" tableView />
         {:else}
            <tr><td colspan="7" class="skill-table-empty">No languages yet.</td></tr>
         {/each}
      </tbody>
   </table>
</div>
