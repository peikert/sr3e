import { buildMatrixMap, hostKey, type MapEdge } from "./matrixMap";
import type { MatrixHost, MatrixRun } from "./matrixTypes";
import { matrixIcon, matrixTokenFolder } from "./matrixIcons";
import { findMatrixEditorLayout } from "./matrixEditorStorage";
import { publishMatrixEditorLayout } from "./matrixEditorPublish";
import { drawMatrixConnection } from "./matrixConnectionRendering";
import { isMatrixRunData, listMatrixRuns } from "./matrixStorage";
import { serializeByKey } from "../writeQueue";

type TokenData = {
    id: string; x: number; y: number; width: number; height: number; w: number; h: number; hidden: boolean;
    actorId?: string | null;
    texture?: { src?: string };
    getFlag(scope: string, key: string): unknown;
};
type SceneData = {
    id: string;
    grid: { size: number };
    tokens: { contents: TokenData[] };
    getFlag(scope: string, key: string): unknown;
    setFlag(scope: string, key: string, value: unknown): Promise<unknown>;
    createEmbeddedDocuments(type: "Token", data: Record<string, unknown>[]): Promise<unknown>;
    updateEmbeddedDocuments(type: "Token", data: Record<string, unknown>[]): Promise<unknown>;
};
type PublicMap = { runId: string; edges: MapEdge[]; excludedNodeKeys?: string[] };
type PersonaLinks = { runId: string; links: Array<{ tokenId: string; hostId: string }> };

function readPersonaLinks(scene: SceneData): PersonaLinks | null {
    const raw = scene.getFlag("sr3e", "matrixPersonaLinks");
    if (raw === undefined || raw === null) return null;
    const data = raw as PersonaLinks;
    if (typeof data !== "object" || typeof data.runId !== "string" || !Array.isArray(data.links)
        || !data.links.every((link) => link && typeof link.tokenId === "string" && typeof link.hostId === "string")) {
        throw new Error("Invalid Matrix persona connections.");
    }
    return data;
}

function personaLinks(run: MatrixRun, scene: SceneData): PersonaLinks {
    const visibleHosts = new Set(scene.tokens.contents.flatMap((token) => {
        const host = token.getFlag("sr3e", "matrixHostToken") as { runId?: unknown; hostId?: unknown } | undefined;
        return !token.hidden && host?.runId === run.id && typeof host.hostId === "string"
            && run.navigation?.knownHostIds.includes(host.hostId) ? [host.hostId] : [];
    }));
    const links: PersonaLinks["links"] = [];
    if (run.status === "active") {
        for (const token of scene.tokens.contents) {
            const persona = token.getFlag("sr3e", "matrixFreePersonaToken") as { actorId?: unknown } | undefined;
            if (token.hidden || typeof persona?.actorId !== "string" || token.actorId !== persona.actorId) continue;
            const hostId = run.navigation?.locations[persona.actorId];
            if (hostId && visibleHosts.has(hostId)) links.push({ tokenId: token.id, hostId });
        }
    }
    return { runId: run.id, links };
}

async function syncPersonaLinks(scene: SceneData, getRun: () => MatrixRun | undefined): Promise<void> {
    await serializeByKey(`matrix-persona-links:${scene.id}`, async () => {
        const run = getRun();
        const previous = readPersonaLinks(scene);
        if (!run) {
            if (previous?.links.length) {
                await scene.setFlag("sr3e", "matrixPersonaLinks", { runId: previous.runId, links: [] });
            }
            return;
        }
        const next = personaLinks(run, scene);
        if (!previous && !next.links.length) return;
        if (JSON.stringify(previous) !== JSON.stringify(next)) {
            await scene.setFlag("sr3e", "matrixPersonaLinks", next);
        }
    });
}

function displayNodeName(node: { name: string; fileLink?: boolean }): string {
    return node.fileLink ? `${node.name} ↗` : node.name;
}

function publicMap(scene: SceneData): PublicMap | null {
    const raw = scene.getFlag("sr3e", "matrixMap");
    if (!raw || typeof raw !== "object") return null;
    const map = raw as PublicMap;
    if (typeof map.runId !== "string" || !Array.isArray(map.edges)
        || !map.edges.every((edge) => edge && typeof edge.from === "string" && typeof edge.to === "string")) {
        throw new Error("Invalid Matrix scene map.");
    }
    if (map.excludedNodeKeys !== undefined && (!Array.isArray(map.excludedNodeKeys)
        || !map.excludedNodeKeys.every((key) => typeof key === "string"))) {
        throw new Error("Invalid Matrix scene map exclusions.");
    }
    return map;
}

