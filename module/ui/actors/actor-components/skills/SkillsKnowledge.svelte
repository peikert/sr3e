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
   <SkillCatalogPicker {actor} category="knowledge" />
</div>

<div class="skill-table-scroll">
   <table class="skill-list-table">
      <thead>
         <tr>
            <th scope="col">Skill</th>
            <th scope="col">Attribute</th>
            <th scope="col">Description</th>
            <th scope="col">Rating</th>
            <th scope="col">Specializations</th>
            <th scope="col">Actions</th>
         </tr>
      </thead>
      <tbody>
         {#each skills as item (item.id)}
            <SkillCard {actor} {item} category="knowledge" tableView />
         {:else}
            <tr><td colspan="6" class="skill-table-empty">No knowledge skills yet.</td></tr>
         {/each}
      </tbody>
   </table>
</div>
