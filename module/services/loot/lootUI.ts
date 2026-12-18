import { escapeHtml } from "../utilities";
import {
    CHEST_FLAG, INVITE_FLAG, TOKENS_FLAG, onLootChanged, requestLoot,
    type LootSnapshot, type LootTarget,
} from "./lootService";

const openApps = new Set<LootApp>();
const text = (key: string): string => game.i18n.localize(`sr3e.loot.${key}`);
type LootUser = { id: string; name: string; isGM: boolean };
const currentUser = (): LootUser | null => game.user as unknown as LootUser | null;

function report(error: unknown): void {
    console.error("SR3E | Loot", error);
    const key = error instanceof Error ? error.message : "";
    const message = /^loot[A-Z]/.test(key) ? text(key) : text("lootOperationFailed");
    ui.notifications.error(message);
}

function invoke(task: () => Promise<unknown>): void {
    void task().catch(report);
}

function targetForToken(token: Token): LootTarget | null {
    const sceneId = token.document.parent?.id;
    const tokenId = token.document.id;
    return sceneId && tokenId ? { kind: "token", sceneId, tokenId } : null;
}

function tokenIsOffered(token: Token): boolean {
    const scene = token.document.parent;
    const id = token.document.id;
    if (!scene || !id) return false;
    const released = scene.getFlag("sr3e", TOKENS_FLAG) as Record<string, boolean> | undefined;
    return released?.[id] ?? (token.document.getFlag("sr3e", CHEST_FLAG) === true);
}

export class LootApp extends foundry.applications.api.ApplicationV2 {
    private snapshot: LootSnapshot | null = null;
    private busy = false;
    private needsRefresh = false;
    private closed = false;

    constructor(private readonly target: LootTarget) {
        super();
    }

    static override get DEFAULT_OPTIONS(): DeepPartial<foundry.applications.api.ApplicationV2.Configuration> {
        return {
            ...super.DEFAULT_OPTIONS,
            classes: ["sr3e", "loot-window"],
            window: { title: "Loot", resizable: true },
            position: { width: 650, height: 600 },
        };
    }

    protected async _renderHTML(): Promise<string> {
        if (!this.snapshot) return `<p>${escapeHtml(text("loading"))}</p>`;
        const list = (items: LootSnapshot["items"], action: string, empty: string): string =>
            items.length ? items.map((item) =>
                `<li><span>${escapeHtml(item.name)}</span> <button type="button" data-loot-action="${action}" data-item-id="${escapeHtml(item.id)}" ${this.busy ? "disabled" : ""}>${escapeHtml(text(action))}</button></li>`
            ).join("") : `<li>${escapeHtml(text(empty))}</li>`;
        return `<h2>${escapeHtml(this.snapshot.name)}</h2>`
            + `<h3>${escapeHtml(text("contents"))}</h3><ul>${list(this.snapshot.items, "take", "empty")}</ul>`
            + `<h3>${escapeHtml(text("yourInventory"))}</h3><ul>${list(this.snapshot.inventory, "deposit", "empty")}</ul>`
            + `<button type="button" data-loot-action="refresh" ${this.busy ? "disabled" : ""}>${escapeHtml(text("refresh"))}</button>`;
    }

    protected _replaceHTML(result: string, content: HTMLElement): void {
        content.innerHTML = result;
        content.querySelectorAll<HTMLButtonElement>("[data-loot-action]").forEach((button) => {
            button.addEventListener("click", () => {
                const action = button.dataset.lootAction;
                if (action === "refresh") invoke(() => this.refresh());
                if ((action === "take" || action === "deposit") && button.dataset.itemId) {
                    invoke(() => this.perform(action, button.dataset.itemId!));
                }
            });
        });
    }

    async open(): Promise<void> {
        openApps.add(this);
        await this.render(true);
        try {
            await this.refresh();
        } catch (error) {
            await this.close();
            throw error;
        }
    }

    async refresh(): Promise<void> {
        if (this.closed) return;
        if (this.busy) {
            this.needsRefresh = true;
            return;
        }
        await this.perform("inspect");
    }

    private async perform(action: "inspect" | "take" | "deposit", itemId?: string): Promise<void> {
        if (this.busy || this.closed) return;
        this.busy = true;
        if (this.snapshot) await this.render();
        try {
            const response = await requestLoot(this.target, action, itemId);
            if (response.error) throw new Error(response.error);
            if (!response.snapshot) throw new Error("lootOperationFailed");
            this.snapshot = response.snapshot;
        } finally {
            this.busy = false;
            if (!this.closed) await this.render();
            if (this.needsRefresh && !this.closed) {
                this.needsRefresh = false;
                invoke(() => this.refresh());
            }
        }
    }