function tokenKey(token: TokenData, runId: string): string | null {
    const host = token.getFlag("sr3e", "matrixHostToken") as { runId?: string; hostId?: string } | undefined;
    if (host?.runId === runId && typeof host.hostId === "string") return hostKey(host.hostId);
    const node = token.getFlag("sr3e", "matrixMapNode") as { runId?: string; key?: string } | undefined;
    return node?.runId === runId && typeof node.key === "string" ? node.key : null;
}

export async function rebindMatrixMap(
    scene: SceneData & {
        deleteEmbeddedDocuments(type: "Token", ids: string[]): Promise<unknown>;
        unsetFlag(scope: string, key: string): Promise<unknown>;
    },
    runId: string,
    previousLayoutRunId: string,
): Promise<void> {
    if (!(game.user as { isGM?: boolean } | null)?.isGM) throw new Error("Only the GM may reassign a Matrix scene.");
    if (!runId) throw new Error("A Matrix run ID is required.");
    const previous = publicMap(scene);
    const oldRunIds = new Set([previousLayoutRunId, previous?.runId].filter((id): id is string => !!id && id !== runId));
    const tokenIds = scene.tokens.contents.filter((token) =>
        ["matrixHostToken", "matrixMapNode", "matrixPersonaToken"].some((key) => {
            const flag = token.getFlag("sr3e", key) as { runId?: unknown } | undefined;
            return typeof flag?.runId === "string" && oldRunIds.has(flag.runId);
        }),
    ).map((token) => token.id);
    if (tokenIds.length) await scene.deleteEmbeddedDocuments("Token", tokenIds);
    if (previous && previous.runId !== runId) {
        await scene.unsetFlag("sr3e", "matrixMap");
        if (readPersonaLinks(scene)) await scene.unsetFlag("sr3e", "matrixPersonaLinks");
    }
}

