import type { MatrixPublicHost } from "./matrixNavigation";
import { matrixIcon, matrixTokenFolder } from "./matrixIcons";

type SceneToken = {
    id: string;
    x: number;
    y: number;
    hidden?: boolean;
    getFlag(scope: string, key: string): unknown;
};
type SceneLike = {
    tokens: { contents: SceneToken[] };
    createEmbeddedDocuments(type: "Token", data: Record<string, unknown>[]): Promise<unknown>;
    updateEmbeddedDocuments(type: "Token", data: Record<string, unknown>[]): Promise<unknown>;
    dimensions: { sceneX: number; sceneY: number; sceneWidth: number; sceneHeight: number };
};

function currentScene(): SceneLike {
    if (!(game.user as { isGM?: boolean } | null)?.isGM) throw new Error("Only the GM may place Matrix tokens.");
    if (!canvas.scene) throw new Error("Open a Matrix scene before placing tokens.");
    return canvas.scene as unknown as SceneLike;
}

function marker(token: SceneToken, flag: string): Record<string, unknown> | null {
    const data = token.getFlag("sr3e", flag);
    return data && typeof data === "object" ? data as Record<string, unknown> : null;
}

export async function placeMatrixHost(runId: string, host: MatrixPublicHost & { image?: string }): Promise<void> {
    const scene = currentScene();
    if (scene.tokens.contents.some((token) => {
        const flag = marker(token, "matrixHostToken");
        return flag?.runId === runId && flag.hostId === host.id;
    })) throw new Error("This host already has a token on the current scene.");
    const { sceneX, sceneY, sceneWidth, sceneHeight } = scene.dimensions;
    const image = matrixIcon("host", matrixTokenFolder(), host.image);
    await scene.createEmbeddedDocuments("Token", [{
        name: host.name,
        x: sceneX + Math.floor(sceneWidth / 2),
        y: sceneY + Math.floor(sceneHeight / 2),
        width: 1, height: 1, actorId: null, hidden: false,
        texture: { src: image },
        flags: { sr3e: { matrixHostToken: { runId, hostId: host.id }, matrixManagedImage: image } },
    }]);
}

export async function placeMatrixPersona(runId: string, actor: Actor, hostId: string): Promise<void> {
    const scene = currentScene();
    if (scene.tokens.contents.some((token) => {
        const flag = marker(token, "matrixPersonaToken");
        return flag?.runId === runId && flag.actorId === actor.id;
    })) throw new Error("This character already has a persona token on the current scene.");
    const hostToken = scene.tokens.contents.find((token) => {
        const flag = marker(token, "matrixHostToken");
        return flag?.runId === runId && flag.hostId === hostId;
    });
    if (!hostToken) throw new Error("Place the character's current host on the scene first.");
    await scene.createEmbeddedDocuments("Token", [{
        name: actor.name, actorId: actor.id, actorLink: true,
        x: hostToken.x, y: hostToken.y, width: 0.5, height: 0.5, hidden: false,
        texture: { src: actor.img },
        flags: { sr3e: { matrixPersonaToken: { runId, actorId: actor.id } } },
    }]);
}

export async function placeFreeMatrixPersona(actor: Actor, deck: Item): Promise<void> {
    if (!canvas.scene) throw new Error(game.i18n.localize("sr3e.cyberdeck.personaSceneRequired"));
    if (!actor.id || actor.isToken || deck.parent !== actor || deck.type !== "cyberdeck" || !deck.id) {
        throw new Error(game.i18n.localize("sr3e.cyberdeck.personaActorRequired"));
    }
    const scene = canvas.scene as unknown as SceneLike;
    const { sceneX, sceneY, sceneWidth, sceneHeight } = scene.dimensions;
    const system = deck.system as { personaImage?: string; personaName?: string };
    const image = system.personaImage?.trim() || actor.img;
    const name = system.personaName?.trim() || actor.name;
    await scene.createEmbeddedDocuments("Token", [{
        name, actorId: actor.id, actorLink: true,
        x: sceneX + Math.floor(sceneWidth / 2), y: sceneY + Math.floor(sceneHeight / 2),
        width: 1, height: 1, hidden: false,
        texture: { src: image },
        flags: { sr3e: { matrixFreePersonaToken: { actorId: actor.id, deckId: deck.id } } },
    }]);
}

export async function moveMatrixPersona(runId: string, actorId: string, hostId: string): Promise<void> {
    if (!(game.user as { isGM?: boolean } | null)?.isGM) throw new Error("Only the GM may move Matrix personas.");
    const scenes = game.scenes?.contents as unknown as SceneLike[] | undefined;
    const moves: Array<{ scene: SceneLike; persona: SceneToken; host: SceneToken }> = [];
    for (const scene of scenes ?? []) {
        const persona = scene.tokens.contents.find((token) => {
            const flag = marker(token, "matrixPersonaToken");
            return flag?.runId === runId && flag.actorId === actorId;
        });
        if (!persona) continue;
        const host = scene.tokens.contents.find((token) => {
            const flag = marker(token, "matrixHostToken");
            return flag?.runId === runId && flag.hostId === hostId;
        });
        if (!host) throw new Error("Place the destination host on every scene containing this persona.");
        moves.push({ scene, persona, host });
    }
    for (const { scene, persona, host } of moves) {
        const wasHiddenByReset = persona.getFlag("sr3e", "matrixResetHidden") === true;
        await scene.updateEmbeddedDocuments("Token", [{
            _id: persona.id, x: host.x, y: host.y,
            ...(wasHiddenByReset ? { hidden: false, "flags.sr3e.-=matrixResetHidden": null } : {}),
        }]);
    }
}

export async function hideResetMatrixTokens(runId: string, visibleNodeKeys: ReadonlySet<string>): Promise<void> {
    if (!(game.user as { isGM?: boolean } | null)?.isGM) throw new Error("Only the GM may reset Matrix tokens.");
    const scenes = game.scenes?.contents as unknown as SceneLike[] | undefined;
    for (const scene of scenes ?? []) {
        const updates: Record<string, unknown>[] = [];
        for (const token of scene.tokens.contents) {
            const host = marker(token, "matrixHostToken");
            const persona = marker(token, "matrixPersonaToken");
            const node = marker(token, "matrixMapNode");
            if (host?.runId === runId && !token.hidden) {
                updates.push({ _id: token.id, hidden: true, "flags.sr3e.matrixResetHidden": true });
            }
            else if (persona?.runId === runId && !token.hidden) {
                updates.push({ _id: token.id, hidden: true, "flags.sr3e.matrixResetHidden": true });
            }
            else if (node?.runId === runId && !token.hidden
                && (typeof node.key !== "string" || !visibleNodeKeys.has(node.key))) {
                updates.push({ _id: token.id, hidden: true });
            }
        }
        if (updates.length) await scene.updateEmbeddedDocuments("Token", updates);
    }
}
