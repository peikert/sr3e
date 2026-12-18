import type { MatrixJournalDocument } from "./matrixStorage";

export type MatrixEditorPosition = { hostId: string; nodeId?: string; x: number; y: number };
export type MatrixEditorLayout = { sceneId: string; runId: string; positions: MatrixEditorPosition[]; excludedNodeKeys?: string[] };
export type MatrixEditorRecord = { document: MatrixJournalDocument; data: MatrixEditorLayout };

const FLAG = "matrixEditorLayout";

type EditorGame = {
    user: { id: string; isGM: boolean } | null;
    users: { get(id: string): { isGM: boolean } | undefined };
    journal: { contents: MatrixJournalDocument[] };
};

function assertGM(): EditorGame {
    const currentGame = game as unknown as EditorGame;
    if (!currentGame.user?.isGM) throw new Error("Only the GM may edit a Matrix scene.");
    return currentGame;
}

function assertPrivateLayout(document: MatrixJournalDocument, currentGame: EditorGame): void {
    const ownership = (document as MatrixJournalDocument & { ownership?: Record<string, number> }).ownership;
    if (!ownership || ownership.default !== 0 || Object.entries(ownership).some(([id, level]) =>
        id !== "default" && level > 0 && !currentGame.users.get(id)?.isGM)) {
        throw new Error(`Matrix scene layout on JournalEntry "${document.name}" is not private to GMs.`);
    }
}

export function isMatrixEditorLayout(value: unknown): value is MatrixEditorLayout {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const layout = value as Record<string, unknown>;
    if (typeof layout.sceneId !== "string" || !layout.sceneId || typeof layout.runId !== "string"
        || !Array.isArray(layout.positions)) return false;
    if (layout.excludedNodeKeys !== undefined && (!Array.isArray(layout.excludedNodeKeys)
        || !layout.excludedNodeKeys.every((key) => typeof key === "string" && key)
        || new Set(layout.excludedNodeKeys).size !== layout.excludedNodeKeys.length)) return false;
    const keys = new Set<string>();
    for (const raw of layout.positions) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
        const position = raw as Record<string, unknown>;
        if (typeof position.hostId !== "string" || !position.hostId
            || (position.nodeId !== undefined && (typeof position.nodeId !== "string" || !position.nodeId))
            || typeof position.x !== "number" || !Number.isFinite(position.x)
            || typeof position.y !== "number" || !Number.isFinite(position.y)) return false;
        const key = JSON.stringify([position.hostId, position.nodeId ?? null]);
        if (keys.has(key)) return false;
        keys.add(key);
    }
    return true;
}

export function findMatrixEditorLayout(sceneId: string): MatrixEditorRecord | null {
    const currentGame = assertGM();
    const found: MatrixEditorRecord[] = [];
    for (const document of currentGame.journal.contents) {
        const data = document.getFlag("sr3e", FLAG);
        if (data === undefined) continue;
        if (!isMatrixEditorLayout(data)) throw new Error(`Invalid Matrix scene layout on JournalEntry "${document.name}".`);
        assertPrivateLayout(document, currentGame);
        if (data.sceneId === sceneId) found.push({ document, data });
    }
    if (found.length > 1) throw new Error("More than one Matrix layout exists for this scene.");
    return found[0] ?? null;
}

export async function removeMatrixHostFromEditorLayouts(hostId: string): Promise<void> {
    if (!hostId.trim()) throw new Error("A host ID is required.");
    const currentGame = assertGM();
    const nodeKeyPrefix = `node:[${JSON.stringify(hostId)},`;
    for (const document of currentGame.journal.contents) {
        const data = document.getFlag("sr3e", FLAG);
        if (data === undefined) continue;
        if (!isMatrixEditorLayout(data)) throw new Error(`Invalid Matrix scene layout on JournalEntry "${document.name}".`);
        assertPrivateLayout(document, currentGame);
        const positions = data.positions.filter((position) => position.hostId !== hostId);
        const excludedNodeKeys = data.excludedNodeKeys?.filter((key) => !key.startsWith(nodeKeyPrefix));
        const removedPosition = positions.length !== data.positions.length;
        const removedNodeKey = data.excludedNodeKeys !== undefined
            && excludedNodeKeys?.length !== data.excludedNodeKeys.length;
        if (!removedPosition && !removedNodeKey) continue;
        await document.update({
            "flags.sr3e.matrixEditorLayout": {
                ...data,
                positions,
                ...(data.excludedNodeKeys ? { excludedNodeKeys } : {}),
            },
        });
    }
}

export async function saveMatrixEditorLayout(layout: MatrixEditorLayout): Promise<void> {
    const currentGame = assertGM();
    if (!isMatrixEditorLayout(layout)) throw new Error("Cannot save an invalid Matrix scene layout.");
    const existing = findMatrixEditorLayout(layout.sceneId);
    if (existing) {
        await existing.document.update({ [`flags.sr3e.${FLAG}`]: layout });
        return;
    }
    const api = JournalEntry as unknown as {
        create(data: Record<string, unknown>): Promise<MatrixJournalDocument | null>;
    };
    const created = await api.create({
        name: `Matrix scene ${layout.sceneId}`,
        ownership: { default: 0, [currentGame.user!.id]: 3 },
        flags: { sr3e: { [FLAG]: layout } },
    });
    if (!created) throw new Error("Foundry did not create the private Matrix scene layout.");
}