export async function syncMatrixMap(
    run: MatrixRun,
    hosts: MatrixHost[],
    scene: SceneData,
    excludedNodeKeys?: string[],
    nodePositions?: ReadonlyMap<string, { x: number; y: number }>,
    restoreResetHosts = true,
): Promise<void> {
    if (!(game.user as { isGM?: boolean } | null)?.isGM) throw new Error("Only the GM may synchronize the Matrix map.");
    const previous = publicMap(scene);
    if (previous && previous.runId !== run.id) throw new Error("This scene already belongs to another Matrix map.");
    const exclusions = new Set(excludedNodeKeys ?? previous?.excludedNodeKeys ?? []);
    const map = buildMatrixMap(run, hosts);
    map.nodes = map.nodes.filter((node) => !exclusions.has(node.key));
    map.edges = map.edges.filter((edge) => !exclusions.has(edge.from) && !exclusions.has(edge.to));
    const tokens = scene.tokens.contents;
    const nodes = new Map(map.nodes.map((node) => [node.key, node]));
    const hostImages = new Map(hosts.filter((host) => run.navigation?.knownHostIds.includes(host.id)).map((host) => [host.id, host.image]));
    const existing = new Map(tokens.map((token) => [tokenKey(token, run.id), token]));
    const restoresHost = (token: TokenData): boolean => {
        const flag = token.getFlag("sr3e", "matrixHostToken") as { runId?: string; hostId?: string } | undefined;
        return flag?.runId === run.id && typeof flag.hostId === "string"
            && Boolean(run.navigation?.knownHostIds.includes(flag.hostId))
            && token.getFlag("sr3e", "matrixResetHidden") === true
            && (restoreResetHosts || !token.hidden);
    };
    const updates: Record<string, unknown>[] = [];
    for (const token of tokens) {
        const managed = token.getFlag("sr3e", "matrixManagedImage");
        const isManaged = typeof managed === "string" && token.texture?.src === managed;
        const hostFlag = token.getFlag("sr3e", "matrixHostToken") as { runId?: string; hostId?: string } | undefined;
        if (hostFlag?.runId === run.id && hostFlag.hostId) {
            const image = hostImages.get(hostFlag.hostId);
            const isLegacyDefault = managed === undefined && token.texture?.src === matrixIcon("host", "");
            const restoreAfterReset = restoresHost(token);
            if (image || isManaged || isLegacyDefault || restoreAfterReset) {
                const src = image || isManaged || isLegacyDefault
                    ? matrixIcon("host", matrixTokenFolder(), image) : undefined;
                updates.push({
                    _id: token.id,
                    ...(src ? { "texture.src": src, "flags.sr3e.matrixManagedImage": src } : {}),
                    ...(restoreAfterReset ? { hidden: false, "flags.sr3e.-=matrixResetHidden": null } : {}),
                });
            }
        }
        const flag = token.getFlag("sr3e", "matrixMapNode") as { runId?: string; key?: string } | undefined;
        if (flag?.runId !== run.id || !flag.key) continue;
        const node = nodes.get(flag.key);
        const host = node ? existing.get(hostKey(node.hostId)) : undefined;
        const src = node ? matrixIcon(node.kind, matrixTokenFolder(), node.image) : "";
        const isLegacyDefault = node && managed === undefined && token.texture?.src === matrixIcon(node.kind, "");
        updates.push({
            _id: token.id, hidden: !node || (!node.standalone && (!host || (host.hidden && !restoresHost(host)))),
            ...(node ? { name: displayNodeName(node) } : {}),
            ...(node && (node.image || isManaged || isLegacyDefault) ? {
                "texture.src": src,
                "flags.sr3e.matrixManagedImage": src,
            } : {}),
        });
    }
    if (updates.length) await scene.updateEmbeddedDocuments("Token", updates);
    const creations: Record<string, unknown>[] = [];
    for (const node of map.nodes) {
        if (existing.has(node.key)) continue;
        const host = existing.get(hostKey(node.hostId));
        const position = nodePositions?.get(node.key);
        if (node.standalone ? !position : !host || (host.hidden && !restoresHost(host))) continue;
        const hostNodes = map.nodes.filter((item) => item.hostId === node.hostId);
        const index = hostNodes.findIndex((item) => item.key === node.key);
        const angle = index * Math.PI * 2 / Math.max(6, hostNodes.length);
        const src = matrixIcon(node.kind, matrixTokenFolder(), node.image);
        let x: number;
        let y: number;
        if (position) {
            x = Math.round(position.x - scene.grid.size * 0.65 / 2);
            y = Math.round(position.y - scene.grid.size * 0.65 / 2);
        } else if (host) {
            x = Math.round(host.x + scene.grid.size * 2 * Math.cos(angle));
            y = Math.round(host.y + scene.grid.size * 2 * Math.sin(angle));
        } else continue;
        creations.push({
            name: displayNodeName(node), actorId: null, hidden: false, width: 0.65, height: 0.65,
            x, y,
            texture: { src },
            flags: { sr3e: { matrixMapNode: { runId: run.id, key: node.key }, matrixManagedImage: src } },
        });
    }
    if (creations.length) await scene.createEmbeddedDocuments("Token", creations);
    await scene.setFlag("sr3e", "matrixMap", {
        runId: run.id, edges: map.edges,
        ...(exclusions.size ? { excludedNodeKeys: [...exclusions] } : {}),
    });
    await syncPersonaLinks(scene, () => run);
}

export async function syncCurrentMatrixMap(run: MatrixRun, hosts: MatrixHost[], force = false): Promise<void> {
    if (!canvas.scene) {
        if (force) throw new Error("Open a Matrix scene first.");
        return;
    }
    const scene = canvas.scene as unknown as SceneData;
    if (!force && publicMap(scene)?.runId !== run.id) return;
    await syncSceneWithEditorLayout(run, hosts, scene);
}

async function syncSceneWithEditorLayout(run: MatrixRun, hosts: MatrixHost[], scene: SceneData): Promise<void> {
    const layout = findMatrixEditorLayout(scene.id)?.data;
    if (layout?.runId === run.id && run.status !== "active") await syncPersonaLinks(scene, () => run);
    else if (layout?.runId === run.id) await publishMatrixEditorLayout(layout, run, hosts, scene);
    else await syncMatrixMap(run, hosts, scene);
}

export async function syncConfiguredMatrixMaps(run: MatrixRun, hosts: MatrixHost[]): Promise<void> {
    const scenes = game.scenes?.contents as unknown as SceneData[] | undefined;
    for (const scene of scenes ?? []) {
        if (publicMap(scene)?.runId === run.id) await syncSceneWithEditorLayout(run, hosts, scene);
    }
}

