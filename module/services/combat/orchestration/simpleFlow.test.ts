import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { executeSimpleFlow } from "./simpleFlow";
import { executeAdvancedFlow } from "./advancedFlow";
import { SR3ERoll } from "./SR3ERoll";
import type { ProcedureSetup } from "../procedures/simpleSetups";

function mockRollGlobal(results: number[]) {
    class MockRoll {
        terms = [{ results: results.map(r => ({ result: r, active: true })) }];
        toMessage = vi.fn().mockResolvedValue(undefined);
        async evaluate() { return this; }
    }
    (globalThis as Record<string, unknown>).Roll = MockRoll;
}

beforeEach(() => mockRollGlobal([5]));
afterEach(() => { delete (globalThis as Record<string, unknown>).Roll; });

async function makeRoll(tn = 4) {
    return SR3ERoll.build(1, tn).evaluate();
}

const setup = (selfPublish: boolean, commitFn = vi.fn().mockResolvedValue(undefined)): ProcedureSetup => ({
    kind: "skill", title: "Skill Roll", rollState: { dice: 4, poolDice: 0, karmaDice: 0, targetNumber: 4, modifiers: [] },
    lockPriority: "simple", selfPublish, defenseHint: null,
    exportFn: () => ({} as never), commitFn,
});

describe("executeSimpleFlow", () => {
    it("calls commitFn with roll snapshot and actor", async () => {
        const fn = vi.fn().mockResolvedValue(undefined);
        const s = setup(false, fn);
        const roll = await makeRoll();
        const actor = {};
        await executeSimpleFlow(s, s.rollState, roll, actor);
        expect(fn).toHaveBeenCalledWith(expect.objectContaining({ terms: roll.toSnapshot().terms, meta: { flavor: "Skill Roll", procedureKind: "skill" } }), actor);
    });
    it("commitFn called even when selfPublish false", async () => {
        const fn = vi.fn().mockResolvedValue(undefined);
        await executeSimpleFlow(setup(false, fn), setup(false).rollState, await makeRoll(), {});
        expect(fn).toHaveBeenCalledOnce();
    });
    it("roll.toMessage not called when selfPublish false", async () => {
        const roll = await makeRoll();
        const spy = vi.spyOn(roll, "toMessage").mockResolvedValue(undefined);
        await executeSimpleFlow(setup(false), setup(false).rollState, roll, {});
        expect(spy).not.toHaveBeenCalled();
    });
    it("ChatMessage.create called with rolls array when selfPublish true", async () => {
        const createFn = vi.fn().mockResolvedValue(undefined);
        (globalThis as Record<string, unknown>).ChatMessage = {
            getSpeaker: vi.fn().mockReturnValue({}),
            create: createFn,
        };
        const roll = await makeRoll();
        await executeSimpleFlow(setup(true), setup(true).rollState, roll, {});
        expect(createFn).toHaveBeenCalledWith(expect.objectContaining({ rolls: expect.any(Array) }));
        delete (globalThis as Record<string, unknown>).ChatMessage;
    });

    it("passes the open-test defaulting penalty to both the commit and chat", async () => {
        const create = vi.fn().mockResolvedValue(undefined);
        (globalThis as Record<string, unknown>).ChatMessage = { getSpeaker: () => ({}), create };
        const commit = vi.fn().mockResolvedValue(undefined);
        const s = { ...setup(true, commit), openTest: true };
        const state = { ...s.rollState, modifiers: [{ id: "defaulting-attribute", name: "defaulting-attribute", value: 4, forbidPool: true }] };
        await executeSimpleFlow(s, state, await makeRoll(), { id: "actor", name: "Runner" });
        expect(commit).toHaveBeenCalledWith(expect.objectContaining({
            options: expect.objectContaining({ openTestDefaultingPenalty: 4, targetNumber: null }),
        }), expect.anything());
        expect(create.mock.calls[0]?.[0].content).toContain("5 − 4 = 1");
        delete (globalThis as Record<string, unknown>).ChatMessage;
    });

    it("publishes the Jackpoint login result and counts successes at the final target number", async () => {
        const createFn = vi.fn().mockResolvedValue(undefined);
        (globalThis as Record<string, unknown>).ChatMessage = {
            getSpeaker: vi.fn().mockReturnValue({ actor: "actor" }),
            create: createFn,
        };
        const s = { ...setup(true), matrixLogin: { runId: "run", hostId: "host", nodeId: "jackpoint", deckId: "deck" } };
        const actor = { id: "actor", name: "Decker" };
        const roll = await makeRoll(4);

        await executeSimpleFlow(s, s.rollState, roll, actor);

        expect(createFn).toHaveBeenCalledWith(expect.objectContaining({
            flags: { sr3e: expect.objectContaining({
                matrixLogin: {
                    runId: "run", actorId: "actor", hostId: "host", nodeId: "jackpoint", deckId: "deck", targetNumber: 4,
                },
            }) },
        }));
        delete (globalThis as Record<string, unknown>).ChatMessage;
    });

    it("publishes host-search context for the GM to resolve on a successful roll", async () => {
        const createFn = vi.fn().mockResolvedValue(undefined);
        (globalThis as Record<string, unknown>).ChatMessage = {
            getSpeaker: vi.fn().mockReturnValue({ actor: "actor" }),
            create: createFn,
        };
        const s = {
            ...setup(true),
            matrixHostSearch: { runId: "run", fromHostId: "current-host" },
        };

        await executeSimpleFlow(s, s.rollState, await makeRoll(4), { id: "actor", name: "Decker" });

        expect(createFn).toHaveBeenCalledWith(expect.objectContaining({
            flags: { sr3e: expect.objectContaining({
                matrixHostSearch: {
                    runId: "run", actorId: "actor", fromHostId: "current-host", targetNumber: 4,
                },
            }) },
        }));
        delete (globalThis as Record<string, unknown>).ChatMessage;
    });

    it.each([executeSimpleFlow, executeAdvancedFlow])("publishes resource-search context for either roll mode", async (execute) => {
        const create = vi.fn().mockResolvedValue(undefined);
        (globalThis as Record<string, unknown>).ChatMessage = {
            getSpeaker: () => ({ actor: "actor" }), create,
        };
        const matrixResourceSearch = {
            runId: "run", hostId: "host", deckId: "deck", category: "device" as const, query: "Camera",
        };
        const s = { ...setup(true), matrixResourceSearch };
        await execute(s, s.rollState, await makeRoll(4), { id: "actor", name: "Decker" });
        expect(create).toHaveBeenCalledWith(expect.objectContaining({
            flags: { sr3e: expect.objectContaining({
                matrixResourceSearch: { ...matrixResourceSearch, actorId: "actor", targetNumber: 4 },
            }) },
        }));
        delete (globalThis as Record<string, unknown>).ChatMessage;
    });
});
