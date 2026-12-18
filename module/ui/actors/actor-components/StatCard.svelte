<script lang="ts">
/**
 * StatCard - Reusable card component with attribute card styling.
 * Used for dice pools, movement, health stats, and similar displays.
 */
import type { Snippet } from "svelte";
import FieldLabel from "../../common-components/FieldLabel.svelte";

interface Props {
   label: string;
   description?: string;
   children?: Snippet;
   onclick?: (e: MouseEvent) => void;
}

let { label, description, children, onclick }: Props = $props();
</script>

<div class="stat-card-wrapper">
   <div class="attribute-card">
      <div class="attribute-card-shadow"></div>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div
         class="attribute-card-outline{onclick ? ' rollable' : ''}"
         role={onclick ? 'button' : undefined}
         tabindex={onclick ? 0 : undefined}
         title={description}
         {onclick}
         onkeydown={onclick ? (e) => (e.key === 'Enter' || e.key === ' ') && onclick(new MouseEvent('click')) : undefined}
      >
         <div class="attribute-card-displayarea"></div>
         <FieldLabel {label} className="attribute-label" />
         <div class="attribute-value-row">
            {#if children}
               {@render children()}
            {/if}
         </div>
      </div>
   </div>
</div>
