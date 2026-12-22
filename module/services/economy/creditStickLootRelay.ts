const SOCKET_EVENT = "system.sr3e";
export const CREDSTICK_LOOT_TOKEN_PATH = "systems/sr3e/textures/svgrepo/credstick-Token.png";
export const CREDSTICK_LOOT_FLAG = "creditStickLoot";
export const CREDSTICK_SOURCE_FLAG = "creditStickSource";
const inFlightTransfers = new Set<string>();
const inFlightLootCreation = new Set<string>();

type CreditStickLootPayload = {
    type: "creditStickLootCreate";
    sourceActorId: string;
    sourceItemId: string;
    itemData: Record<string, unknown>;
    sceneId: string;
    x: number;
    y: number;
};

type CreditStickLootTransferPayload = {
    type: "creditStickLootTransfer";
    chestActorId: string;
    itemId: string;
    recipientActorId: string;
};

function currentUserIsGM(): boolean {
    return !!(typeof game !== "undefined" ? (game.user as unknown as { isGM?: boolean } | undefined)?.isGM : false);
}

function currentUserIsActiveGM(): boolean {
    if (!currentUserIsGM()) return false;
    const current = (game as any).user;
    const activeGMs = Array.from((game as any).users ?? [])
        .filter((user: any) => user.isGM && user.active)
        .sort((a: any, b: any) => String(a.id).localeCompare(String(b.id)));
    return activeGMs.length === 0 || activeGMs[0]?.id === current?.id;
}

function activePlayerIds(): string[] {
    return Array.from(game.users ?? [])
        .filter((user: any) => user.active && !user.isGM)
        .map((user: any) => user.id)
        .filter((id: unknown): id is string => typeof id === "string");
}

async function createCreditStickLoot(payload: CreditStickLootPayload): Promise<void> {
    const creationKey = `${payload.sourceActorId}:${payload.sourceItemId}`;
    if (inFlightLootCreation.has(creationKey)) return;
    inFlightLootCreation.add(creationKey);
    try {
    const sourceActor = game.actors?.get(payload.sourceActorId);
    if (!sourceActor) throw new Error("lootTargetUnavailable");

    const scene = game.scenes?.get(payload.sceneId);
    if (!scene) throw new Error("lootTargetUnavailable");

    const sourceItem = sourceActor.items?.get(payload.sourceItemId);
    if (!sourceItem) throw new Error("lootItemUnavailable");

    const amount = Number((payload.itemData.system as any)?.amount ?? 0);
    const itemName = String((payload.itemData.name as string | undefined) ?? "Credit Stick");
    const create = Actor as unknown as {
        create(data: Record<string, unknown>, options: Record<string, unknown>): Promise<Actor | null>;
    };
    const gmId = (game.user as any)?.id;
    const ownership = gmId ? { default: 0, [gmId]: 3 } : { default: 0 };
    const userIds = activePlayerIds();
    const chest = await create.create({
        name: `${itemName} — Loot`,
        type: "character",
        img: CREDSTICK_LOOT_TOKEN_PATH,
        ownership,
        flags: { sr3e: { lootChest: { userIds } } },
        prototypeToken: {
            actorLink: true,
            texture: { src: CREDSTICK_LOOT_TOKEN_PATH },
            flags: { sr3e: { lootChest: true, [CREDSTICK_LOOT_FLAG]: true } },
        },
    }, { __sr3eAllowCreation: true });
    if (!chest) throw new Error("lootOperationFailed");

    const copy = payload.itemData;
    delete copy._id;
    delete copy.folder;
    delete copy.ownership;
    const created = await chest.createEmbeddedDocuments("Item", [copy]);
    if (created.length !== 1) throw new Error("lootCreateFailed");

    await (scene as any).createEmbeddedDocuments("Token", [{
        name: `${itemName} — Loot`,
        actorId: chest.id,
        actorLink: true,
        x: payload.x,
        y: payload.y,
        texture: { src: CREDSTICK_LOOT_TOKEN_PATH },
        flags: { sr3e: { lootChest: true, [CREDSTICK_LOOT_FLAG]: true } },
    }]);

    await sourceActor.deleteEmbeddedDocuments("Item", [payload.sourceItemId]);
    ui.notifications?.info(`${itemName} (${amount.toLocaleString("de-DE")} ¥) dropped as loot`);
    } finally {
        inFlightLootCreation.delete(creationKey);
    }
}

