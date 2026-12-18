<script lang="ts">
import { slide } from "svelte/transition";
import { untrack } from "svelte";
import type { Snippet } from "svelte";

const p = $props<{
	label: string;
	open?: boolean;
	collapsible?: boolean;
	hideHeader?: boolean;
	children: Snippet;
	headerActions?: Snippet;
}>();
const openDefault = untrack(() => p.open ?? true);
let isOpen = $state(openDefault);
const collapsible = untrack(() => p.collapsible ?? true);

function cubicInOut(t: number): number {
	return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) * 0.5;
}

function toggle() { isOpen = !isOpen; }
</script>

{#if p.hideHeader}
	{@render p.children()}
{:else}
{#if collapsible}
	<h1 class="section-foldout">
		<button type="button" class="section-foldout__toggle" onclick={toggle}>
			<span class="section-foldout__label">{p.label}</span>
			<i class="fa-solid fa-chevron-{isOpen ? 'up' : 'down'}"></i>
		</button>
		{#if p.headerActions}
			<span class="section-foldout__actions">
				{@render p.headerActions()}
			</span>
		{/if}
	</h1>
{:else}
	<h1 class="section-foldout">
		<span class="section-foldout__label">{p.label}</span>
		{#if p.headerActions}
			<span class="section-foldout__actions">
				{@render p.headerActions()}
			</span>
		{/if}
	</h1>
{/if}

{#if !collapsible || isOpen}
	<div
		in:slide={{ duration: 100, easing: cubicInOut }}
		out:slide={{ duration: 50, easing: cubicInOut }}
	>
		{@render p.children()}
	</div>
{/if}
{/if}