let overlay: PIXI.Container | null = null;
function drawMatrixMap(): void {
    if (!canvas.ready || !canvas.scene || !canvas.tokens) return;
    if (!overlay || overlay.destroyed || overlay.parent !== canvas.tokens) {
        overlay?.destroy({ children: true });
        overlay = new PIXI.Container();
        overlay.eventMode = "none";
        canvas.tokens.addChildAt(overlay, 0);
    }
    overlay.removeChildren().forEach((child) => child.destroy());
    const scene = canvas.scene as unknown as SceneData;
    const map = publicMap(scene);
    if (!map) return;
    const points = new Map<string, { x: number; y: number; size: number }>();
    const personaPoints = new Map<string, { x: number; y: number; size: number }>();
    for (const token of canvas.tokens.placeables) {
        const doc = token.document as unknown as TokenData;
        if (doc.hidden || !token.visible) continue;
        const key = tokenKey(doc, map.runId);
        if (key) points.set(key, {
            x: token.x + token.w / 2, y: token.y + token.h / 2, size: Math.min(token.w, token.h),
        });
        if (doc.getFlag("sr3e", "matrixFreePersonaToken")) personaPoints.set(doc.id, {
            x: token.x + token.w / 2, y: token.y + token.h / 2, size: Math.min(token.w, token.h),
        });
    }
    const graphics = new PIXI.Graphics();
    graphics.eventMode = "none";
    overlay.addChild(graphics);
    for (const edge of map.edges) {
        const from = points.get(edge.from);
        const to = points.get(edge.to);
        if (!from || !to) continue;
        const reverse = map.edges.some((other) => other.from === edge.to && other.to === edge.from);
        const directed = !reverse;
        drawMatrixConnection(overlay, graphics, from, to, {
            revealed: true, directed, offset: reverse ? 8 : 0, tokenSize: Math.min(from.size, to.size),
        });
    }
    const personas = readPersonaLinks(scene);
    if (personas?.runId === map.runId) {
        for (const link of personas.links) {
            const from = personaPoints.get(link.tokenId);
            const to = points.get(hostKey(link.hostId));
            if (!from || !to) continue;
            drawMatrixConnection(overlay, graphics, from, to, {
                revealed: true, directed: false, tokenSize: Math.min(from.size, to.size), color: 0x176f87,
            });
        }
    }
}

export function registerMatrixMapHooks(): void {
    const refresh = () => {
        try { drawMatrixMap(); }
        catch (error) {
            console.error("SR3E | Matrix map rendering failed", error);
            ui.notifications.error(game.i18n.localize("sr3e.matrixHostManager.mapRenderFailed"));
        }
    };
    const updatePersonas = (scene: SceneData | null | undefined) => {
        const user = game.user as { id: string; isGM: boolean } | null;
        if (!scene || !user?.isGM || game.users?.activeGM?.id !== user.id) return;
        void (async () => {
            await syncPersonaLinks(scene, () => {
                const map = publicMap(scene);
                return map ? listMatrixRuns().find((record) => record.data.id === map.runId)?.data : undefined;
            });
        })().catch((error) => {
            console.error("SR3E | Matrix persona connection synchronization failed", error);
            ui.notifications.error(game.i18n.localize("sr3e.matrixHostManager.mapRenderFailed"));
        });
    };
    Hooks.on("canvasReady", () => { refresh(); updatePersonas(canvas.scene as unknown as SceneData | null); });
    Hooks.on("refreshToken", refresh);
    const tokenChanged = (document: { parent?: SceneData | null }) => { refresh(); updatePersonas(document.parent); };
    Hooks.on("createToken", tokenChanged);
    Hooks.on("deleteToken", tokenChanged);
    Hooks.on("updateToken", (document: { parent?: SceneData | null }, changes: Record<string, unknown>) => {
        if ("hidden" in changes || "actorId" in changes || "flags" in changes
            || Object.keys(changes).some((key) => key.startsWith("flags."))) updatePersonas(document.parent);
    });
    Hooks.on("deleteJournalEntry", (document: { getFlag(scope: string, key: string): unknown }) => {
        const user = game.user as { id: string; isGM: boolean } | null;
        if (!user?.isGM || game.users?.activeGM?.id !== user.id) return;
        const run = document.getFlag("sr3e", "matrixRun");
        if (!isMatrixRunData(run)) return;
        const scenes = game.scenes?.contents as unknown as SceneData[] | undefined;
        for (const scene of scenes ?? []) {
            const map = scene.getFlag("sr3e", "matrixMap") as { runId?: unknown } | undefined;
            if (map?.runId === run.id) updatePersonas(scene);
        }
    });
    Hooks.on("updateScene", refresh);
    Hooks.on("canvasTearDown", () => { overlay?.destroy({ children: true }); overlay = null; });
}
