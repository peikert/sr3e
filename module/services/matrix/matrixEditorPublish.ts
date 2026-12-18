import { matrixIcon, matrixTokenFolder } from "./matrixIcons";
import { hostKey, nodeKey } from "./matrixMap";
import { syncMatrixMap } from "./matrixMapScene";
import { isNetworkNodeKnown } from "./matrixNavigation";
import type { MatrixEditorLayout } from "./matrixEditorStorage";
import type { MatrixHost, MatrixRun } from "./matrixTypes";

type Scene = Parameters<typeof syncMatrixMap>[2];

/** Publishes only revealed hosts and visible resources, never the private editor layout. */
export async function publishMatrixEditorLayout(layout: MatrixEditorLayout, run: MatrixRun, hosts: MatrixHost[], scene: Scene): Promise<void> {
    if (!(game.user as { isGM?: boolean } | null)?.isGM) throw new Error("Only the GM may publish a Matrix scene.");
    if (scene.id !== layout.sceneId || run.id !== layout.runId || run.status !== "active") {
        throw new Error("The Matrix layout must be linked to this active run and scene.");
    }
    const publicMap = scene.getFlag("sr3e", "matrixMap") as { runId?: unknown } | undefined;
    if (publicMap && publicMap.runId !== run.id) throw new Error("This scene already belongs to another Matrix map.");
    const known = new Set(run.navigation?.knownHostIds ?? []);
    const positionedHostIds = new Set(layout.positions.filter((position) => !position.nodeId).map((position) => position.hostId));
    const placed = layout.positions.filter((position) => !position.nodeId && known.has(position.hostId));
    const updates: Record<string, unknown>[] = [];
    const creations: Record<string, unknown>[] = [];
    for (const token of scene.tokens.contents) {
        const flag = token.getFlag("sr3e", "matrixHostToken") as { runId?: string; hostId?: string } | undefined;
        if (flag?.runId === run.id && flag.hostId && (!known.has(flag.hostId) || !positionedHostIds.has(flag.hostId))) {
            updates.push({ _id: token.id, hidden: true });
        }
    }
    for (const position of placed) {
        const host = hosts.find((entry) => entry.id === position.hostId);
        if (!host) throw new Error(`Unknown Matrix host ${position.hostId}.`);
        const token = scene.tokens.contents.find((candidate) => {
            const flag = candidate.getFlag("sr3e", "matrixHostToken") as { runId?: string; hostId?: string } | undefined;
            return flag?.runId === run.id && flag.hostId === host.id;
        });
        const x = Math.round(position.x - scene.grid.size / 2);
        const y = Math.round(position.y - scene.grid.size / 2);
        if (token) updates.push({ _id: token.id, x, y, hidden: false });
        else {
            const image = matrixIcon("host", matrixTokenFolder(), host.image);
            creations.push({
                name: host.name, x, y, width: 1, height: 1, actorId: null, hidden: false,
                texture: { src: image },
                flags: { sr3e: { matrixHostToken: { runId: run.id, hostId: host.id }, matrixManagedImage: image } },
            });
        }
    }
    if (updates.length) await scene.updateEmbeddedDocuments("Token", updates);
    if (creations.length) await scene.createEmbeddedDocuments("Token", creations);
    const nodePositions = new Map<string, { x: number; y: number }>();
    for (const position of layout.positions) {
        if (position.nodeId) nodePositions.set(nodeKey(position.hostId, position.nodeId), position);
    }
    await syncMatrixMap(run, hosts, scene, layout.excludedNodeKeys, nodePositions, false);
    const nodeUpdates: Record<string, unknown>[] = [];
    for (const position of layout.positions) {
        if (!position.nodeId) continue;
        const host = hosts.find((entry) => entry.id === position.hostId);
        const node = host?.networkNodes.find((entry) => entry.id === position.nodeId);
        const nodeKnown = isNetworkNodeKnown(run, { hostId: position.hostId, nodeId: position.nodeId });
        const visibleStandaloneNode = (node?.kind === "access" || node?.kind === "device")
            && (!node.hiddenFromPlayers || nodeKnown);
        if (!node || (!known.has(position.hostId) && !visibleStandaloneNode)
            || (node.hiddenFromPlayers && !nodeKnown)) continue;
        const key = nodeKey(position.hostId, position.nodeId);
        const token = scene.tokens.contents.find((candidate) => {
            const flag = candidate.getFlag("sr3e", "matrixMapNode") as { runId?: string; key?: string } | undefined;
            return flag?.runId === run.id && flag.key === key;
        });
        if (token) nodeUpdates.push({
            _id: token.id,
            x: Math.round(position.x - scene.grid.size * 0.65 / 2),
            y: Math.round(position.y - scene.grid.size * 0.65 / 2),
        });
    }
    if (nodeUpdates.length) await scene.updateEmbeddedDocuments("Token", nodeUpdates);
}

export function editorPositionKey(position: { hostId: string; nodeId?: string }): string {
    return position.nodeId ? nodeKey(position.hostId, position.nodeId) : hostKey(position.hostId);
}
