import { afterEach, describe, expect, it, vi } from "vitest";
import { hideResetMatrixTokens, moveMatrixPersona, placeFreeMatrixPersona, placeMatrixHost, placeMatrixPersona } from "./matrixScene";

afterEach(() => vi.unstubAllGlobals());

function token(id: string, flags: Record<string, unknown>, x = 20, y = 30) {
    return { id, x, y, getFlag: (_scope: string, key: string) => flags[key] };
}

function fixture() {
    const scene = {
        tokens: { contents: [] as ReturnType<typeof token>[] },
        dimensions: { sceneX: 0, sceneY: 0, sceneWidth: 1000, sceneHeight: 800 },
        createEmbeddedDocuments: vi.fn().mockResolvedValue([]),
        updateEmbeddedDocuments: vi.fn().mockResolvedValue([]),
    };
    vi.stubGlobal("game", { user: { isGM: true }, i18n: { localize: (key: string) => key }, settings: { get: () => "" }, scenes: { contents: [scene] } });
    vi.stubGlobal("canvas", { scene });
    return scene;
}

describe("Matrix scene tokens", () => {
    it("places only a sanitized host marker and rejects duplicates", async () => {
        const scene = fixture();
        await placeMatrixHost("run", { id: "a", name: "Host" });
        expect(scene.createEmbeddedDocuments).toHaveBeenCalledWith("Token", [expect.objectContaining({
            name: "Host", flags: { sr3e: { matrixHostToken: { runId: "run", hostId: "a" }, matrixManagedImage: "systems/sr3e/textures/matrix/host.svg" } },
        })]);
        scene.tokens.contents.push(token("host", { matrixHostToken: { runId: "run", hostId: "a" } }));
        await expect(placeMatrixHost("run", { id: "a", name: "Host" })).rejects.toThrow();
    });

    it("places and moves the persona to the matching host", async () => {
        const scene = fixture();
        scene.tokens.contents.push(token("host", { matrixHostToken: { runId: "run", hostId: "b" } }));
        await placeMatrixPersona("run", { id: "actor", name: "Decker", img: "actor.webp" } as never, "b");
        expect(scene.createEmbeddedDocuments).toHaveBeenCalledWith("Token", [expect.objectContaining({ actorId: "actor", x: 20, y: 30 })]);
        scene.tokens.contents.push(token("persona", { matrixPersonaToken: { runId: "run", actorId: "actor" } }));
        await moveMatrixPersona("run", "actor", "b");
        expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [{ _id: "persona", x: 20, y: 30 }]);
        await expect(moveMatrixPersona("run", "actor", "missing")).rejects.toThrow();
    });

    it("places a deck's independent persona without a host and leaves it alone on host changes", async () => {
        const scene = fixture();
        const actor = { id: "actor", name: "Decker", img: "actor.webp", isToken: false };
        const deck = { id: "deck", type: "cyberdeck", parent: actor, system: { personaImage: "persona.webp", personaName: "Ghost" } };
        await placeFreeMatrixPersona(actor as never, deck as never);
        expect(scene.createEmbeddedDocuments).toHaveBeenCalledWith("Token", [expect.objectContaining({
            name: "Ghost", actorId: "actor", actorLink: true, x: 500, y: 400,
            texture: { src: "persona.webp" },
            flags: { sr3e: { matrixFreePersonaToken: { actorId: "actor", deckId: "deck" } } },
        })]);
        scene.tokens.contents.push(token("free", { matrixFreePersonaToken: { actorId: "actor", deckId: "deck" } }));
        await moveMatrixPersona("run", "actor", "missing");
        await hideResetMatrixTokens("run", new Set());
        expect(scene.updateEmbeddedDocuments).not.toHaveBeenCalled();
    });

    it("uses the character image when the deck has no persona image and rejects synthetic actors", async () => {
        const scene = fixture();
        const actor = { id: "actor", name: "Decker", img: "actor.webp", isToken: false };
        const deck = { id: "deck", type: "cyberdeck", parent: actor, system: { personaImage: "" } };
        await placeFreeMatrixPersona(actor as never, deck as never);
        expect(scene.createEmbeddedDocuments).toHaveBeenCalledWith("Token", [expect.objectContaining({
            name: "Decker",
            texture: { src: "actor.webp" },
        })]);
        actor.isToken = true;
        await expect(placeFreeMatrixPersona(actor as never, deck as never)).rejects.toThrow("personaActorRequired");
        expect(scene.createEmbeddedDocuments).toHaveBeenCalledTimes(1);
    });

    it("reports when no scene is open", async () => {
        fixture();
        vi.stubGlobal("canvas", { scene: null });
        await expect(placeFreeMatrixPersona({} as never, {} as never)).rejects.toThrow("personaSceneRequired");
    });

    it("hides reset-run tokens except default-visible resources, restoring personas on login", async () => {
        const scene = fixture();
        scene.tokens.contents.push(
            token("host", { matrixHostToken: { runId: "run", hostId: "b" } }),
            token("persona", { matrixPersonaToken: { runId: "run", actorId: "actor" }, matrixResetHidden: true }),
            token("other", { matrixHostToken: { runId: "other", hostId: "b" } }),
            token("secret", { matrixMapNode: { runId: "run", key: "secret" } }),
            token("public", { matrixMapNode: { runId: "run", key: "public" } }),
            token("other-node", { matrixMapNode: { runId: "other", key: "secret" } }),
        );
        await hideResetMatrixTokens("run", new Set(["public"]));
        expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [
            { _id: "host", hidden: true, "flags.sr3e.matrixResetHidden": true },
            { _id: "persona", hidden: true, "flags.sr3e.matrixResetHidden": true },
            { _id: "secret", hidden: true },
        ]);
        await moveMatrixPersona("run", "actor", "b");
        expect(scene.updateEmbeddedDocuments).toHaveBeenLastCalledWith("Token", [{
            _id: "persona", x: 20, y: 30, hidden: false, "flags.sr3e.-=matrixResetHidden": null,
        }]);
    });
});