    override async close(options?: DeepPartial<foundry.applications.api.ApplicationV2.ClosingOptions>): Promise<this> {
        this.closed = true;
        openApps.delete(this);
        return super.close(options);
    }
}

function openLoot(target: LootTarget): void {
    invoke(() => new LootApp(target).open());
}

function dialogForm(button: HTMLButtonElement): HTMLFormElement {
    if (!button.form) throw new Error("Loot dialog form is missing");
    return button.form;
}

type ChestSettings = { name: string; userIds: string[] };

async function chestSettings(initial?: { name: string; userIds: string[] }): Promise<ChestSettings | null> {
    const players = (Array.from(game.users ?? []) as unknown as LootUser[]).filter((user) => !user.isGM);
    const options = players.map((user) =>
        `<label><input type="checkbox" name="user" value="${escapeHtml(user.id)}" ${initial?.userIds.includes(user.id) ? "checked" : ""}> ${escapeHtml(user.name)}</label>`
    ).join("<br>");
    return await foundry.applications.api.DialogV2.wait({
        window: { title: text(initial ? "shareChest" : "createChest") },
        content: `<label>${escapeHtml(text("chestName"))} <input name="name" required value="${escapeHtml(initial?.name ?? text("defaultChestName"))}"></label>`
            + `<p>${escapeHtml(text("players"))}</p>${options || escapeHtml(text("noPlayers"))}`,
        buttons: [{
            action: "save", label: text("save"),
            callback: (_event: Event, button: HTMLButtonElement) => {
                const form = dialogForm(button);
                const name = form.querySelector<HTMLInputElement>('[name="name"]')?.value.trim() ?? "";
                const userIds = Array.from(form.querySelectorAll<HTMLInputElement>('[name="user"]:checked')).map((input) => input.value);
                if (!name) throw new Error("lootNameRequired");
                return { name, userIds };
            },
        }],
        rejectClose: false,
    }) as ChestSettings | null;
}

async function invitePlayers(actor: Actor, userIds: string[]): Promise<void> {
    if (userIds.length === 0) return;
    await (ChatMessage as unknown as { create(data: Record<string, unknown>): Promise<unknown> }).create({
        content: `<p>${escapeHtml(actor.name)}</p><button type="button" data-sr3e-loot-open>${escapeHtml(text("openChest"))}</button>`,
        whisper: userIds,
        flags: { sr3e: { [INVITE_FLAG]: { actorId: actor.id } } },
    });
}

async function createChest(): Promise<void> {
    const settings = await chestSettings();
    if (!settings) return;
    const create = Actor as unknown as {
        create(data: Record<string, unknown>, options: Record<string, unknown>): Promise<Actor | null>;
    };
    const actor = await create.create({
        name: settings.name, type: "character", ownership: { default: 0, [currentUser()!.id]: 3 },
        flags: { sr3e: { [CHEST_FLAG]: { userIds: settings.userIds } } },
        prototypeToken: { actorLink: true, flags: { sr3e: { [CHEST_FLAG]: true } } },
    }, { __sr3eAllowCreation: true });
    if (!actor) throw new Error("lootOperationFailed");
    await invitePlayers(actor, settings.userIds);
    actor.sheet?.render(true);
}

async function configureChest(): Promise<void> {
    const chests = (Array.from(game.actors ?? []) as Actor[]).filter((actor) => actor.getFlag("sr3e", CHEST_FLAG));
    if (!chests.length) {
        ui.notifications.warn(text("noChests"));
        return;
    }
    const selected = await foundry.applications.api.DialogV2.wait({
        window: { title: text("shareChest") },
        content: `<select name="chest">${chests.map((actor) => `<option value="${escapeHtml(actor.id!)}">${escapeHtml(actor.name)}</option>`).join("")}</select>`,
        buttons: [{
            action: "select", label: text("select"),
            callback: (_event: Event, button: HTMLButtonElement) => dialogForm(button).querySelector<HTMLSelectElement>('[name="chest"]')?.value ?? "",
        }],
        rejectClose: false,
    });
    if (!selected || typeof selected !== "string") return;
    const actor = game.actors?.get(selected);
    if (!actor) throw new Error("lootTargetUnavailable");
    const flag = actor.getFlag("sr3e", CHEST_FLAG) as { userIds?: string[] } | undefined;
    const settings = await chestSettings({ name: actor.name, userIds: flag?.userIds ?? [] });
    if (!settings) return;
    await actor.update({ name: settings.name });
    await actor.setFlag("sr3e", CHEST_FLAG, { userIds: settings.userIds });
    await invitePlayers(actor, settings.userIds);
}

