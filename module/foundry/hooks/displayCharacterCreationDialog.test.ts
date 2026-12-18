import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../sheets/actors/CharacterCreationApp", () => ({
    CharacterCreationApp: class CharacterCreationApp {
        constructor(_actorName: string, _options: Record<string, unknown>) {}
        render(_force = false): void {}
    },
}));

vi.mock("../../services/character-creation/CharacterCreationService", () => ({
    CharacterCreationService: {
        Instance: () => ({
            ensureDefaultItemsExist: vi.fn(),
            initializeCharacter: vi.fn(),
        }),
    },
}));

describe("preCreateCharacterActor", () => {
    beforeEach(() => {
        vi.resetModules();
        vi.restoreAllMocks();
        (globalThis as typeof globalThis & { game: { users: { get: ReturnType<typeof vi.fn> } } }).game = {
            users: {
                get: vi.fn(() => ({ isSelf: true })),
            },
        } as any;
        (globalThis as any).foundry = {
            applications: { api: { DialogV2: { wait: vi.fn(async () => null) } } },
        };
        (globalThis as typeof globalThis & { Hooks: { on: ReturnType<typeof vi.fn> } }).Hooks = {
            on: vi.fn(),
        } as any;
        (globalThis as any).CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 } };
    });

    it("creates ordinary characters with linked prototype tokens", async () => {
        const { buildCharacterCreateData } = await import("./displayCharacterCreationDialog");

        const createData = buildCharacterCreateData(
            { type: "character", prototypeToken: { disposition: 1 } },
            {},
            "user-1",
        );

        expect(createData.prototypeToken).toEqual({ disposition: 1, actorLink: true });
    });

    it("allows character creation that originates from a compendium pack", async () => {
        const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
        const { preCreateCharacterActor } = await import("./displayCharacterCreationDialog");

        const shouldIntercept = preCreateCharacterActor(
            {} as any,
            { type: "character" },
            { pack: "my-pack" },
            "user-1",
        );

        expect(shouldIntercept).toBe(true);
        expect(setTimeoutSpy).not.toHaveBeenCalled();
    });

    it("allows character creation when data.sourceId is set", async () => {
        const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
        const { preCreateCharacterActor } = await import("./displayCharacterCreationDialog");

        const shouldIntercept = preCreateCharacterActor(
            {} as any,
            { type: "character", sourceId: "Compendium.myPack.abc123" },
            {},
            "user-1",
        );

        expect(shouldIntercept).toBe(true);
        expect(setTimeoutSpy).not.toHaveBeenCalled();
    });

    it("allows character creation when data.flags.core.sourceId is set", async () => {
        const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
        const { preCreateCharacterActor } = await import("./displayCharacterCreationDialog");

        const shouldIntercept = preCreateCharacterActor(
            {} as any,
            { type: "character", flags: { core: { sourceId: "Compendium.myPack.abc123" } } },
            {},
            "user-1",
        );

        expect(shouldIntercept).toBe(true);
        expect(setTimeoutSpy).not.toHaveBeenCalled();
    });

    it("allows character creation when actor context belongs to a compendium pack", async () => {
        const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
        const { preCreateCharacterActor } = await import("./displayCharacterCreationDialog");

        const shouldIntercept = preCreateCharacterActor(
            { pack: "sr3e.test-pack" } as any,
            { type: "character" },
            {},
            "user-1",
        );

        expect(shouldIntercept).toBe(true);
        expect(setTimeoutSpy).not.toHaveBeenCalled();
    });

    it("intercepts normal world character creation", async () => {
        const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
        const { preCreateCharacterActor } = await import("./displayCharacterCreationDialog");

        const shouldIntercept = preCreateCharacterActor(
            {} as any,
            { type: "character", name: "New Character" },
            {},
            "user-1",
        );

        expect(shouldIntercept).toBe(false);
        expect(setTimeoutSpy).toHaveBeenCalledOnce();
    });
});
