<script lang="ts">
import { localize } from "../../../services/utilities";
import CyberdeckCard from "./CyberdeckCard.svelte";
import MatrixProgramCard from "./MatrixProgramCard.svelte";

const p = $props<{ actor: Actor; cyberdecks: Item[]; programs: Item[] }>();

const jackedInDeck = $derived(p.cyberdecks.find((deck: any) => deck.system?.jackedIn) ?? null);

async function setJackedIn(deckId: string, jackedIn: boolean): Promise<void> {
    const updates = p.cyberdecks.map((deck: any) => ({
        _id: deck.id,
        "system.jackedIn": deck.id === deckId ? jackedIn : false,
    }));
    await (p.actor as any).updateEmbeddedDocuments("Item", updates, { render: false });
}
</script>

<div class="matrix-tables">
    {#if p.cyberdecks.length === 0}
        <p class="no-margin">{localize(CONFIG.SR3E.INVENTORY.matrixempty)}</p>
    {:else}
        <table class="skill-list-table matrix-table matrix-deck-table">
            <colgroup>
                <col class="matrix-deck-name-col" />
                <col span="11" />
                <col class="matrix-deck-actions-col" />
            </colgroup>
            <thead>
                <tr>
                    <th scope="col">{localize(CONFIG.SR3E.CYBERDECK.cyberdeck)}</th>
                    {#each ["mpcp", "detectionFactor", "activeMemory", "storageMemory", "bod", "evasion", "sensor", "masking", "hardening", "ioSpeed", "responseIncrease"] as key}
                        <th scope="col">{localize(CONFIG.SR3E.CYBERDECK[key])}</th>
                    {/each}
                    <th scope="col"></th>
                </tr>
            </thead>
            <tbody>
                {#each (jackedInDeck ? [jackedInDeck] : p.cyberdecks) as deck (deck.id)}
                    <CyberdeckCard actor={p.actor} {deck} jackedIn={!!jackedInDeck} onJackedInChange={(value) => setJackedIn(deck.id, value)} />
                {/each}
            </tbody>
        </table>
    {/if}

    {#if p.programs.length > 0}
        <table class="skill-list-table matrix-table matrix-program-table">
            <thead>
                <tr>
                    <th scope="col">{localize(CONFIG.SR3E.MATRIX_PROGRAM.matrixprogram)}</th>
                    <th scope="col">{localize(CONFIG.SR3E.MATRIX_PROGRAM.tnModifier)}</th>
                    <th scope="col">{localize(CONFIG.SR3E.MATRIX_PROGRAM.size)}</th>
                    <th scope="col"></th>
                </tr>
            </thead>
            <tbody>
                {#each p.programs as program (program.id)}
                    <MatrixProgramCard actor={p.actor} {program} />
                {/each}
            </tbody>
        </table>
    {/if}
</div>
