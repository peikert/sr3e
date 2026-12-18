<script lang="ts">
	import { floatingMenu } from "../../common-components/floatingMenu";

	type Option = {
		key: string;
		label: string;
		checked: boolean;
		value?: number;
	};

	let {
		label,
		hint,
		options,
		onToggle,
		onValueChange,
	}: {
		label: string;
		hint?: string;
		options: Option[];
		onToggle: (key: string) => void;
		onValueChange?: (key: string, value: number) => void;
	} = $props();

	function updateValue(event: Event, key: string): void {
		const input = event.currentTarget as HTMLInputElement;
		const value = Number(input.value);
		if (Number.isFinite(value)) onValueChange?.(key, Math.max(0, Math.floor(value)));
	}
	let open = $state(false);
	let anchor: HTMLElement | undefined = $state();
	let panel: HTMLElement | undefined = $state();

	function onWindowPointerDown(event: Event): void {
		if (!open) return;
		const target = event.target as Node;
		if (anchor?.contains(target) || panel?.contains(target)) return;
		open = false;
	}
</script>

<svelte:window onpointerdown={onWindowPointerDown} onkeydown={(e) => { if (e.key === "Escape") open = false; }} />

<div class="section-selection-menu">
	<button
		type="button"
		class="section-selection-menu__toggle"
		bind:this={anchor}
		aria-label={label}
		aria-expanded={open}
		title={label}
		onclick={() => (open = !open)}
	>
		<i class="fa-solid fa-sliders" aria-hidden="true"></i>
	</button>
	{#if open}
	<div class="section-selection-menu__panel" role="group" aria-label={label} bind:this={panel} use:floatingMenu={{ anchor }}>
		{#if hint}<p class="section-selection-menu__hint">{hint}</p>{/if}
		{#each options as option (option.key)}
			<div class="section-selection-menu__option">
				<label>
					<input
						type="checkbox"
						checked={option.checked}
						onchange={() => onToggle(option.key)}
					/>
					<span>{option.label}</span>
				</label>
				{#if onValueChange && option.value !== undefined}
					<input
						class="section-selection-menu__value"
						type="number"
						min="0"
						step="1"
						value={option.value}
						aria-label={`${option.label} value`}
						onclick={(event) => event.stopPropagation()}
						onkeydown={(event) => event.stopPropagation()}
						onchange={(event) => updateValue(event, option.key)}
					/>
				{/if}
			</div>
		{/each}
	</div>
	{/if}
</div>

<style>
	.section-selection-menu {
		position: relative;
		font-size: 0.9rem;
	}

	.section-selection-menu__toggle {
		display: grid;
		place-items: center;
		width: 1.8rem;
		height: 1.8rem;
		padding: 0;
		border: 1px solid currentColor;
		border-radius: 0.25rem;
		background: transparent;
		color: inherit;
		cursor: pointer;
	}

	.section-selection-menu__panel {
		display: grid;
		gap: 0.2rem;
		min-width: 13rem;
		max-height: 20rem;
		overflow-y: auto;
		padding: 0.5rem;
		border: 1px solid var(--color-border, #777);
		border-radius: 0.25rem;
		background: rgba(0, 0, 0, 0.8);
		box-shadow: 0 0.25rem 0.75rem #0008;
	}

	.section-selection-menu__option {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		white-space: nowrap;
	}

	.section-selection-menu__option label {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		flex: 1;
	}

	.section-selection-menu__hint {
		margin: 0 0 0.25rem;
		white-space: normal;
	}

	.section-selection-menu__value {
		width: 3.5rem;
	}
</style>
