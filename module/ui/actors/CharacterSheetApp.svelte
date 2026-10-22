<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { localize } from "../../services/utilities";
import { StoreManager } from "../../utilities/StoreManager.svelte";
import SheetCard from "../common-components/SheetCard.svelte";
import Attributes from "./actor-components/Attributes.svelte";
import DicePools from "./actor-components/DicePools.svelte";
import Profile from "./actor-components/Profile.svelte";
import Health from "./actor-components/Health.svelte";
import General from "./actor-components/General.svelte";
import Dossier from "./actor-components/Dossier.svelte";
import Connections from "./actor-components/Connections.svelte";
import RunnerNotes from "./actor-components/RunnerNotes.svelte";
import type SR3EActor from "../../documents/SR3EActor";

let { actor: actorProp } = $props<{ actor: SR3EActor; form?: HTMLFormElement }>();
const actor = untrack(() => actorProp);
const storeManager = StoreManager.Instance;
storeManager.Subscribe(actor);
const tabStore = storeManager.GetFlagStore<"main" | "gear" | "connections" | "notes">(
    actor,
    "characterSheetTab",
    "main",
);
onDestroy(() => storeManager.Unsubscribe(actor));
</script>

<div class="runner-sheet">
    <nav class="runner-sheet-tabs" aria-label="Character sheet sections">
        {#each ["main", "gear", "connections", "notes"] as tab}
            <button type="button" class:active={$tabStore === tab}
                aria-current={$tabStore === tab ? "page" : undefined}
                onclick={() => (tabStore.set(tab as "main" | "gear" | "connections" | "notes"))}>
                {localize(CONFIG.SR3E.CHARACTER_SHEET[tab as keyof typeof CONFIG.SR3E.CHARACTER_SHEET])}
            </button>
        {/each}
    </nav>
    <div class="runner-sheet-content">
        {#if $tabStore === "main"}
            <div class="character-sheet-layout">
                <SheetCard itemClass="character-sheet-profile">
                    <Profile {actor} />
                </SheetCard>
                <SheetCard itemClass="character-sheet-attributes">
                    <Attributes {actor} />
                </SheetCard>
                <SheetCard itemClass="character-sheet-general">
                    <General {actor} />
                </SheetCard>
                <SheetCard itemClass="character-sheet-dice-pools">
                    <DicePools {actor} />
                </SheetCard>
                <SheetCard itemClass="character-sheet-health">
                    <Health {actor} />
                </SheetCard>
                <SheetCard itemClass="character-sheet-dossier">
                    <Dossier {actor} />
                </SheetCard>
            </div>
        {:else if $tabStore === "gear"}
            <Dossier {actor} section="gear" />
        {:else if $tabStore === "connections"}
            <Connections {actor} />
        {:else}
            <SheetCard itemClass="character-sheet-notes">
                <RunnerNotes {actor} />
            </SheetCard>
        {/if}
    </div>
</div>
