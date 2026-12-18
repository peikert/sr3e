import { serializeByKey } from "../writeQueue";
import { lootItems, transferLootItem, type LootActor, type LootItemSummary } from "./lootTransfer";

export type LootTarget =
    | { kind: "chest"; actorId: string }
    | { kind: "token"; sceneId: string; tokenId: string };
export type LootAction = "inspect" | "take" | "deposit";
export type LootRequest = { id: string; target: LootTarget; action: LootAction; itemId?: string };
export type LootSnapshot = { name: string; items: LootItemSummary[]; inventory: LootItemSummary[] };
export type LootResponse = { id: string; target: LootTarget; snapshot?: LootSnapshot; error?: string };

export const CHEST_FLAG = "lootChest";
export const TOKENS_FLAG = "lootTokens";
export const INVITE_FLAG = "lootInvite";
const SOCKET_EVENT = "system.sr3e";
const pending = new Map<string, { resolve: (response: LootResponse) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
const changes = new Set<() => void>();

type UserLike = { id: string; isGM: boolean; active: boolean; character: Actor | null };
type LootSocket = {
    emit(event: string, payload: unknown, options?: { recipients: string[] }): void;
    on(event: string, handler: (payload: unknown, senderId: string) => void): void;
};
type ChestFlag = { userIds: string[] };

function users(): UserLike[] {
    return Array.from(game.users ?? []) as unknown as UserLike[];
}

function activeCoordinator(): UserLike | undefined {
    return users().filter((user) => user.isGM && user.active).sort((a, b) => a.id.localeCompare(b.id))[0];
}

function chestAccess(actor: Actor, user: UserLike): boolean {
    const chest = actor.getFlag("sr3e", CHEST_FLAG) as ChestFlag | undefined;
    if (!chest || !Array.isArray(chest.userIds) || !chest.userIds.includes(user.id)) return false;
    // A chest's access list must not be writable by any player.
    return !users().some((candidate) => !candidate.isGM && actor.testUserPermission(candidate as never, "OWNER"));
}

function validTarget(value: unknown): value is LootTarget {
    if (!value || typeof value !== "object") return false;
    const target = value as Partial<LootTarget> & { actorId?: unknown; sceneId?: unknown; tokenId?: unknown };
    return target.kind === "chest"
        ? typeof target.actorId === "string" && target.actorId.length > 0
        : target.kind === "token" && typeof target.sceneId === "string" && target.sceneId.length > 0
            && typeof target.tokenId === "string" && target.tokenId.length > 0;
}

function validRequest(value: unknown): value is LootRequest {
    if (!value || typeof value !== "object") return false;
    const request = value as Partial<LootRequest>;
    return typeof request.id === "string" && request.id.length > 0 && validTarget(request.target)
        && (request.action === "inspect" || request.action === "take" || request.action === "deposit")
        && (request.action === "inspect" || (typeof request.itemId === "string" && request.itemId.length > 0));
}

function resolveTarget(target: LootTarget, user: UserLike): Actor {
    if (target.kind === "chest") {
        const actor = game.actors?.get(target.actorId);
        if (!actor || !chestAccess(actor, user)) throw new Error("lootAccessDenied");
        return actor;
    }

    const scene = game.scenes?.get(target.sceneId);
    const token = scene?.tokens.get(target.tokenId);
    const actor = token?.actor;
    if (!scene || !token || !actor) throw new Error("lootTargetUnavailable");
    if (users().some((candidate) => !candidate.isGM && scene.testUserPermission(candidate as never, "OWNER"))) {
        throw new Error("lootUnsafeScene");
    }
    const open = scene.getFlag("sr3e", TOKENS_FLAG) as Record<string, boolean> | undefined;
    const chest = actor.getFlag("sr3e", CHEST_FLAG);
    if (chest) {
        if (!token.actorLink) throw new Error("lootChestUnlinked");
        if (open?.[token.id!] === false || !chestAccess(actor, user)) throw new Error("lootAccessDenied");
    } else {
        if (open?.[token.id!] !== true) throw new Error("lootAccessDenied");
    }
    return actor;
}

export async function executeLootRequest(request: LootRequest, user: UserLike): Promise<LootSnapshot> {
    if (user.isGM || !user.active || !user.character
        || !user.character.testUserPermission(user as never, "OWNER")) throw new Error("lootNoCharacter");
    const character = user.character;
    const target = resolveTarget(request.target, user);
    const source = target as unknown as LootActor;
    const player = character as unknown as LootActor;
    if (source.uuid === player.uuid) throw new Error("lootSameActor");
    if (request.action === "take") await transferLootItem(source, player, request.itemId!);
    if (request.action === "deposit") await transferLootItem(player, source, request.itemId!);
    return { name: target.name, items: lootItems(source), inventory: lootItems(player) };
}

function socket(): LootSocket {
    if (!game.socket) throw new Error("lootOperationFailed");
    return game.socket as unknown as LootSocket;
}

export function requestLoot(target: LootTarget, action: LootAction, itemId?: string): Promise<LootResponse> {
    const gm = activeCoordinator();
    if (!gm || !game.user) throw new Error("lootNoGM");
    const id = foundry.utils.randomID();
    const request: LootRequest = { id, target, action, ...(itemId ? { itemId } : {}) };
    return new Promise<LootResponse>((resolve, reject) => {
        const timer = setTimeout(() => {
            pending.delete(id);
            reject(new Error("lootTimeout"));
        }, 30000);
        pending.set(id, { resolve, reject, timer });
        try {
            socket().emit(SOCKET_EVENT, { type: "lootRequest", request }, { recipients: [gm.id] });
        } catch (error) {
            clearTimeout(timer);
            pending.delete(id);
            reject(error);
        }
    });
}

export function onLootChanged(callback: () => void): void {
    changes.add(callback);
}

export function notifyLootChanged(): void {
    for (const listener of changes) listener();
    try {
        socket().emit(SOCKET_EVENT, { type: "lootChanged" });
    } catch (error) {
        console.error("SR3E | Could not refresh other loot windows", error);
        ui.notifications.warn(game.i18n.localize("sr3e.loot.lootRefreshFailed"));
    }
}

async function handleRequest(value: unknown, userId: string): Promise<void> {
    const gm = activeCoordinator();
    const current = game.user as unknown as UserLike | null;
    if (!current?.isGM || gm?.id !== current.id) return;
    if (!validRequest(value)) return;
    const user = users().find((candidate) => candidate.id === userId);
    if (!user || user.isGM) return;

    await serializeByKey("sr3e-loot-transfers", async () => {
        const response: LootResponse = { id: value.id, target: value.target };
        try {
            if (activeCoordinator()?.id !== current.id) throw new Error("lootNoGM");
            response.snapshot = await executeLootRequest(value, user);
            if (value.action !== "inspect") notifyLootChanged();
        } catch (error) {
            console.error("SR3E | Loot request failed", error);
            response.error = error instanceof AggregateError ? "lootRestoreFailed"
                : error instanceof Error && /^loot[A-Z]/.test(error.message) ? error.message : "lootOperationFailed";
            if (error instanceof AggregateError) ui.notifications.error(game.i18n.localize("sr3e.loot.lootRestoreFailed"));
        }
        socket().emit(SOCKET_EVENT, { type: "lootResponse", response }, { recipients: [user.id] });
    });
}

export function registerLootService(): void {
    socket().on(SOCKET_EVENT, (payload, senderId) => {
        if (!payload || typeof payload !== "object") return;
        const data = payload as { type?: unknown; request?: unknown; response?: LootResponse };
        if (data.type === "lootRequest") {
            void handleRequest(data.request, senderId).catch((error) => {
                console.error("SR3E | Could not process loot request", error);
                ui.notifications.error(game.i18n.localize("sr3e.loot.lootOperationFailed"));
            });
        } else if (data.type === "lootResponse") {
            const response = data.response;
            if (!response || !users().some((user) => user.id === senderId && user.isGM)) return;
            const entry = pending.get(response.id);
            if (!entry) return;
            clearTimeout(entry.timer);
            pending.delete(response.id);
            entry.resolve(response);
        } else if (data.type === "lootChanged" && users().some((user) => user.id === senderId && user.isGM)) {
            for (const listener of changes) listener();
        }
    });
}
