<script lang="ts">
import SkillCard from "./SkillCard.svelte";
import PackeryGrid from "../../../common-components/PackeryGrid.svelte";

interface Props {
   actor: Actor;
   skills: Item[];
   rowView?: boolean;
}

let { actor, skills, rowView = false }: Props = $props();
</script>

{#if rowView}
   <div class="skills-row-list">
      {#each skills as item (item.id)}
         <SkillCard {actor} {item} category="knowledge" />
      {/each}
   </div>
{:else}
   <PackeryGrid gridPrefix="skills" itemSelector="skill-card-container">
      {#each skills as item (item.id)}
         <SkillCard {actor} {item} category="knowledge" />
      {/each}
   </PackeryGrid>
{/if}
