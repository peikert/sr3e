import { afterEach, describe, expect, it, vi } from "vitest";
import { createMatrixHost, createMatrixRun, resetMatrixRun } from "./matrixData";
import { addRunParticipant, revealHost, revealLink, setEntryLocation } from "./matrixNavigation";
import {
    applyMatrixResourceSearch, applySuccessfulMatrixHostSearch, applySuccessfulMatrixLogin, publishPlayerViews, readPlayerView,
    registerMatrixLoginHook, requestMatrixMove, targetedMatrixHost, targetedMatrixSelection,
} from "./matrixPlayerAccess";

afterEach(() => vi.unstubAllGlobals());

function actor() {
    const flags: Record<string, unknown> = {};
    return {
        id: "actor", name: "Decker", items: [] as Array<{ type: string; system: { jackedIn?: boolean } }>,
        getFlag: (_scope: string, key: string) => flags[key],
        setFlag: async (_scope: string, key: string, value: unknown) => { flags[key] = value; },
        unsetFlag: async (_scope: string, key: string) => { delete flags[key]; },
        testUserPermission: vi.fn(() => true),
    };
}

describe("Matrix player access", () => {
    it("publishes only a sanitized view and clears it and pending requests when the run ends", async () => {
        const character = actor();
        const host = createMatrixHost("host", "Public", "easy", "blue", () => 1);
        host.gmNotes = "SECRET";
        host.networkNodes = [
            { id: "file", kind: "file", name: "Visible file", description: "", securityNotes: "SECRET", hiddenFromPlayers: false },
            { id: "hidden", kind: "device", name: "Hidden device", description: "", securityNotes: "", hiddenFromPlayers: true },
        ];
        const run = setEntryLocation(revealHost(createMatrixRun("run", "Run", ["host"]), "host"), "actor", "host");
        vi.stubGlobal("game", { user: { isGM: true }, actors: { get: () => character } });
        await publishPlayerViews(run, [host]);
        const view = readPlayerView(character as never);
        expect(view?.hosts).toEqual([{
            id: "host", name: "Public",
            subsystems: { access: 8, control: 8, index: 8, file: 8, periphery: 8 },
            subsystemBonus: 0,
        }]);
        expect(view?.nodes).toEqual([{ hostId: "host", nodeId: "file", name: "Visible file", kind: "file" }]);
        expect(JSON.stringify(view)).not.toContain("SECRET");
        await character.setFlag("sr3e", "matrixMoveRequest", { id: "id", runId: "run", from: "host", to: "other" });
        await publishPlayerViews({ ...run, status: "completed" }, [host]);
        expect(readPlayerView(character as never)).toBeNull();
        expect(character.getFlag("sr3e", "matrixMoveRequest")).toBeUndefined();
    });

    it("publishes visible Jackpoints to a participant before assigning a host", async () => {
        const character = actor();
        const host = createMatrixHost("hidden", "Secret host", "easy", "blue", () => 1);
        host.networkNodes = [{
            id: "jackpoint", kind: "access", name: "Jackpoint", description: "",
            securityNotes: "", hiddenFromPlayers: false,
        }];
        const run = addRunParticipant(createMatrixRun("run", "Run", ["hidden"]), "actor");
        vi.stubGlobal("game", { user: { isGM: true }, actors: { get: () => character } });

        await publishPlayerViews(run, [host]);

        const view = readPlayerView(character as never);
        expect(view).toMatchObject({
            currentHostId: "",
            loggedIn: false,
            nodes: [{ hostId: "hidden", nodeId: "jackpoint", name: "Jackpoint", kind: "access" }],
        });
        expect(JSON.stringify(view)).not.toContain("Secret host");
    });

    it.each(["access", "device"] as const)("rolls security once and permits a Karma reroll for %s entry", async (kind) => {
        const character = actor();
        const deck = { id: "deck", type: "cyberdeck", system: { jackedIn: true, persona: { masking: 8 } } };
        const items = Object.assign([deck], { get: (id: string) => id === "deck" ? deck : undefined });
        Object.assign(character, { items });
        const host = createMatrixHost("hidden", "Secret host", "easy", "blue", () => 1);
        host.networkNodes = [{
            id: "jackpoint", kind, name: "Jackpoint", description: "",
            securityNotes: "", hiddenFromPlayers: false,
            ...(kind === "device" ? { directHostEntry: true } : {}),
        }];
        let run = resetMatrixRun(addRunParticipant(createMatrixRun("run", "Run", ["hidden"]), "actor"), 1);
        const runDocument = {
            id: "run-entry",
            name: "Run",
            getFlag: (_scope: string, key: string) => key === "matrixRun" ? run : undefined,
            update: vi.fn(async (updates: Record<string, unknown>) => {
                run = updates["flags.sr3e.==matrixRun"] as typeof run;
            }),
        };
        const layoutDocument = {
            id: "layout", name: "Layout", ownership: { default: 0 },
            getFlag: (_scope: string, key: string) => key === "matrixEditorLayout"
                ? { sceneId: "scene", runId: "run", positions: [{ hostId: "hidden", x: 200, y: 200 }] }
                : undefined,
        };
        type Token = { id: string; x: number; y: number; hidden: boolean; actorId?: string; getFlag: (scope: string, key: string) => unknown };
        const tokens: Token[] = [{
            id: "persona", x: 0, y: 0, hidden: false,
            getFlag: (_scope, key) => key === "matrixPersonaToken" ? { runId: "run", actorId: "actor" } : undefined,
        }, {
            id: "free-persona", x: 50, y: 70, hidden: false, actorId: "actor",
            getFlag: (_scope, key) => key === "matrixFreePersonaToken" ? { actorId: "actor", deckId: "deck" } : undefined,
        }];
        const sceneFlags: Record<string, unknown> = { matrixMap: { runId: "run", edges: [] } };
        const scene = {
            id: "scene", grid: { size: 100 }, tokens: { contents: tokens },
            getFlag: (_scope: string, key: string) => sceneFlags[key],
            setFlag: vi.fn(async (_scope: string, key: string, value: unknown) => { sceneFlags[key] = value; }),
            createEmbeddedDocuments: vi.fn(async (_type: string, data: Record<string, unknown>[]) => {
                for (const entry of data) {
                    const flags = (entry.flags as { sr3e: Record<string, unknown> }).sr3e;
                    tokens.push({
                        id: "host-token", x: Number(entry.x), y: Number(entry.y), hidden: false,
                        getFlag: (_scope, key) => flags[key],
                    });
                }
            }),
            updateEmbeddedDocuments: vi.fn().mockResolvedValue(undefined),
        };
        const hostRoll = vi.fn().mockResolvedValue(undefined);
        const dice = vi.fn();
        vi.stubGlobal("Roll", class {
            terms = [{ results: [{ result: 5 }, { result: 1 }] }];
            constructor(formula: string) { dice(formula); }
            async evaluate() { return this; }
            toMessage = hostRoll;
        });
        vi.stubGlobal("ChatMessage", { getWhisperRecipients: () => [{ id: "gm" }] });
        vi.stubGlobal("game", {
            user: { id: "gm", isGM: true },
            users: { activeGM: { id: "gm" }, get: () => undefined },
            i18n: { localize: (key: string) => key },
            settings: { get: () => "" },
            actors: { get: () => character },
            journal: { contents: [runDocument, layoutDocument] },
            items: { contents: [{ type: "matrixhost", system: { host } }] },
            scenes: { contents: [scene] },
        });
        await publishPlayerViews(run, [host]);

        const hooks = new Map<string, (message: unknown) => void>();
        vi.stubGlobal("Hooks", { on: (name: string, callback: (message: unknown) => void) => hooks.set(name, callback) });
        registerMatrixLoginHook();
        let dieResult = 2;
        const login = {
            runId: "run", actorId: "actor", hostId: "hidden", nodeId: "jackpoint",
            deckId: "deck", targetNumber: 4,
        };
        const message = {
            id: "message",
            timestamp: 2,
            speaker: { actor: "actor" },
            author: { id: "player", isGM: false },
            getFlag: (_scope: string, key: string) => key === "matrixLogin" ? login
                : key === "reroll" ? { actorId: "actor", results: [{ result: dieResult }] }
                    : undefined,
        };
        hooks.get("createChatMessage")?.(message);
        await vi.waitFor(() => expect(hostRoll).toHaveBeenCalledOnce());
        expect(dice).toHaveBeenCalledWith("4d6x4");
        expect(run.hostStates.hidden?.accounts.actor).toBe(1);
        expect(run.navigation?.locations.actor).toBeUndefined();
        expect(run.events).toHaveLength(1);

        dieResult = 5;
        hooks.get("updateChatMessage")?.(message);
        await vi.waitFor(() => expect(run.navigation?.locations.actor).toBe("hidden"));
        expect(run.navigation?.knownHostIds).toEqual(["hidden"]);
        expect(run.hostStates.hidden?.accounts.actor).toBe(1);
        expect(run.events).toHaveLength(1);
        expect(dice).toHaveBeenCalledOnce();
        expect(hostRoll).toHaveBeenCalledWith(expect.objectContaining({ whisper: ["gm"] }));
        await vi.waitFor(() => expect(readPlayerView(character as never)).toMatchObject({
            currentHostId: "hidden", loggedIn: true,
        }));
        await vi.waitFor(() => expect(scene.createEmbeddedDocuments).toHaveBeenCalledWith("Token", [
            expect.objectContaining({ name: "Secret host", hidden: false, x: 150, y: 150 }),
        ]));
        await vi.waitFor(() => expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [
            { _id: "persona", x: 150, y: 150 },
        ]));
        expect(sceneFlags.matrixPersonaLinks).toEqual({ runId: "run", links: [{ tokenId: "free-persona", hostId: "hidden" }] });
        expect(tokens.find((token) => token.id === "free-persona")).toMatchObject({ x: 50, y: 70 });
        await applySuccessfulMatrixLogin(message);
        await vi.waitFor(() => expect(hostRoll).toHaveBeenCalledOnce());
        expect(run.events).toHaveLength(1);
    });

    it("does not process a login on a non-active GM client", async () => {
        const getFlag = vi.fn();
        vi.stubGlobal("game", { user: { id: "gm2", isGM: true }, users: { activeGM: { id: "gm1" } } });
        await applySuccessfulMatrixLogin({ id: "message", getFlag });
        expect(getFlag).not.toHaveBeenCalled();
    });

    it("prompts the GM to reveal a connected host after a successful Index search", async () => {
        const character = actor();
        const a = createMatrixHost("a", "Current host", "easy", "blue", () => 1);
        const b = createMatrixHost("b", "Connected host", "easy", "blue", () => 1);
        a.linkedHostIds = ["b"];
        let run = setEntryLocation(revealHost(createMatrixRun("run", "Run", ["a", "b"]), "a"), "actor", "a");
        const runDocument = {
            id: "run-entry",
            name: "Run",
            getFlag: (_scope: string, key: string) => key === "matrixRun" ? run : undefined,
            update: vi.fn(async (updates: Record<string, unknown>) => {
                run = updates["flags.sr3e.==matrixRun"] as typeof run;
            }),
        };
        const input = vi.fn().mockResolvedValue({ hostId: "b" });
        vi.stubGlobal("foundry", { applications: { api: { DialogV2: { input } } } });
        vi.stubGlobal("ui", { notifications: { info: vi.fn() } });
        vi.stubGlobal("game", {
            user: { id: "gm", isGM: true },
            users: { activeGM: { id: "gm" } },
            i18n: { localize: (key: string) => key },
            actors: { get: () => character },
            journal: { contents: [runDocument] },
            items: { contents: [a, b].map((host) => ({ type: "matrixhost", system: { host } })) },
            scenes: { contents: [] },
        });
        const message = {
            id: "host-search-success",
            speaker: { actor: "actor" },
            author: { id: "player", isGM: false },
            getFlag: (_scope: string, key: string) => key === "matrixHostSearch"
                ? { runId: "run", actorId: "actor", fromHostId: "a", targetNumber: 4 }
                : key === "reroll" ? { actorId: "actor", results: [{ result: 5 }] } : undefined,
        };

        await applySuccessfulMatrixHostSearch(message);

        expect(input).toHaveBeenCalledOnce();
        expect(input).toHaveBeenCalledWith(expect.objectContaining({
            content: expect.stringContaining("Connected host"),
        }));
        expect(run.navigation?.knownHostIds).toEqual(["a", "b"]);
        expect(run.navigation?.knownLinks).toEqual([{ from: "a", to: "b" }]);
        expect(readPlayerView(character as never)?.hosts.map((host) => host.id)).toEqual(["a", "b"]);
    });

    it("does not prompt the GM when the Index search has no successes", async () => {
        const input = vi.fn();
        vi.stubGlobal("foundry", { applications: { api: { DialogV2: { input } } } });
        vi.stubGlobal("game", {
            user: { id: "gm", isGM: true },
            users: { activeGM: { id: "gm" } },
        });
        await applySuccessfulMatrixHostSearch({
            id: "host-search-failure",
            speaker: { actor: "actor" },
            getFlag: (_scope: string, key: string) => key === "matrixHostSearch"
                ? { runId: "run", actorId: "actor", fromHostId: "a", targetNumber: 4 }
                : key === "reroll" ? { actorId: "actor", results: [{ result: 2 }] } : undefined,
        });
        expect(input).not.toHaveBeenCalled();
    });

    it("accumulates file-search net successes, records security on failure, and reveals only the GM's choice", async () => {
        const character = actor();
        const deck = { id: "deck", type: "cyberdeck", system: { jackedIn: true, persona: { masking: 8 } } };
        Object.assign(character, { items: Object.assign([deck], { get: (id: string) => id === "deck" ? deck : undefined }) });
        const host = createMatrixHost("host", "Host", "easy", "blue", () => 1);
        host.networkNodes = [
            { id: "file", kind: "file", name: "Personnel", description: "", securityNotes: "", hiddenFromPlayers: true },
            { id: "device", kind: "device", name: "Camera", description: "", securityNotes: "", hiddenFromPlayers: true },
        ];
        let run = setEntryLocation(revealHost(createMatrixRun("run", "Run", ["host"]), "host"), "actor", "host");
        const document = {
            id: "run-entry", name: "Run",
            getFlag: (_scope: string, key: string) => key === "matrixRun" ? run : undefined,
            update: vi.fn(async (changes: Record<string, unknown>) => { run = changes["flags.sr3e.==matrixRun"] as typeof run; }),
        };
        const hostRoll = vi.fn().mockResolvedValue(undefined);
        const rollSpy = vi.fn();
        vi.stubGlobal("Roll", class {
            terms = [{ results: [{ result: 5 }] }];
            constructor(formula: string) { rollSpy(formula); }
            async evaluate() { return this; }
            toMessage = hostRoll;
        });
        const chat = vi.fn().mockResolvedValue(undefined);
        vi.stubGlobal("ChatMessage", { getWhisperRecipients: () => [{ id: "gm" }], create: chat });
        const input = vi.fn().mockResolvedValueOnce({ result: "" }).mockResolvedValueOnce({ result: "node:file" })
            .mockResolvedValueOnce({ result: "__none__" }).mockResolvedValueOnce({ result: "node:device" });
        vi.stubGlobal("foundry", { applications: { api: { DialogV2: { input } } } });
        vi.stubGlobal("game", {
            user: { id: "gm", isGM: true }, users: { activeGM: { id: "gm" } },
            i18n: { localize: (key: string) => key }, actors: { get: () => character },
            journal: { contents: [document] }, items: { contents: [{ type: "matrixhost", system: { host } }] },
            scenes: { contents: [] },
        });
        await publishPlayerViews(run, [host]);
        const message = (id: string, results: Array<{ result: number }>, category = "file", query = "Personnel") => ({
            id, speaker: { actor: "actor" }, author: { isGM: true },
            getFlag: (_scope: string, key: string) => key === "matrixResourceSearch"
                ? { runId: "run", actorId: "actor", hostId: "host", deckId: "deck", category, query, targetNumber: 4 }
                : key === "reroll" ? { actorId: "actor", results } : undefined,
        });

        await applyMatrixResourceSearch(message("failed-search", [{ result: 1 }]));
        expect(run.hostStates.host.accounts.actor).toBe(1);
        expect(input).not.toHaveBeenCalled();
        const dice = [{ result: 5 }, { result: 5 }];
        await applyMatrixResourceSearch(message("file-search-1", dice));
        dice.push({ result: 5 }, { result: 5 });
        await applyMatrixResourceSearch(message("file-search-1", dice));
        expect(rollSpy).toHaveBeenCalledTimes(2);
        expect(input).toHaveBeenCalledTimes(1);
        expect(input.mock.calls[0][0].content).not.toContain("Personnel</option>");
        expect(input.mock.calls[0][0].content).toContain("__none__");
        await applyMatrixResourceSearch(message("file-search-2", [{ result: 5 }, { result: 5 }, { result: 5 }]));
        expect(input).toHaveBeenCalledTimes(2);
        expect(input.mock.calls[1][0].content).toContain("Personnel</option>");
        expect(input.mock.calls[1][0].content).not.toContain("Camera</option>");
        expect(run.hostStates.host.accounts.actor).toBe(3);
        expect(run.navigation?.knownNetworkNodes).toEqual([{ hostId: "host", nodeId: "file" }]);
        expect(readPlayerView(character as never)?.nodes?.map((node) => node.name)).toEqual(["Personnel"]);
        expect(chat).toHaveBeenCalledTimes(4);
        expect(chat).toHaveBeenLastCalledWith(expect.objectContaining({ content: expect.stringContaining("Personnel") }));
        await applyMatrixResourceSearch(message("file-search-2", [{ result: 5 }, { result: 5 }, { result: 5 }]));
        expect(rollSpy).toHaveBeenCalledTimes(3);
        expect(chat).toHaveBeenCalledTimes(4);
        const four = [{ result: 5 }, { result: 5 }, { result: 5 }, { result: 5 }];
        await applyMatrixResourceSearch(message("device-none", four, "device", "Elevator"));
        expect(run.navigation?.knownNetworkNodes).toEqual([{ hostId: "host", nodeId: "file" }]);
        expect(chat).toHaveBeenLastCalledWith(expect.objectContaining({ content: expect.stringContaining("resourceSearchNothingFound") }));
        await applyMatrixResourceSearch(message("device-found", four, "device", "Camera"));
        expect(run.navigation?.knownNetworkNodes).toContainEqual({ hostId: "host", nodeId: "device" });
        expect(input.mock.calls[3][0].content).toContain("Camera</option>");
    });

    it("resolves a connected host login and a reroll only once through the chat hook", async () => {
        const character = actor();
        const deck = { id: "deck", type: "cyberdeck", system: { jackedIn: true, persona: { masking: 8 } } };
        Object.assign(character, { items: Object.assign([deck], { get: (id: string) => id === "deck" ? deck : undefined }) });
        const a = createMatrixHost("a", "A", "easy", "blue", () => 1);
        const b = createMatrixHost("b", "B", "easy", "blue", () => 1);
        a.linkedHostIds = ["b"];
        let run = revealLink(revealHost(revealHost(createMatrixRun("run", "Run", ["a", "b"]), "a"), "b"), [a, b], "a", "b");
        run = setEntryLocation(run, "actor", "a");
        const document = {
            id: "run-entry", name: "Run",
            getFlag: (_scope: string, key: string) => key === "matrixRun" ? run : undefined,
            update: vi.fn(async (changes: Record<string, unknown>) => { run = changes["flags.sr3e.==matrixRun"] as typeof run; }),
        };
        const rollSpy = vi.fn();
        vi.stubGlobal("Roll", class {
            terms = [{ results: [{ result: 5 }, { result: 5 }] }];
            constructor(formula: string) { rollSpy(formula); }
            async evaluate() { return this; }
            toMessage = vi.fn().mockResolvedValue(undefined);
        });
        vi.stubGlobal("ChatMessage", { getWhisperRecipients: () => [{ id: "gm" }] });
        vi.stubGlobal("game", {
            user: { id: "gm", isGM: true }, users: { activeGM: { id: "gm" } },
            i18n: { localize: (key: string) => key }, actors: { get: () => character },
            journal: { contents: [document] },
            items: { contents: [a, b].map((host) => ({ type: "matrixhost", system: { host } })) },
            scenes: { contents: [] },
        });
        await publishPlayerViews(run, [a, b]);
        let results = [{ result: 5 }];
        const message = {
            id: "msg", speaker: { actor: "actor" }, author: { isGM: true },
            getFlag: (_scope: string, key: string) => key === "matrixLogin"
                ? { runId: "run", actorId: "actor", hostId: "b", fromHostId: "a", deckId: "deck", targetNumber: 4 }
                : key === "reroll" ? { actorId: "actor", results } : undefined,
        };
        await applySuccessfulMatrixLogin(message);
        expect(run.navigation?.locations.actor).toBe("a");
        expect(run.hostStates.b?.accounts.actor).toBe(2);
        results = [{ result: 5 }, { result: 6 }];
        await applySuccessfulMatrixLogin(message);
        expect(run.navigation?.locations.actor).toBe("b");
        expect(readPlayerView(character as never)?.currentHostId).toBe("b");
        expect(run.events).toHaveLength(1);
        expect(run.hostStates.b?.accounts.actor).toBe(2);
        await applySuccessfulMatrixLogin(message);
        expect(rollSpy).toHaveBeenCalledOnce();
    });

    it("rejects requests to non-neighbors and duplicate pending requests", async () => {
        const character = actor();
        const view = { runId: "run", runName: "Run", currentHostId: "a", hosts: [{ id: "a", name: "A" }, { id: "b", name: "B" }], links: [{ from: "a", to: "b" }] };
        vi.stubGlobal("foundry", { utils: { randomID: () => "id" } });
        await expect(requestMatrixMove(character as never, view, "c")).rejects.toThrow();
        await requestMatrixMove(character as never, view, "b");
        await expect(requestMatrixMove(character as never, view, "b")).rejects.toThrow();
    });

    it("accepts only a unique host token for the selected run", () => {
        const token = (runId: string, hostId: string) => ({ document: { getFlag: () => ({ runId, hostId }) } });
        vi.stubGlobal("game", { user: { targets: new Set([token("other", "x"), token("run", "b")]) } });
        expect(targetedMatrixHost("run")).toBe("b");
        vi.stubGlobal("game", { user: { targets: new Set([token("run", "a"), token("run", "b")]) } });
        expect(() => targetedMatrixHost("run")).toThrow();
    });

    it("resolves selected Matrix resource tokens to their host and node IDs", () => {
        const token = (runId: string, key: string) => ({
            document: { getFlag: (_scope: string, flag: string) => flag === "matrixMapNode" ? { runId, key } : undefined },
        });
        vi.stubGlobal("game", { user: { targets: new Set([token("other", 'node:["x","secret"]'), token("run", 'node:["host","file"]')]) } });
        expect(targetedMatrixSelection("run")).toEqual({ kind: "node", hostId: "host", nodeId: "file" });
        vi.stubGlobal("game", { user: { targets: new Set([token("run", 'node:["host","file"]'), token("run", 'node:["host","device"]')]) } });
        expect(() => targetedMatrixSelection("run")).toThrow(/only one/i);
    });

});
