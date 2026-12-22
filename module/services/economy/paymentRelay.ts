const SOCKET_EVENT = "system.sr3e";

type CreditStickLike = {
    system: { amount: number };
    update?: (data: Record<string, unknown>) => Promise<unknown>;
};

type IncomePayload = {
    type: "paymentIncomeDelivery";
    recipientActorId: string;
    payerName: string;
    amount: number;
};

function currentUserIsGM(): boolean {
    return !!(typeof game !== "undefined" ? (game.user as unknown as { isGM?: boolean } | undefined)?.isGM : false);
}

async function deliverIncome(recipientActorId: string, payerName: string, amount: number): Promise<void> {
    const recipient = (game.actors as Map<string, Actor> | undefined)?.get(recipientActorId);
    if (!recipient || amount <= 0) return;

    await recipient.createEmbeddedDocuments?.("Item", [{
        name: `${payerName} — Payment`,
        type: "transaction",
        system: {
            amount,
            originalAmount: 0,
            type: "income",
            recurrent: false,
            isCreditStick: false,
            creditorId: "",
            counterpartyName: payerName,
            debtDirection: "iOwe",
            interestPerMonth: 0,
        },
    }]);
}

export async function requestPaymentIncomeDelivery(
    recipientActorId: string,
    payerName: string,
    amount: number,
): Promise<void> {
    if (amount <= 0) return;
    if (currentUserIsGM()) {
        await deliverIncome(recipientActorId, payerName, amount);
        return;
    }

    (game.socket as unknown as { emit: (event: string, data: unknown) => void } | undefined)
        ?.emit(SOCKET_EVENT, { type: "paymentIncomeDelivery", recipientActorId, payerName, amount });
}

export async function transferCreditStickToActor(
    source: CreditStickLike,
    recipientActorId: string,
    payerName: string,
    amount: number,
): Promise<{ ok: boolean }> {
    if (amount <= 0 || amount > source.system.amount) return { ok: false };

    await source.update?.({ "system.amount": source.system.amount - amount });
    await requestPaymentIncomeDelivery(recipientActorId, payerName, amount);
    return { ok: true };
}

export async function payFromCreditStick(
    source: CreditStickLike,
    amount: number,
): Promise<{ ok: boolean }> {
    if (amount <= 0 || amount > source.system.amount) return { ok: false };
    await source.update?.({ "system.amount": source.system.amount - amount });
    return { ok: true };
}

export function registerPaymentRelay(): void {
    if (typeof game === "undefined" || !game.socket) return;

    (game.socket as unknown as { on: (event: string, handler: (payload: unknown) => void) => void })
        .on(SOCKET_EVENT, (payload: unknown) => {
            if (!currentUserIsGM()) return;
            const p = payload as IncomePayload;
            if (p.type === "paymentIncomeDelivery") {
                void deliverIncome(p.recipientActorId, p.payerName, p.amount);
            }
        });
}
