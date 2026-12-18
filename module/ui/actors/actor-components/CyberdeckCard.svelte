<script lang="ts">
import { onDestroy } from "svelte";
import { localize } from "../../../services/utilities";
import { CyberdeckConsoleApp } from "../../../sheets/CyberdeckConsoleApp";
import { deckDetectionFactor, numberValue } from "../../items/cyberdeckCalculations";
import { buildCyberdeckStatSetup } from "../../../services/combat/procedures/simpleSetups";
import { openComposer } from "../../../services/combat/procedures/composerService.svelte";
import { floatingMenu } from "../../common-components/floatingMenu";

const p = $props<{ actor: any; deck: any; jackedIn: boolean; onJackedInChange: (value: boolean) => void }>();
const rollableStats = ["bod", "evasion", "sensor", "masking"] as const;

// Foundry mutates the Item document in place on update — the `deck` prop's
// object reference never changes, so plain reads of p.deck.name/img would
// never re-fire when the deck is edited on its own item sheet.
let version = $state(0);

function onDeckUpdate(item: any): void {
    if (item.id !== p.deck.id && !(item.type === "matrixprogram" && item.parent?.id === p.actor.id)) return;
    version += 1;
}

const hooks = ["createItem", "updateItem", "deleteItem"].map((name) => [name, Hooks.on(name, onDeckUpdate)] as const);
onDestroy(() => hooks.forEach(([name, id]) => Hooks.off(name, id)));

const deckName = $derived.by(() => { void version; return p.deck.name as string; });
let menuOpen = $state(false);
let menuAnchor: HTMLElement | undefined = $state();
const stats = $derived.by(() => {
    void version;
    const system = p.deck.system;
    const mpcp = numberValue(system.mpcp);
    return {
        mpcp,
        detectionFactor: deckDetectionFactor(p.deck, p.actor.items ?? []),
        activeMemory: system.memory?.active?.max ?? 0,
        storageMemory: system.memory?.storage?.max ?? 0,
        bod: system.persona?.bod ?? 0,
        evasion: system.persona?.evasion ?? 0,
        sensor: system.persona?.sensor ?? 0,
        masking: system.persona?.masking ?? 0,
        hardening: system.stats?.hardening ?? 0,
        ioSpeed: system.stats?.ioSpeed ?? 0,
        responseIncrease: system.stats?.responseIncrease ?? 0,
    };
});

function onStatRoll(statKey: "bod" | "evasion" | "sensor" | "masking"): void {
    const title = localize(CONFIG.SR3E.CYBERDECK[statKey]);
    openComposer(buildCyberdeckStatSetup(p.deck, statKey, title), p.actor);
}

function toggleMenu(event: MouseEvent): void {
    event.stopPropagation();
    menuOpen = !menuOpen;
}

function closeMenu(): void {
    menuOpen = false;
}

function openSheet(): void {
    p.deck.sheet?.render(true);
}

async function onTrashClick(): Promise<void> {
    const confirmed = await (foundry.applications.api.DialogV2 as any).confirm({
        window: { title: localize(CONFIG.SR3E.MODAL.deletecyberdecktitle) },
        content: `<p><strong>${deckName}</strong></p>`,
        yes: { icon: "fa-solid fa-trash-can" },
        defaultYes: false,
    });
    if (!confirmed) return;
    await p.actor.deleteEmbeddedDocuments("Item", [p.deck.id]);
}
</script>

<tr>
    <th scope="row">{deckName}</th>
    <td>{stats.mpcp}</td>
    <td>{stats.detectionFactor}</td>
    <td>{stats.activeMemory} Mp</td>
    <td>{stats.storageMemory} Mp</td>
    {#each rollableStats as statKey}
        {@const label = localize(CONFIG.SR3E.CYBERDECK[statKey])}
        <td>
            <button type="button" class="matrix-stat-roll"
                aria-label={`${label}: ${stats[statKey]}`}
                title={label}
                disabled={!p.jackedIn}
                onclick={() => onStatRoll(statKey)}>{stats[statKey]}</button>
        </td>
    {/each}
    <td>{stats.hardening}</td>
    <td>{stats.ioSpeed}</td>
    <td>{stats.responseIncrease}</td>
    <td class="matrix-deck-actions">
        <button bind:this={menuAnchor} type="button" class="skill-table-action"
            aria-label="Actions" title="Actions" aria-expanded={menuOpen}
            aria-haspopup="menu" onclick={toggleMenu}>
            <i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i>
        </button>
        {#if menuOpen}
            <div class="gear-action-menu" role="menu" use:floatingMenu={{ anchor: menuAnchor }}>
                <button type="button" role="menuitem" onclick={() => { closeMenu(); CyberdeckConsoleApp.open(p.actor, p.deck); }}>
                    <i class="fa-solid fa-display" aria-hidden="true"></i> {localize("sr3e.deckConsole.open")}
                </button>
                <button type="button" role="menuitem" onclick={() => { closeMenu(); openSheet(); }}>
                    <i class="fa-solid fa-pencil" aria-hidden="true"></i> {localize(CONFIG.SR3E.INVENTORY.matrixopensheet)}
                </button>
                <button type="button" role="menuitemcheckbox" aria-checked={p.jackedIn}
                    onclick={() => { closeMenu(); p.onJackedInChange(!p.jackedIn); }}>
                    <i class:fa-check={p.jackedIn} class="fa-solid" aria-hidden="true"></i> {localize(CONFIG.SR3E.INVENTORY.garagejackedin)}
                </button>
                <button type="button" role="menuitem" onclick={() => { closeMenu(); onTrashClick(); }}>
                    <i class="fa-solid fa-trash-can" aria-hidden="true"></i> Delete
                </button>
            </div>
        {/if}
    </td>
</tr>

<svelte:window onclick={closeMenu} onscroll={closeMenu} />
