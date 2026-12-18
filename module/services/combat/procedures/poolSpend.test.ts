import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { spendProcedureFocus, spendProcedurePool } from "./poolSpend";

beforeEach(() => vi.stubGlobal("game", { combat: { started: true } }));
afterEach(() => vi.unstubAllGlobals());

describe("spendProcedurePool", () => {
    it("returns actor dice pool updates for normal pools", async () => {
        const actor = { system: { dicePools: { spell: { spent: 1 } } } };
        await expect(spendProcedurePool(actor, "spell", 2)).resolves.toEqual({ "system.dicePools.spell.spent": 3 });
    });

    it("updates focus item spent dice for item-backed focus pools", async () => {
        const update = vi.fn();
        const actor = {
            items: {
                get: () => ({ system: { dice: { spent: 1 } }, update }),
            },
        };
        await expect(spendProcedurePool(actor, "focus:abc", 2)).resolves.toEqual({});
        expect(update).toHaveBeenCalledWith({ "system.dice.spent": 3 }, { render: false });
    });

    it("spends additive focus dice separately from actor pool dice", async () => {
        const update = vi.fn();
        const actor = { items: { get: () => ({ system: { dice: { spent: 2 } }, update }) } };
        await spendProcedureFocus(actor, "focus:abc", 3);
        expect(update).toHaveBeenCalledWith({ "system.dice.spent": 5 }, { render: false });
    });

    it("does not spend actor or focus pools outside an active combat", async () => {
        vi.stubGlobal("game", { combat: { started: false } });
        const update = vi.fn();
        const actor = {
            system: { dicePools: { spell: { spent: 1 } } },
            items: { get: () => ({ system: { dice: { spent: 1 } }, update }) },
        };

        await expect(spendProcedurePool(actor, "spell", 2)).resolves.toEqual({});
        await spendProcedureFocus(actor, "focus:abc", 2);
        expect(update).not.toHaveBeenCalled();
    });
});
