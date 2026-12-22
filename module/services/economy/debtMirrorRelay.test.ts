import { afterEach, describe, expect, it, vi } from "vitest";
import { registerDebtMirrorRelay, requestDebtMirror } from "./debtMirrorRelay";

afterEach(() => { delete (globalThis as Record<string, unknown>).game; });

describe("requestDebtMirror", () => {
    it("creates the opposite debt on the selected actor for a GM", async () => {
        const target = {
            id: "data",
            items: [],
            createEmbeddedDocuments: vi.fn().mockResolvedValue([{}]),
        };
        (globalThis as Record<string, unknown>).game = {
            user: { isGM: true },
            actors: { get: (id: string) => id === "data" ? target : undefined },
        };
        const mudlark = { id: "mudlark", name: "Mudlark" } as Actor;

        await requestDebtMirror(mudlark, "data", "debt1", 50000, "iOwe");

        expect(target.createEmbeddedDocuments).toHaveBeenCalledWith("Item", [
            expect.objectContaining({
                name: "Mudlark — Debt",
                system: expect.objectContaining({
                    amount: 50000,
                    type: "debt",
                    debtDirection: "owedToMe",
                    counterpartyName: "Mudlark",
                }),
                flags: { sr3e: { debtMirrorFor: "debt1" } },
            }),
        ]);
    });

    it("relays the mirror request from a player to the GM", async () => {
        const emit = vi.fn();
        (globalThis as Record<string, unknown>).game = { user: { isGM: false }, socket: { emit } };
        const mudlark = { id: "mudlark", name: "Mudlark" } as Actor;

        await requestDebtMirror(mudlark, "data", "debt1", 50000, "iOwe");

        expect(emit).toHaveBeenCalledWith("system.sr3e", expect.objectContaining({
            type: "debtMirrorCreate",
            targetActorId: "data",
            sourceDebtId: "debt1",
        }));
    });
});

describe("registerDebtMirrorRelay", () => {
    it("updates an existing mirror instead of creating duplicates", () => {
        const mirror = {
            getFlag: (_scope: string, key: string) => key === "debtMirrorFor" ? "debt1" : undefined,
            update: vi.fn().mockResolvedValue(undefined),
        };
        const target = {
            id: "data",
            items: [mirror],
            createEmbeddedDocuments: vi.fn(),
        };
        let handler!: (payload: unknown) => void;
        (globalThis as Record<string, unknown>).game = {
            user: { isGM: true },
            actors: { get: (id: string) => id === "data" ? target : undefined },
            socket: { on: (_event: string, callback: (payload: unknown) => void) => { handler = callback; } },
        };

        registerDebtMirrorRelay();
        handler({
            type: "debtMirrorCreate",
            sourceActorId: "mudlark",
            sourceActorName: "Mudlark",
            targetActorId: "data",
            sourceDebtId: "debt1",
            amount: 40000,
            direction: "iOwe",
        });

        expect(mirror.update).toHaveBeenCalled();
        expect(target.createEmbeddedDocuments).not.toHaveBeenCalled();
    });
});
