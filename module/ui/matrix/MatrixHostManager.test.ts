// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMatrixHost, createMatrixRun } from "../../services/matrix/matrixData";
import { revealHost, revealLink, setEntryLocation } from "../../services/matrix/matrixNavigation";
import { applySuccessfulMatrixLogin } from "../../services/matrix/matrixPlayerAccess";
import MatrixHostManager from "./MatrixHostManager.svelte";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Matrix host manager navigation", () => {
    it("resets the run, logs out participants and hides their tokens after confirmation", async () => {
        class ForcedReplacement {
            constructor(public value: unknown) {}
        }
        function mergeStored(target: Record<string, unknown>, changes: Record<string, unknown>): void {
            for (const [key, value] of Object.entries(changes)) {
                if (value && typeof value === "object" && !Array.isArray(value)) {
                    if (!target[key] || typeof target[key] !== "object" || Array.isArray(target[key])) target[key] = {};
                    mergeStored(target[key] as Record<string, unknown>, value as Record<string, unknown>);
                } else target[key] = value;
            }
        }
        const host = createMatrixHost("host", "Entry", "easy", "blue", () => 1);
        host.networkNodes = [
            { id: "jack", name: "Jackpoint", kind: "access", description: "", securityNotes: "", hiddenFromPlayers: false },
            { id: "secret", name: "Secret", kind: "file", description: "", securityNotes: "", hiddenFromPlayers: true },
        ];
        let run = setEntryLocation(revealHost(createMatrixRun("run", "Reset Run", ["host"]), "host"), "actor", "host");
        run.navigation!.knownNetworkNodes = [{ hostId: "host", nodeId: "secret" }];
        run.navigation!.readFiles = [{ hostId: "host", nodeId: "secret" }];
        run.hostStates.host!.alarmState = "active";
        run.hostStates.host!.accounts = { actor: 3 };
        run.gridAccounts = { grid: { actor: 7 } };
        const flags: Record<string, unknown> = {
            matrixMoveRequest: { id: "req", runId: "run", from: "host", to: "other" },
        };
        const actor = {
            id: "actor", name: "Decker", type: "character", testUserPermission: () => true,
            getFlag: (_scope: string, key: string) => flags[key],
            setFlag: async (_scope: string, key: string, value: unknown) => { flags[key] = value; },
            unsetFlag: async (_scope: string, key: string) => { delete flags[key]; },
        };
        const journal = {
            id: "journal", name: "Reset Run",
            getFlag: (_scope: string, key: string) => key === "matrixRun" ? run : undefined,
            update: vi.fn(async (data: Record<string, unknown>) => {
                const update = data["flags.sr3e.matrixRun"];
                if (update instanceof ForcedReplacement) run = structuredClone(update.value) as typeof run;
                else mergeStored(run as unknown as Record<string, unknown>, update as Record<string, unknown>);
            }),
        };
        const token = (id: string, tokenFlags: Record<string, unknown>) => ({
            id, x: 0, y: 0, hidden: false, getFlag: (_scope: string, key: string) => tokenFlags[key],
        });
        const tokens = [
            token("host-token", { matrixHostToken: { runId: "run", hostId: "host" } }),
            token("persona", { matrixPersonaToken: { runId: "run", actorId: "actor" } }),
            token("secret", { matrixMapNode: { runId: "run", key: 'node:["host","secret"]' } }),
            token("jack", { matrixMapNode: { runId: "run", key: 'node:["host","jack"]' } }),
        ];
        const scene = {
            id: "scene", grid: { size: 100 }, tokens: { contents: tokens },
            getFlag: (_scope: string, key: string) => key === "matrixMap" ? { runId: "run", edges: [] } : undefined,
            setFlag: vi.fn().mockResolvedValue(undefined),
            updateEmbeddedDocuments: vi.fn(async (_type: string, updates: Array<{ _id: string; hidden?: boolean }>) => {
                for (const update of updates) {
                    const target = tokens.find((entry) => entry.id === update._id);
                    if (target && update.hidden !== undefined) target.hidden = update.hidden;
                }
            }),
            createEmbeddedDocuments: vi.fn().mockResolvedValue([]),
        };
        const orphanTokens = [
            token("orphan-secret", { matrixMapNode: { runId: "run", key: 'node:["host","secret"]' } }),
            token("orphan-jack", { matrixMapNode: { runId: "run", key: 'node:["host","jack"]' } }),
        ];
        const orphanScene = {
            id: "orphan", tokens: { contents: orphanTokens }, getFlag: () => undefined,
            updateEmbeddedDocuments: vi.fn(async (_type: string, updates: Array<{ _id: string; hidden?: boolean }>) => {
                for (const update of updates) {
                    const target = orphanTokens.find((entry) => entry.id === update._id);
                    if (target && update.hidden !== undefined) target.hidden = update.hidden;
                }
            }),
        };
        const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        vi.stubGlobal("foundry", {
            data: { operators: { ForcedReplacement } },
            applications: { api: { DialogV2: { confirm } } },
            utils: {},
        });
        vi.stubGlobal("Hooks", { on: () => 1, off: vi.fn() });
        vi.stubGlobal("ui", { notifications: { error: vi.fn(), warn: vi.fn() } });
        vi.stubGlobal("game", {
            user: { isGM: true, id: "gm" }, users: { activeGM: { id: "gm" } },
            settings: { get: () => "" }, i18n: { localize: (key: string) => key },
            items: { contents: [{ type: "matrixhost", system: { host } }] },
            journal: { contents: [journal] },
            actors: { contents: [actor], get: (id: string) => id === actor.id ? actor : undefined },
            scenes: { contents: [scene, orphanScene] },
        });
        render(MatrixHostManager);
        await waitFor(() => expect(screen.queryByText("sr3e.matrixHostManager.loading")).toBeNull());
        await fireEvent.click(screen.getByRole("button", { name: "sr3e.matrixHostManager.runs" }));
        await fireEvent.click(screen.getByRole("button", { name: /Reset Run/ }));
        await fireEvent.click(screen.getByRole("button", { name: "sr3e.matrixHostManager.navigationForgetNode: Entry · Secret" }));
        await waitFor(() => expect(run.navigation?.knownNetworkNodes).toEqual([]));
        expect(run.navigation?.readFiles).toEqual([]);
        await waitFor(() => expect(tokens.find((entry) => entry.id === "secret")?.hidden).toBe(true));
        expect(host.networkNodes[1]?.hiddenFromPlayers).toBe(true);
        await fireEvent.change(screen.getByLabelText("sr3e.matrixHostManager.navigationRevealNode"), {
            target: { value: JSON.stringify(["host", "secret"]) },
        });
        await fireEvent.click(screen.getByRole("button", { name: "sr3e.matrixHostManager.navigationRevealNode" }));
        await waitFor(() => expect(run.navigation?.knownNetworkNodes).toEqual([{ hostId: "host", nodeId: "secret" }]));
        await waitFor(() => expect(tokens.find((entry) => entry.id === "secret")?.hidden).toBe(false));
        journal.update.mockClear();
        const button = screen.getByRole("button", { name: "sr3e.matrixHostManager.resetRun" });
        await fireEvent.click(button);
        expect(journal.update).not.toHaveBeenCalled();
        await fireEvent.click(button);
        await waitFor(() => expect(flags.matrixPlayerView).toMatchObject({
            currentHostId: "", loggedIn: false, hosts: [],
            nodes: [expect.objectContaining({ nodeId: "jack" })],
        }));
        await waitFor(() => expect(tokens.find((entry) => entry.id === "secret")?.hidden).toBe(true));
        expect(tokens.find((entry) => entry.id === "host-token")?.hidden).toBe(true);
        expect(tokens.find((entry) => entry.id === "persona")?.hidden).toBe(true);
        expect(tokens.find((entry) => entry.id === "jack")?.hidden).toBe(false);
        expect(orphanTokens.find((entry) => entry.id === "orphan-secret")?.hidden).toBe(true);
        expect(orphanTokens.find((entry) => entry.id === "orphan-jack")?.hidden).toBe(false);
        expect(flags.matrixMoveRequest).toBeUndefined();
        expect(run).toMatchObject({
            navigation: { knownHostIds: [], locations: {}, participantActorIds: ["actor"] },
            hostStates: { host: { alarmState: "none", accounts: {} } }, gridAccounts: {}, events: [],
        });
        expect(run.navigation?.knownNetworkNodes).toBeUndefined();
        expect(run.navigation?.readFiles).toBeUndefined();
        const updates = journal.update.mock.calls.length;
        await applySuccessfulMatrixLogin({
            id: "old-roll", timestamp: (run.resetAt ?? 0) - 1, speaker: { actor: "actor" }, author: { isGM: true },
            getFlag: (_scope: string, key: string) => key === "matrixLogin"
                ? { runId: "run", actorId: "actor", hostId: "host", nodeId: "jack", deckId: "deck", targetNumber: 4 }
                : key === "reroll" ? { actorId: "actor", results: [{ result: 5 }] } : undefined,
        });
        expect(journal.update).toHaveBeenCalledTimes(updates);
    });

    it("confirms a pending move and publishes the new individual location", async () => {
        const a = createMatrixHost("a", "Entry", "easy", "blue", () => 1);
        const b = createMatrixHost("b", "Research", "easy", "blue", () => 1);
        a.linkedHostIds = ["b"];
        let run = createMatrixRun("run", "Run One", ["a", "b"]);
        run = revealHost(revealHost(run, "a"), "b");
        run = revealLink(run, [a, b], "a", "b");
        run = setEntryLocation(run, "actor", "a");
        let actorHook: (() => void) | undefined;
        const flags: Record<string, unknown> = {};
        class FakeActor {
            id = "actor"; name = "Decker"; type = "character";
            getFlag(_scope: string, key: string) { return flags[key]; }
            async setFlag(_scope: string, key: string, value: unknown) { flags[key] = value; actorHook?.(); }
            async unsetFlag(_scope: string, key: string) { delete flags[key]; actorHook?.(); }
        }
        class FakeHost {
            type = "matrixhost";
            constructor(public id: string, public name: string, public system: { host: typeof a }) {}
        }
        class FakeJournal {
            id = "journal"; name = "Run One";
            getFlag(_scope: string, key: string) { return key === "matrixRun" ? run : undefined; }
            async update(data: Record<string, unknown>) { run = data["flags.sr3e.==matrixRun"] as typeof run; }
        }
        const actor = new FakeActor();
        const journal = new FakeJournal();
        vi.stubGlobal("Hooks", { on: (name: string, callback: () => void) => { if (name === "updateActor") actorHook = callback; return 1; }, off: vi.fn() });
        vi.stubGlobal("ui", { notifications: { error: vi.fn(), warn: vi.fn() } });
        vi.stubGlobal("game", {
            user: { isGM: true, id: "gm" },
            settings: { get: () => "" },
            i18n: { localize: (key: string) => key },
            items: { contents: [new FakeHost("item-a", "Entry", { host: a }), new FakeHost("item-b", "Research", { host: b })] },
            journal: { contents: [journal] },
            actors: { contents: [actor], get: (id: string) => id === actor.id ? actor : undefined },
            scenes: { contents: [] },
        });
        render(MatrixHostManager, { initialHostId: "a" });
        await waitFor(() => expect(screen.queryByText("sr3e.matrixHostManager.loading")).toBeNull());
        expect(screen.getByRole("heading", { name: "sr3e.matrixHostManager.title: Entry (sr3e.matrixHostManager.blue - sr3e.matrixHostManager.easy)" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Entry (sr3e.matrixHostManager.blue - sr3e.matrixHostManager.easy)" })).toBeTruthy();
        const entryClasses = screen.getAllByLabelText("sr3e.matrixHostManager.entryClass");
        const securityCodes = screen.getAllByLabelText("sr3e.matrixHostManager.securityCode");
        for (let i = 0; i < entryClasses.length; i++) {
            const row = entryClasses[i].closest(".matrix-manager__host-security");
            expect(row).not.toBeNull();
            expect(securityCodes[i].closest(".matrix-manager__host-security")).toBe(row);
        }
        const user = userEvent.setup();
        const [newHostName, hostName] = screen.getAllByLabelText("sr3e.matrixHostManager.hostName") as HTMLInputElement[];
        await user.type(newHostName, "New Host");
        await user.clear(hostName);
        await user.type(hostName, "Edited Host");
        const description = screen.getByLabelText("sr3e.matrixHostManager.description") as HTMLTextAreaElement;
        await user.type(description, "Host details");
        expect(newHostName.value).toBe("New Host");
        expect(hostName.value).toBe("Edited Host");
        expect(description.value).toBe("Host details");
        expect(screen.getByRole("heading", { name: "sr3e.matrixHostManager.title: Edited Host (sr3e.matrixHostManager.blue - sr3e.matrixHostManager.easy)" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "sr3e.matrixHostManager.delete" }).classList.contains("danger")).toBe(false);
        await fireEvent.click(screen.getByRole("button", { name: "sr3e.matrixHostManager.runs" }));
        const runForm = screen.getByLabelText("sr3e.matrixHostManager.runName").closest("form");
        expect(runForm?.classList.contains("matrix-manager__form--run")).toBe(true);
        expect(screen.getByLabelText("sr3e.matrixHostManager.reactionMode").closest("form")).toBe(runForm);
        expect(screen.queryByRole("group", { name: "sr3e.matrixHostManager.selectHosts" })).toBeNull();
        await fireEvent.click(screen.getByRole("button", { name: /Run One/ }));
        await actor.setFlag("sr3e", "matrixMoveRequest", { id: "request", runId: "run", from: "a", to: "b" });
        await waitFor(() => expect(screen.getByRole("button", { name: "sr3e.matrixHostManager.navigationApprove" })).toBeTruthy());
        expect(screen.getByText(/Wechsel beantragt|sr3e.matrixHostManager.navigationRequest/)).toBeTruthy();
        await fireEvent.click(screen.getByRole("button", { name: "sr3e.matrixHostManager.navigationApprove" }));
        await waitFor(() => expect(run.navigation?.locations.actor).toBe("b"));
        await waitFor(() => expect(flags.matrixMoveRequest).toBeUndefined());
        expect(flags.matrixPlayerView).toMatchObject({ currentHostId: "b" });
    });

    it("creates an empty draft, saves host assignments, then starts the run", async () => {
        const host = createMatrixHost("host-1", "Entry", "easy", "blue", () => 1);
        const journalEntries: FakeRunJournal[] = [];
        class FakeRunJournal {
            constructor(public id: string, public name: string, public run: unknown) {}
            getFlag(_scope: string, key: string) { return key === "matrixRun" ? this.run : undefined; }
            async update(data: Record<string, unknown>) {
                this.name = String(data.name ?? this.name);
                if (data["flags.sr3e.==matrixRun"]) this.run = data["flags.sr3e.==matrixRun"];
            }
            async delete() {}
        }
        class FakeHost {
            type = "matrixhost";
            constructor(public id: string, public name: string, public system: { host: typeof host }) {}
        }
        vi.stubGlobal("Hooks", { on: () => 1, off: vi.fn() });
        vi.stubGlobal("foundry", { utils: { randomID: () => "run-draft" } });
        vi.stubGlobal("ui", { notifications: { error: vi.fn(), warn: vi.fn() } });
        vi.stubGlobal("JournalEntry", {
            create: async (data: { name: string; flags: { sr3e: { matrixRun: unknown } } }) => {
                const run = data.flags.sr3e.matrixRun;
                const document = new FakeRunJournal("journal-run", String(data.name), run);
                journalEntries.push(document);
                return document;
            },
        });
        vi.stubGlobal("game", {
            user: { isGM: true, id: "gm" },
            settings: { get: () => "" },
            i18n: { localize: (key: string) => key },
            items: { contents: [new FakeHost("item-host", "Entry", { host })] },
            journal: { contents: journalEntries },
            actors: { contents: [] },
            scenes: { contents: [] },
        });

        render(MatrixHostManager);
        await waitFor(() => expect(screen.queryByText("sr3e.matrixHostManager.loading")).toBeNull());
        await fireEvent.click(screen.getByRole("button", { name: "sr3e.matrixHostManager.runs" }));
        const user = userEvent.setup();
        await user.type(screen.getByLabelText("sr3e.matrixHostManager.runName"), "Test Draft");
        await user.click(screen.getByRole("button", { name: "sr3e.matrixHostManager.createRun" }));

        await waitFor(() => expect(journalEntries[0]?.run).toMatchObject({
            status: "draft",
            hostIds: [],
        }));
        const startButton = screen.getByRole("button", { name: "sr3e.matrixHostManager.startRun" }) as HTMLButtonElement;
        expect(startButton.disabled).toBe(true);

        await user.click(screen.getByRole("checkbox", { name: "Entry" }));
        await user.click(screen.getByRole("button", { name: "sr3e.matrixHostManager.saveRunHosts" }));
        await waitFor(() => expect(journalEntries[0]?.run).toMatchObject({ hostIds: ["host-1"] }));
        expect(startButton.disabled).toBe(false);

        await user.click(startButton);
        await waitFor(() => expect(journalEntries[0]?.run).toMatchObject({
            status: "active",
            hostIds: ["host-1"],
            currentHostId: "host-1",
        }));
        expect((journalEntries[0]?.run as { startedAt: number }).startedAt).toEqual(expect.any(Number));
    });
});
