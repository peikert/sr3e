import { afterEach, describe, expect, it, vi } from "vitest";
import {
    payFromCreditStick,
    registerPaymentRelay,
    transferCreditStickToActor,
} from "./paymentRelay";

afterEach(() => {
    delete (globalThis as Record<string, unknown>).game;
});

describe("credit stick payments", () => {
    it("pays from a stick without minting a recipient transaction", async () => {
        const stick = {
            system: { amount: 500 },
            update: vi.fn(async (data: Record<string, unknown>) => {
                stick.system.amount = (data["system.amount"] as number);
            }),
        };

        await expect(payFromCreditStick(stick, 200)).resolves.toEqual({ ok: true });
        expect(stick.system.amount).toBe(300);
    });

    it("delivers an income transaction to the recipient on the GM client", async () => {
        const recipient = {
            id: "recipient",
            createEmbeddedDocuments: vi.fn().mockResolvedValue([{}]),
        };
        (globalThis as Record<string, unknown>).game = {
            user: { isGM: true },
            actors: { get: (id: string) => id === "recipient" ? recipient : undefined },
        };
        const stick = {
            system: { amount: 500 },
            update: vi.fn(async (data: Record<string, unknown>) => {
                stick.system.amount = (data["system.amount"] as number);
            }),
        };

        await transferCreditStickToActor(stick, "recipient", "Mudlark", 200);

        expect(stick.system.amount).toBe(300);
        expect(recipient.createEmbeddedDocuments).toHaveBeenCalledWith("Item", [
            expect.objectContaining({
                name: "Mudlark — Payment",
                system: expect.objectContaining({ amount: 200, type: "income", isCreditStick: false }),
            }),
        ]);
    });
});

describe("registerPaymentRelay", () => {
    it("creates recipient income from a socket payload", () => {
        const recipient = {
            id: "recipient",
            createEmbeddedDocuments: vi.fn().mockResolvedValue([{}]),
        };
        let handler!: (payload: unknown) => void;
        (globalThis as Record<string, unknown>).game = {
            user: { isGM: true },
            actors: { get: (id: string) => id === "recipient" ? recipient : undefined },
            socket: { on: (_event: string, callback: (payload: unknown) => void) => { handler = callback; } },
        };

        registerPaymentRelay();
        handler({ type: "paymentIncomeDelivery", recipientActorId: "recipient", payerName: "Mudlark", amount: 100 });

        expect(recipient.createEmbeddedDocuments).toHaveBeenCalled();
    });
});