function addDirectoryButtons(html: unknown): void {
    if (!currentUser()?.isGM) return;
    const root = html instanceof HTMLElement ? html : (html as { 0?: HTMLElement })?.[0];
    if (!root || root.querySelector("[data-sr3e-loot-create]")) return;
    const container = root.querySelector(".directory-header") ?? root;
    for (const [key, handler] of [["createChest", createChest], ["shareChest", configureChest]] as const) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.sr3eLootCreate = key;
        button.textContent = text(key);
        button.addEventListener("click", () => invoke(handler));
        container.append(button);
    }
}

export function registerLootUI(): void {
    onLootChanged(() => { for (const app of openApps) invoke(() => app.refresh()); });
    Hooks.on("renderActorDirectory", (_app: unknown, html: unknown) => addDirectoryButtons(html));
    Hooks.on("renderApplicationV2", (app: unknown, html: unknown) => {
        const application = app as { id?: string; constructor?: { name?: string } };
        if (application.id === "actors" || application.constructor?.name === "ActorDirectory") addDirectoryButtons(html);
    });
    Hooks.on("deleteToken", (token: Token["document"]) => {
        if (!currentUser()?.isGM || !token.parent || !token.id) return;
        const scene = token.parent;
        const id = token.id;
        const current = scene.getFlag("sr3e", TOKENS_FLAG) as Record<string, boolean> | undefined;
        if (current?.[id] !== true) return;
        invoke(() => scene.setFlag("sr3e", TOKENS_FLAG, { ...current, [id]: false }));
    });
    Hooks.on("drawToken", (token: Token) => {
        // Foundry activates its interaction manager after drawToken and clears
        // the target's listeners each time the token is redrawn.
        queueMicrotask(() => {
            const manager = token.mouseInteractionManager as unknown as {
                target?: { on(event: string, callback: (event: { button?: number }) => void): void };
            } | null;
            manager?.target?.on("pointertap", (event) => {
                if (event.button !== 0 || currentUser()?.isGM || !token.isVisible || token.actor?.isOwner || !tokenIsOffered(token)) return;
                const target = targetForToken(token);
                if (target) openLoot(target);
            });
        });
    });
    Hooks.on("renderTokenHUD", (app: TokenHUD, html: JQuery | HTMLElement) => {
        const token = app.object as Token | undefined;
        const root = html instanceof HTMLElement ? html : html[0];
        if (!token || !root) return;
        const scene = token.document.parent;
        const id = token.document.id;
        if (!scene || !id) return;
        root.querySelectorAll(".sr3e-token-loot").forEach((button) => button.remove());
        const offered = tokenIsOffered(token);
        if (!currentUser()?.isGM && !offered) return;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "control-icon sr3e-token-loot";
        button.title = currentUser()?.isGM ? text(offered ? "disableToken" : "enableToken") : text("openChest");
        button.innerHTML = `<i class="fa-solid fa-box-open" aria-hidden="true"></i>`;
        button.addEventListener("click", (event) => {
            event.stopPropagation();
            if (!currentUser()?.isGM) {
                const target = targetForToken(token);
                if (target) openLoot(target);
                return;
            }
            invoke(async () => {
                const current = scene.getFlag("sr3e", TOKENS_FLAG) as Record<string, boolean> | undefined;
                const enabled = tokenIsOffered(token);
                await scene.setFlag("sr3e", TOKENS_FLAG, { ...current, [id]: !enabled });
                button.title = text(enabled ? "enableToken" : "disableToken");
                ui.notifications.info(text(enabled ? "tokenDisabled" : "tokenEnabled"));
            });
        });
        (root.querySelector(".col.right") ?? root).append(button);
    });
    document.addEventListener("click", (event) => {
        const button = (event.target as HTMLElement).closest<HTMLElement>("[data-sr3e-loot-open]");
        const messageId = button?.closest<HTMLElement>(".chat-message")?.dataset.messageId;
        if (!messageId) return;
        const message = game.messages?.get(messageId);
        if (!message?.author?.isGM) return;
        const flag = message.getFlag("sr3e", INVITE_FLAG) as { actorId?: unknown } | undefined;
        if (typeof flag?.actorId === "string") openLoot({ kind: "chest", actorId: flag.actorId });
    });
}
