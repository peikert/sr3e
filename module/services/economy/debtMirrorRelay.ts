const SOCKET_EVENT = "system.sr3e";
const MIRROR_FLAG = "debtMirrorFor";

export type DebtMirrorPayload = {
    type: "debtMirrorCreate";
    sourceActorId: string;
    sourceActorName: string;
    targetActorId: string;
    sourceDebtId: string;
    amount: number;
    direction: "iOwe" | "owedToMe";
};

function currentUserIsGM(): boolean {
    return !!(typeof game !== "undefined" ? (game.user as unknown as { isGM?: boolean } | undefined)?.isGM : false);
}

function getActor(actorId: string): Actor | undefined {
    if (typeof game === "undefined" || !game.actors) return undefined;
    return (game.actors.get(actorId) as Actor | undefined) ?? undefined;
}

async function syncMirror(payload: DebtMirrorPayload): Promise<void> {
    const target = getActor(payload.targetActorId);
    if (!target || payload.amount < 0) return;

    const existing = [...(target.items ?? [])].find((item: any) =>
        item.getFlag?.("sr3e", MIRROR_FLAG) === payload.sourceDebtId
    ) as any;
    const mirroredDirection = payload.direction === "iOwe" ? "owedToMe" : "iOwe";

    if (existing) {
        await existing.update?.({
            "system.amount": payload.amount,
            "system.originalAmount": payload.amount,
            "system.counterpartyName": payload.sourceActorName,
            "system.creditorId": payload.sourceActorId,
            "system.debtDirection": mirroredDirection,
        });
        return;
    }

    await target.createEmbeddedDocuments?.("Item", [{
        name: `${payload.sourceActorName} — Debt`,
        type: "transaction",
        system: {
            amount: payload.amount,
            originalAmount: payload.amount,
            type: "debt",
            recurrent: false,
            isCreditStick: false,
            creditorId: payload.sourceActorId,
            counterpartyName: payload.sourceActorName,
            debtDirection: mirroredDirection,
            interestPerMonth: 0,
        },
        flags: { sr3e: { [MIRROR_FLAG]: payload.sourceDebtId } },
    }]);
}

export async function requestDebtMirror(
    sourceActor: Actor,
    targetActorId: string,
    sourceDebtId: string,
    amount: number,
    direction: "iOwe" | "owedToMe",
): Promise<void> {
    if (!targetActorId) return;
    const payload: DebtMirrorPayload = {
        type: "debtMirrorCreate",
        sourceActorId: sourceActor.id!,
        sourceActorName: sourceActor.name ?? "Unknown",
        targetActorId,
        sourceDebtId,
        amount,
        direction,
    };

    if (currentUserIsGM()) {
        await syncMirror(payload);
        return;
    }

    (game.socket as unknown as { emit: (event: string, data: unknown) => void } | undefined)
        ?.emit(SOCKET_EVENT, payload);
}

export async function syncDebtMirrorItem(item: Item, sourceActor: Actor): Promise<void> {
    const system = item.system as any;
    if (item.type !== "transaction"
        || system.type !== "debt"
        || item.getFlag?.("sr3e", MIRROR_FLAG)
        || !system.creditorId
    ) return;

    await requestDebtMirror(
        sourceActor,
        String(system.creditorId),
        String(item.id ?? ""),
        Number(system.amount ?? 0),
        system.debtDirection === "owedToMe" ? "owedToMe" : "iOwe",
    );
}

export function registerDebtMirrorRelay(): void {
    if (typeof game === "undefined" || !game.socket) return;

    (game.socket as unknown as { on: (event: string, handler: (payload: unknown) => void) => void })
        .on(SOCKET_EVENT, (payload: unknown) => {
            if (!currentUserIsGM()) return;
            const p = payload as DebtMirrorPayload;
            if (p.type === "debtMirrorCreate") void syncMirror(p);
        });

    if (typeof Hooks !== "undefined") {
        Hooks.on("updateItem", (item: Item) => {
            if (item.parent instanceof Actor) void syncDebtMirrorItem(item, item.parent);
        });
    }
}
