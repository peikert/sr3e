import type { MatrixHost, MatrixRun } from "./matrixTypes";

export type MapEdge = { from: string; to: string };
export type MapNode = { key: string; hostId: string; id: string; name: string; kind: string; image?: string; fileLink?: boolean; standalone?: boolean };
export type MatrixMap = { nodes: MapNode[]; edges: MapEdge[] };
export const hostKey = (id: string): string => `host:${id}`;
export const nodeKey = (hostId: string, id: string): string => `node:${JSON.stringify([hostId, id])}`;

export function buildMatrixMap(run: MatrixRun, hosts: MatrixHost[]): MatrixMap {
    const navigation = run.navigation;
    if (run.status !== "active") return { nodes: [], edges: [] };
    const known = new Set(navigation?.knownHostIds ?? []);
    const knownNetworkNodes = new Set((navigation?.knownNetworkNodes ?? []).map(({ hostId, nodeId }) =>
        JSON.stringify([hostId, nodeId])));
    const available = hosts.filter((host) => known.has(host.id));
    const hiddenHostEntryNodes = hosts
        .filter((host) => run.hostIds.includes(host.id) && !known.has(host.id))
        .flatMap((host) => host.networkNodes
            .filter((node) => (node.kind === "access" || node.kind === "device")
                && (!node.hiddenFromPlayers || knownNetworkNodes.has(JSON.stringify([host.id, node.id]))))
            .map((node) => ({
                key: nodeKey(host.id, node.id),
                hostId: host.id,
                id: node.id,
                name: node.name,
                kind: node.kind,
                ...(node.image ? { image: node.image } : {}),
                standalone: true,
            })));
    const ids = new Set(available.map((host) => host.id));
    const nodes: MapNode[] = [];
    const readFiles = new Set((navigation?.readFiles ?? []).map(({ hostId, nodeId }) =>
        JSON.stringify([hostId, nodeId])));
    const edges: MapEdge[] = (navigation?.knownLinks ?? [])
        .filter((link) => ids.has(link.from) && ids.has(link.to)
            && available.some((host) => host.id === link.from && host.linkedHostIds.includes(link.to)))
        .map((link) => ({ from: hostKey(link.from), to: hostKey(link.to) }));
    const addBidirectionalEdge = (from: string, to: string) => {
        edges.push({ from, to }, { from: to, to: from });
    };
    for (const host of available) {
        const visible = host.networkNodes.filter((node) =>
            !node.hiddenFromPlayers || knownNetworkNodes.has(JSON.stringify([host.id, node.id])));
        const visibleIds = new Set(visible.map((node) => node.id));
        for (const node of visible) {
            const key = nodeKey(host.id, node.id);
            const fileLink = Boolean(node.fileLinkTarget)
                && readFiles.has(JSON.stringify([host.id, node.id]));
            nodes.push({
                key, hostId: host.id, id: node.id, name: node.name, kind: node.kind,
                ...(node.image ? { image: node.image } : {}),
                ...(fileLink ? { fileLink: true } : {}),
            });
            addBidirectionalEdge(hostKey(host.id), key);
        }
        for (const connection of host.networkConnections) {
            if (visibleIds.has(connection.fromNodeId) && visibleIds.has(connection.toNodeId)) {
                addBidirectionalEdge(
                    nodeKey(host.id, connection.fromNodeId),
                    nodeKey(host.id, connection.toNodeId),
                );
            }
        }
    }
    for (const host of available) {
        for (const source of host.networkNodes) {
            const target = source.fileLinkTarget;
            if (!target || !readFiles.has(JSON.stringify([host.id, source.id]))) continue;
            const targetHostId = target.hostId || host.id;
            const from = nodeKey(host.id, source.id);
            const to = nodeKey(targetHostId, target.nodeId);
            const targetKnown = knownNetworkNodes.has(JSON.stringify([targetHostId, target.nodeId]));
            const targetRead = readFiles.has(JSON.stringify([targetHostId, target.nodeId]));
            if (targetKnown && targetRead && nodes.some((node) => node.key === from) && nodes.some((node) => node.key === to)) {
                edges.push({ from, to });
            }
        }
    }
    nodes.push(...hiddenHostEntryNodes);
    const uniqueEdges = [...new Map(edges.map((edge) => [JSON.stringify([edge.from, edge.to]), edge])).values()];
    return { nodes, edges: uniqueEdges };
}
