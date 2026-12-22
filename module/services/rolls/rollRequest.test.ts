import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ open: vi.fn(), buildAttribute: vi.fn(), buildSkill: vi.fn() }));
vi.mock("../combat/procedures/composerService.svelte", () => ({ openComposer: mocks.open }));
vi.mock("../combat/procedures/simpleSetups", () => ({
    buildAttributeSetup: mocks.buildAttribute,
    buildSkillSetup: mocks.buildSkill,
}));

import {
    buildRequestedSetup,
    fulfillRollRequest,
    getAssignedPlayerCharacters,
    postControlledTokenRollRequests,
    postRollRequest,
    type RollRequestFlag,
} from "./rollRequest";

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

const request: RollRequestFlag = {
    kind: "attribute", key: "body", name: "body", label: "Body",
    hidden: false, targetNumber: 5, actorIds: null,
};

describe("requested rolls", () => {
    it("lists distinct characters assigned to non-GM users, including offline users", () => {
        const runner = { id: "runner", type: "character" };
        const offline = { id: "offline", type: "character" };
        vi.stubGlobal("game", { users: { contents: [
            { isGM: false, character: runner },
            { isGM: false, character: runner },
            { isGM: false, active: false, character: offline },
            { isGM: true, character: { id: "gm", type: "character" } },
            { isGM: false, character: { id: "vehicle", type: "vehicle" } },
            { isGM: false, character: null },
        ] } });

        expect(getAssignedPlayerCharacters()).toEqual([runner, offline]);
    });

    it("opens each selected actor's composer without opening their sheet", () => {
        const actor = { id: "runner", isOwner: true, sheet: { rendered: false, render: vi.fn() } };
        const setup = { rollState: { targetNumber: 4 } };
        mocks.buildAttribute.mockReturnValue(setup);
        vi.stubGlobal("game", { user: { character: actor }, actors: { get: () => actor } });

        fulfillRollRequest({ ...request, actorIds: ["runner"] });

        expect(mocks.open).toHaveBeenCalledWith(
            expect.objectContaining({ rollState: { targetNumber: 5 } }), actor,
        );
        expect(actor.sheet.render).not.toHaveBeenCalled();
    });

    it("uses the matching character specialization for a requested skill", () => {
        const skill = {
            id: "firearms",
            name: "Firearms",
            type: "skill",
            flags: { sr3e: { skillCatalog: { uuid: "catalog-firearms" } } },
            system: {
                skillType: "active",
                activeSkill: { specializations: [{ name: "Pistols" }, { name: "Rifles" }] },
            },
        };
        const actor = { items: { contents: [skill] } };
        const setup = { rollState: { targetNumber: 4 } };
        mocks.buildSkill.mockReturnValue(setup);

        const configured = buildRequestedSetup(actor as never, {
            ...request,
            kind: "skill",
            key: "catalog-firearms",
            name: "Firearms",
            label: "Firearms (Rifles)",
            specialization: "Rifles",
        });
        expect(configured?.rollState.targetNumber).toBe(5);
        expect(mocks.buildSkill).toHaveBeenCalledWith(actor, "firearms", 1, "Firearms (Rifles)");
    });

    it("requires defaulting when an active specialization is missing", () => {
        const skill = {
            id: "firearms",
            name: "Firearms",
            type: "skill",
            flags: { sr3e: { skillCatalog: { uuid: "catalog-firearms" } } },
            system: {
                skillType: "active",
                activeSkill: { linkedAttribute: "quickness", specializations: [] },
            },
        };
        const actor = { items: { contents: [skill] } };
        mocks.buildSkill.mockReturnValue({ rollState: { targetNumber: 4 } });

        const setup = buildRequestedSetup(actor as never, {
            ...request,
            kind: "skill",
            key: "catalog-firearms",
            name: "Firearms",
            label: "Firearms (Rifles)",
            specialization: "Rifles",
        });

        expect(setup).toMatchObject({
            defaultingAttributeKey: "quickness",
            defaultingExcludeSkillId: null,
            defaultingRequired: true,
        });
        expect(mocks.buildSkill).toHaveBeenCalledWith(actor, "firearms", null, "Firearms (Rifles)");
    });

    it("offers defaulting when the requested active skill is missing", () => {
        const setup = buildRequestedSetup({ items: { contents: [] } } as never, {
            ...request,
            kind: "skill",
            key: "catalog-firearms",
            name: "Firearms",
            label: "Firearms",
            skillType: "active",
            linkedAttribute: "quickness",
        });

        expect(setup).toMatchObject({
            kind: "skill",
            defaultingAttributeKey: "quickness",
            defaultingExcludeSkillId: null,
            defaultingRequired: true,
        });
    });

    it.each(["knowledge", "language"] as const)(
        "does not allow defaulting for a missing %s skill",
        (skillType) => {
            const setup = buildRequestedSetup({ items: { contents: [] } } as never, {
                ...request,
                kind: "skill",
                key: "catalog-skill",
                name: "Missing",
                label: "Missing",
                skillType,
                linkedAttribute: "intelligence",
            });

            expect(setup).toBeNull();
        },
    );

    it.each(["knowledge", "language"] as const)(
        "fails a missing %s specialization instead of rolling its base skill",
        (skillType) => {
            const skill = {
                id: "missing-specialization",
                name: "Knowledge",
                type: "skill",
                flags: { sr3e: { skillCatalog: { uuid: "catalog-skill" } } },
                system: {
                    skillType,
                    [`${skillType}Skill`]: { linkedAttribute: "intelligence", specializations: [] },
                },
            };

            expect(buildRequestedSetup({ items: { contents: [skill] } } as never, {
                ...request,
                kind: "skill",
                key: "catalog-skill",
                name: "Knowledge",
                label: "Knowledge (Corporate)",
                specialization: "Corporate",
                skillType,
                linkedAttribute: "intelligence",
            })).toBeNull();
        },
    );

    it("does not use other owned actors when a player has no assigned character", () => {
        const warn = vi.fn();
        vi.stubGlobal("game", {
            user: { isGM: false, character: null },
            actors: { contents: [{ id: "npc", type: "character", isOwner: true }] },
            i18n: { localize: (key: string) => key },
        });
        vi.stubGlobal("ui", { notifications: { warn } });

        fulfillRollRequest(request);

        expect(mocks.open).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalledOnce();
    });

    it("opens the player's assigned character for an all-player request", () => {
        const runner = { id: "runner", type: "character", isOwner: true };
        mocks.buildAttribute.mockReturnValue({ rollState: {} });
        vi.stubGlobal("game", { user: { isGM: false, character: runner } });

        fulfillRollRequest(request);

        expect(mocks.open).toHaveBeenCalledOnce();
        expect(mocks.open).toHaveBeenCalledWith(expect.anything(), runner);
    });

    it("only opens the assigned character for an individual player request", () => {
        const own = { id: "own", type: "character", isOwner: true };
        const other = { id: "other", type: "character", isOwner: true };
        mocks.buildAttribute.mockReturnValue({ rollState: {} });
        vi.stubGlobal("game", {
            user: { isGM: false, character: own },
            actors: { get: (id: string) => id === own.id ? own : other },
        });

        fulfillRollRequest({ ...request, actorIds: ["own", "other"] });

        expect(mocks.open).toHaveBeenCalledOnce();
        expect(mocks.open).toHaveBeenCalledWith(expect.anything(), own);
    });

    it("only uses controlled assigned player characters for a GM's all-player request", () => {
        const runner = { id: "runner", type: "character", isOwner: true };
        const npc = { id: "npc", type: "character", isOwner: true };
        mocks.buildAttribute.mockReturnValue({ rollState: {} });
        vi.stubGlobal("game", {
            user: { isGM: true },
            users: { contents: [{ isGM: false, character: runner }] },
        });
        vi.stubGlobal("canvas", { tokens: { controlled: [{ actor: runner }, { actor: runner }, { actor: npc }] } });

        fulfillRollRequest(request);

        expect(mocks.open).toHaveBeenCalledOnce();
        expect(mocks.open).toHaveBeenCalledWith(expect.anything(), runner);
    });

    it("whispers individual requests to assigned owners and GMs, not other owners", async () => {
        const actor = { id: "runner", name: "Runner", testUserPermission: () => true };
        const create = vi.fn();
        vi.stubGlobal("game", {
            user: { name: "GM" },
            users: { contents: [
                { id: "gm", isGM: true },
                { id: "assigned", isGM: false, character: actor },
                { id: "other", isGM: false, character: { id: "other" } },
            ] },
            actors: { get: () => actor },
            i18n: { localize: (key: string) => key },
        });
        vi.stubGlobal("ChatMessage", { create });

        await postRollRequest({ ...request, actorIds: ["runner"] });

        expect(create).toHaveBeenCalledWith(expect.objectContaining({ whisper: ["gm", "assigned"] }));
    });

    it("routes selected tokens to online assigned players and leaves offline characters and NPCs to GMs", async () => {
        const actor = (id: string) => ({ id, type: "character", isOwner: true, testUserPermission: () => true });
        const online = actor("online");
        const offline = actor("offline");
        const npc1 = actor("npc");
        const npc2 = actor("npc");
        const documents = [
            { id: "one", name: "Online", actorId: "online", actor: online },
            { id: "two", name: "Offline", actorId: "offline", actor: offline },
            { id: "three", name: "Guard 1", actorId: "npc", actor: npc1 },
            { id: "four", name: "Guard 2", actorId: "npc", actor: npc2 },
        ];
        const create = vi.fn();
        const warn = vi.fn();
        vi.stubGlobal("game", {
            user: { isGM: true, name: "GM" },
            users: { contents: [
                { id: "gm", isGM: true },
                { id: "player1", active: true, character: online },
                { id: "player2", active: false, character: offline },
                { id: "other", active: true, character: actor("other") },
            ] },
            scenes: { get: (id: string) => id === "scene" ? {
                tokens: { get: (tokenId: string) => documents.find((doc) => doc.id === tokenId) },
            } : undefined },
            i18n: { localize: (key: string) => key },
        });
        vi.stubGlobal("canvas", { scene: { id: "scene" }, tokens: {
            controlled: documents.map((document) => ({ document, actor: document.actor })),
        } });
        vi.stubGlobal("ui", { notifications: { warn } });
        vi.stubGlobal("ChatMessage", { create });

        await postControlledTokenRollRequests(request);

        expect(create).toHaveBeenCalledTimes(4);
        for (const [index, document] of documents.entries()) {
            const data = create.mock.calls[index]![0];
            expect(data.whisper).toEqual(index === 0 ? ["gm", "player1"] : ["gm"]);
            expect(data.flags.sr3e.rollRequest).toMatchObject({
                tokenRef: { sceneId: "scene", tokenId: document.id },
                actorIds: null,
            });
            expect(data.content).toContain(document.name);
        }
        expect(warn).not.toHaveBeenCalled();

        mocks.buildAttribute.mockReturnValue({ rollState: {} });
        fulfillRollRequest({ ...request, tokenRef: { sceneId: "scene", tokenId: "three" } });
        fulfillRollRequest({ ...request, tokenRef: { sceneId: "scene", tokenId: "four" } });
        expect(mocks.open.mock.calls.map((call) => call[1])).toEqual([npc1, npc2]);
    });

    it("only lets the assigned owner resolve a token request and warns if the token disappears", () => {
        const actor = { id: "runner", type: "character", isOwner: true };
        const token = { id: "token", actorId: "runner", actor };
        const warn = vi.fn();
        const user = { isGM: false, character: { id: "other" } };
        let exists = true;
        vi.stubGlobal("game", {
            user,
            scenes: { get: () => ({ tokens: { get: () => exists ? token : undefined } }) },
            i18n: { localize: (key: string) => key },
        });
        vi.stubGlobal("ui", { notifications: { warn } });
        mocks.buildAttribute.mockReturnValue({ rollState: {} });
        const tokenRequest = { ...request, tokenRef: { sceneId: "scene", tokenId: "token" } };

        fulfillRollRequest(tokenRequest);
        expect(mocks.open).not.toHaveBeenCalled();
        user.character.id = "runner";
        fulfillRollRequest(tokenRequest);
        expect(mocks.open).toHaveBeenCalledOnce();
        expect(mocks.open).toHaveBeenCalledWith(expect.anything(), actor);
        exists = false;
        fulfillRollRequest(tokenRequest);
        expect(warn).toHaveBeenCalledTimes(2);
    });

    it("warns for empty selections and skips tokens that have no character", async () => {
        const warn = vi.fn();
        const create = vi.fn();
        const canvasMock = { scene: { id: "scene" }, tokens: { controlled: [] as object[] } };
        vi.stubGlobal("game", {
            user: { isGM: true },
            i18n: { localize: (key: string) => key },
        });
        vi.stubGlobal("canvas", canvasMock);
        vi.stubGlobal("ui", { notifications: { warn } });
        vi.stubGlobal("ChatMessage", { create });

        await postControlledTokenRollRequests(request);
        canvasMock.tokens.controlled = [{ document: { id: "vehicle" }, actor: { type: "mechanical" } }];
        await postControlledTokenRollRequests(request);

        expect(warn).toHaveBeenNthCalledWith(1, "sr3e.GMSCREEN.rollRequestNoTokens");
        expect(warn).toHaveBeenNthCalledWith(2, "sr3e.GMSCREEN.rollRequestInvalidTokens");
        expect(create).not.toHaveBeenCalled();
    });
});