export async function requestCreditStickLoot(
    sourceActorId: string,
    sourceItemId: string,
    item: Item,
    sceneId: string,
    x: number,
    y: number,
): Promise<void> {
    const itemData = item.toObject() as Record<string, unknown>;
    const payload: CreditStickLootPayload = {
        type: "creditStickLootCreate",
        sourceActorId,
        sourceItemId,
        itemData,
        sceneId,
        x,
        y,
    };

    if (currentUserIsActiveGM()) {
        await createCreditStickLoot(payload);
        return;
    }

    (game.socket as unknown as { emit: (event: string, data: unknown) => void } | undefined)
        ?.emit(SOCKET_EVENT, payload);
}

export function registerCreditStickLootRelay(): void {
    if (typeof game === "undefined" || !game.socket) return;

    (game.socket as unknown as { on: (event: string, handler: (payload: unknown) => void) => void })
        .on(SOCKET_EVENT, (payload: unknown) => {
            if (!currentUserIsActiveGM()) return;
            const p = payload as CreditStickLootPayload;
            if (p.type === "creditStickLootCreate") {
                void createCreditStickLoot(p).catch((error) => {
                    console.error("SR3E | Could not create credit stick loot", error);
                    ui.notifications?.error(game.i18n.localize("sr3e.loot.lootOperationFailed"));
                });
            }
            if (p.type === "creditStickLootTransfer") {
                void transferCreditStickLootItem(p).catch((error) => {
                    console.error("SR3E | Could not transfer credit stick loot", error);
                    ui.notifications?.error(game.i18n.localize("sr3e.loot.lootOperationFailed"));
                });
            }
        });
}

async function transferCreditStickLootItem(payload: CreditStickLootTransferPayload): Promise<void> {
    const transferKey = `${payload.chestActorId}:${payload.itemId}:${payload.recipientActorId}`;
    if (inFlightTransfers.has(transferKey)) return;
    inFlightTransfers.add(transferKey);
    try {
    const source = game.actors?.get(payload.chestActorId);
    const recipient = game.actors?.get(payload.recipientActorId);
    if (!source || !recipient) throw new Error("lootTargetUnavailable");
    if (payload.chestActorId === payload.recipientActorId) return;
    if (source.uuid && recipient.uuid && source.uuid === recipient.uuid) return;

    const item = source.items?.get(payload.itemId);
    if (!item || item.type !== "transaction"
        || !Boolean((item.system as any)?.isCreditStick)
    ) throw new Error("lootItemUnavailable");

    const original = item.toObject();
    delete original._id;
    delete original.folder;
    delete original.ownership;
    const existing = [...(recipient.items ?? [])].find((candidate: any) =>
        candidate.getFlag?.("sr3e", CREDSTICK_SOURCE_FLAG)?.sourceActorId === payload.chestActorId
        && candidate.getFlag?.("sr3e", CREDSTICK_SOURCE_FLAG)?.itemId === payload.itemId
    );
    if (existing) {
        const deleted = await source.deleteEmbeddedDocuments("Item", [payload.itemId]);
        if (deleted.length !== 1) await (item as any).delete?.();
        return;
    }
    original.flags = {
        ...(original.flags as Record<string, unknown> | undefined),
        sr3e: {
            [CREDSTICK_SOURCE_FLAG]: {
                sourceActorId: payload.chestActorId,
                itemId: payload.itemId,
            },
        },
    };
    const created = await recipient.createEmbeddedDocuments("Item", [original]);
    if (created.length !== 1) throw new Error("lootCreateFailed");
    const deleted = await source.deleteEmbeddedDocuments("Item", [payload.itemId]);
    if (deleted.length !== 1) {
        await (item as any).delete?.();
    }
    } finally {
        inFlightTransfers.delete(transferKey);
    }
}

export async function requestCreditStickLootTransfer(
    chestActorId: string,
    itemId: string,
    recipientActorId: string,
): Promise<void> {
    const payload: CreditStickLootTransferPayload = {
        type: "creditStickLootTransfer",
        chestActorId,
        itemId,
        recipientActorId,
    };
    if (currentUserIsActiveGM()) {
        await transferCreditStickLootItem(payload);
        return;
    }
    (game.socket as unknown as { emit: (event: string, data: unknown) => void } | undefined)
        ?.emit(SOCKET_EVENT, payload);
}
