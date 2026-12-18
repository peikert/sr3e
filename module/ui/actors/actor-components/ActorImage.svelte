<script lang="ts">
import { onDestroy, tick, untrack } from "svelte";
import { localize, pickImagePath } from "../../../services/utilities";
import { StoreManager } from "../../../utilities/StoreManager.svelte";
import { floatingMenu } from "../../common-components/floatingMenu";

const p = $props<{ actor: Actor }>();
const actor = untrack(() => p.actor);
const storeManager = StoreManager.Instance;
storeManager.Subscribe(actor);
const image = storeManager.GetROStore<string>(actor, "img", true);
const tokenImage = storeManager.GetROStore<string | null>(actor, "prototypeToken.texture.src", true);
onDestroy(() => storeManager.Unsubscribe(actor));

let open = $state(false);
let anchor: HTMLElement | undefined = $state();
let panel: HTMLElement | undefined = $state();

async function showMenu(): Promise<void> {
    open = true;
    await tick();
    panel?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
}

function closeMenu(restoreFocus = false): void {
    open = false;
    if (restoreFocus) anchor?.focus();
}

function onPointerDown(event: PointerEvent): void {
    if (open && !anchor?.contains(event.target as Node) && !panel?.contains(event.target as Node)) {
        closeMenu();
    }
}

async function editImage(target: "profile" | "token"): Promise<void> {
    closeMenu();
    try {
        const path = await pickImagePath(target === "token" ? ($tokenImage || $image) : $image, "tiles");
        const updates: Record<string, string> = target === "token"
            ? { "prototypeToken.texture.src": path }
            : { img: path };
        await actor.update(updates);
    } catch (error) {
        console.error("SR3E | Could not update actor image", error);
        ui.notifications?.error(localize(CONFIG.SR3E.PROFILE.imageUpdateError));
    }
}

function showImage(): void {
    new foundry.applications.apps.ImagePopout({
        src: $image,
        uuid: actor.uuid,
        window: { title: actor.name ?? "" },
    }).render({ force: true });
}

function onKeyDown(event: KeyboardEvent): void {
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
        event.preventDefault();
        void showMenu();
    } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        showImage();
    }
}
</script>

<svelte:window
    onpointerdown={onPointerDown}
    onkeydown={(event) => { if (open && event.key === "Escape") closeMenu(true); }}
/>

<div
    class="profile-img-btn"
    bind:this={anchor}
    role="button"
    tabindex="0"
    aria-haspopup="menu"
    aria-expanded={open}
    aria-label={localize(CONFIG.SR3E.PROFILE.imageHint)}
    title={localize(CONFIG.SR3E.PROFILE.imageHint)}
    onclick={showImage}
    oncontextmenu={(event) => { event.preventDefault(); void showMenu(); }}
    onkeydown={onKeyDown}
>
    <img src={$image} alt={actor.name ?? ""} class="profile-img" />
</div>
{#if open}
    <div class="gear-action-menu actor-image-menu" role="menu" aria-label={localize(CONFIG.SR3E.PROFILE.imageMenu)}
        bind:this={panel} use:floatingMenu={{ anchor }}>
        <button type="button" role="menuitem" onclick={() => void editImage("profile")}>
            {localize(CONFIG.SR3E.PROFILE.profileImage)}
        </button>
        <button type="button" role="menuitem" onclick={() => void editImage("token")}>
            {localize(CONFIG.SR3E.PROFILE.tokenImage)}
        </button>
    </div>
{/if}
