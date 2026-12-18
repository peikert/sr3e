import type { MatrixGrid, MatrixHost, MatrixRun, MatrixSecurityProfile } from "./matrixTypes";
import { removeMatrixHostFromEditorLayouts } from "./matrixEditorStorage";

const NAMESPACE = "sr3e";
const RUN_FLAG = "matrixRun";
const PROFILE_FLAG = "matrixSecurityProfile";
const GRID_FLAG = "matrixGrid";

export type MatrixJournalDocument = {
    id: string;
    name: string;
    getFlag(scope: string, key: string): unknown;
    update(data: Record<string, unknown>): Promise<unknown>;
    delete(): Promise<unknown>;
};

type MatrixGameContext = {
    user: { id: string; isGM: boolean } | null;
    journal: { contents: MatrixJournalDocument[] };
};

type MatrixJournalEntryApi = {
    create(data: Record<string, unknown>): Promise<MatrixJournalDocument | null>;
};

export type MatrixHostRecord = { document: MatrixJournalDocument; data: MatrixHost };
export type MatrixRunRecord = { document: MatrixJournalDocument; data: MatrixRun };
export type MatrixProfileRecord = { document: MatrixJournalDocument; data: MatrixSecurityProfile };
export type MatrixGridRecord = { document: MatrixJournalDocument; data: MatrixGrid };

function assertGameMaster(): void {
    const currentGame = game as unknown as MatrixGameContext;
    if (!currentGame.user?.isGM) throw new Error("The Matrix Host Manager is available to the GM only.");
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRatedValue(value: unknown): boolean {
    return isRecord(value)
        && Number.isInteger(value.value)
        && (value.value as number) >= 0
        && (value.source === "rolled" || value.source === "manual")
        && typeof value.formula === "string";
}

function isStringRecord(value: unknown, fields: string[]): value is Record<string, unknown> {
    return isRecord(value) && fields.every((field) => typeof value[field] === "string");
}

function isNetworkNode(value: unknown): boolean {
    return isStringRecord(value, ["id", "name", "description", "securityNotes"])
        && ["host", "subsystem", "file", "database", "access", "slave", "device", "other"].includes(String(value.kind))
        && typeof value.hiddenFromPlayers === "boolean"
        && (value.directHostEntry === undefined || (value.kind === "device" && typeof value.directHostEntry === "boolean"))
        && (value.image === undefined || typeof value.image === "string")
        && (value.fileLinkTarget === undefined || (
            value.kind === "file"
            && isStringRecord(value.fileLinkTarget, ["hostId", "nodeId"])
            && Boolean(value.fileLinkTarget.hostId)
            && Boolean(value.fileLinkTarget.nodeId)
        ));
}

function isNetworkConnection(value: unknown): boolean {
    return isStringRecord(value, ["id", "fromNodeId", "toNodeId", "label"]);
}

function isIcConfiguration(value: unknown): boolean {
    return isStringRecord(value, ["id", "name", "activation", "notes"])
        && Number.isInteger(value.rating)
        && (value.rating as number) >= 0
        && ["white", "grey", "black", "custom"].includes(String(value.category));
}

function isSecurityTrigger(value: unknown): boolean {
    return isStringRecord(value, ["id", "description"])
        && Number.isInteger(value.threshold)
        && (value.threshold as number) > 0
        && (value.alarmState === undefined || value.alarmState === "passive" || value.alarmState === "active")
        && Array.isArray(value.activateIcIds)
        && value.activateIcIds.every((id: unknown) => typeof id === "string");
}

function hasUniqueIds(values: Array<{ id: string }>): boolean {
    return new Set(values.map((value) => value.id)).size === values.length;
}

function validateFileLinkTargets(hosts: MatrixHost[]): void {
    for (const host of hosts) {
        for (const node of host.networkNodes) {
            if (!node.fileLinkTarget) continue;
            const targetHostId = node.fileLinkTarget.hostId || host.id;
            const targetHost = hosts.find((candidate) => candidate.id === targetHostId);
            if (node.kind !== "file" || !targetHost?.networkNodes.some(
                (target) => target.id === node.fileLinkTarget?.nodeId && target.kind === "file",
            )) {
                throw new Error(`File link "${node.name}" must point to an existing file resource.`);
            }
        }
    }
}

export function isMatrixHostData(value: unknown): value is MatrixHost {
    if (!isRecord(value)) return false;
    const ratings = value.ratings;
    if (!isRecord(ratings) || !isRecord(ratings.subsystems)) return false;
    const subsystems = ratings.subsystems;
    const textFields = [
        "id", "name", "description", "operator", "location", "purpose", "gmNotes", "profileId",
    ];
    if (textFields.some((field) => typeof value[field] !== "string")) return false;
    if (value.gridId !== undefined && typeof value.gridId !== "string") return false;
    if (value.image !== undefined && typeof value.image !== "string") return false;
    if (!Number.isFinite(value.updatedAt)) return false;
    if (!["easy", "average", "difficult"].includes(String(value.entryClass))) return false;
    if (!["blue", "green", "orange", "red"].includes(String(value.securityCode))) return false;
    if (!isRatedValue(ratings.securityValue)) return false;
    if (["access", "control", "index", "file", "periphery"].some((key) => !isRatedValue(subsystems[key]))) return false;
    if (!Array.isArray(value.linkedHostIds)
        || !value.linkedHostIds.every((hostId) => typeof hostId === "string")
        || !Array.isArray(value.networkNodes)
        || !value.networkNodes.every(isNetworkNode)
        || !Array.isArray(value.networkConnections)
        || !value.networkConnections.every(isNetworkConnection)
        || !Array.isArray(value.ic)
        || !value.ic.every(isIcConfiguration)
        || !Array.isArray(value.triggers)
        || !value.triggers.every(isSecurityTrigger)) return false;
    const host = value as unknown as MatrixHost;
    const nodeIds = new Set(host.networkNodes.map((node) => node.id));
    const icIds = new Set(host.ic.map((ic) => ic.id));
    return hasUniqueIds(host.networkNodes)
        && hasUniqueIds(host.networkConnections)
        && hasUniqueIds(host.ic)
        && hasUniqueIds(host.triggers)
        && new Set(host.triggers.map((trigger) => trigger.threshold)).size === host.triggers.length
        && host.networkConnections.every((connection) => (
            nodeIds.has(connection.fromNodeId)
            && nodeIds.has(connection.toNodeId)
            && connection.fromNodeId !== connection.toNodeId
        ))
        && host.networkNodes.every((node) => !node.fileLinkTarget
            || node.fileLinkTarget.hostId !== host.id
            || host.networkNodes.some((target) => target.id === node.fileLinkTarget?.nodeId && target.kind === "file"))
        && host.linkedHostIds.every((hostId) => hostId !== host.id)
        && host.triggers.every((trigger) => trigger.activateIcIds.every((id) => icIds.has(id)));
}

function isMatrixHostRunState(value: unknown): boolean {
    if (!isRecord(value) || !["none", "passive", "active"].includes(String(value.alarmState))) return false;
    if (!Number.isInteger(value.subsystemBonus) || (value.subsystemBonus as number) < 0) return false;
    if (!isRecord(value.accounts)
        || Object.values(value.accounts).some((account) => !Number.isInteger(account) || (account as number) < 0)
        || !Array.isArray(value.activeIcIds)
        || !value.activeIcIds.every((id) => typeof id === "string")
        || !Array.isArray(value.pendingReactions)) return false;
    return value.pendingReactions.every((pending) => (
        isStringRecord(pending, ["accountKey", "triggerId"])
    ));
}

function isSecurityEvent(value: unknown): boolean {
    const textFields = [
        "id", "round", "hostId", "accountKey", "userName", "matrixAction", "result",
        "reaction", "icId", "gmNote",
    ];
    return isStringRecord(value, textFields)
        && Number.isFinite(value.timestamp)
        && Number.isInteger(value.securityImpact)
        && ["none", "passive", "active"].includes(String(value.alarmStateAfter));
}

export function isMatrixRunData(value: unknown): value is MatrixRun {
    if (!isRecord(value)
        || typeof value.id !== "string"
        || typeof value.name !== "string"
    ) return false;
    if (value.status !== "draft" && value.status !== "active" && value.status !== "completed") return false;
    if (!Array.isArray(value.hostIds)
        || !value.hostIds.every((hostId) => typeof hostId === "string")
        || new Set(value.hostIds).size !== value.hostIds.length
        || typeof value.currentHostId !== "string"
        || !["manual", "supported", "automatic"].includes(String(value.reactionMode))
        || !isRecord(value.hostStates)
        || !Array.isArray(value.events)
        || !value.events.every(isSecurityEvent)
        || (value.resetAt !== undefined && !Number.isFinite(value.resetAt))
        || (value.completedAt !== undefined && !Number.isFinite(value.completedAt))) return false;
    if (value.status === "draft") {
        if (value.currentHostId !== ""
            || value.startedAt !== undefined
            || value.completedAt !== undefined
            || Object.keys(value.hostStates).length > 0
            || value.events.length > 0
            || value.navigation !== undefined) return false;
    } else if (value.hostIds.length === 0
        || !value.hostIds.includes(value.currentHostId)
        || !Number.isFinite(value.startedAt)) return false;
    if (value.navigation !== undefined) {
        const nav = value.navigation;
        const runHostIds = value.hostIds as string[];
        const knownHostIds = isRecord(nav) && Array.isArray(nav.knownHostIds) ? nav.knownHostIds : [];
        if (!isRecord(nav)
            || !Array.isArray(nav.knownHostIds)
            || !nav.knownHostIds.every((id: unknown) => typeof id === "string" && runHostIds.includes(id))
            || new Set(nav.knownHostIds).size !== nav.knownHostIds.length
            || !Array.isArray(nav.knownLinks)
            || !nav.knownLinks.every((link: unknown) => isStringRecord(link, ["from", "to"])
                && knownHostIds.includes(link.from)
                && knownHostIds.includes(link.to)
                && link.from !== link.to)
            || !isRecord(nav.locations)
            || !Object.values(nav.locations).every((id) => typeof id === "string" && runHostIds.includes(id))
            || (nav.participantActorIds !== undefined && (!Array.isArray(nav.participantActorIds)
                || !nav.participantActorIds.every((id: unknown) => typeof id === "string" && Boolean(id))
                || new Set(nav.participantActorIds).size !== nav.participantActorIds.length))) return false;
        if (nav.knownNetworkNodes !== undefined && (!Array.isArray(nav.knownNetworkNodes)
            || !nav.knownNetworkNodes.every((node: unknown) => isStringRecord(node, ["hostId", "nodeId"])
                && runHostIds.includes(String(node.hostId))
                && Boolean(node.nodeId))
            || new Set(nav.knownNetworkNodes.map((node: { hostId: string; nodeId: string }) =>
                JSON.stringify([node.hostId, node.nodeId]))).size !== nav.knownNetworkNodes.length)) return false;
        if (nav.readFiles !== undefined && (!Array.isArray(nav.readFiles)
            || !nav.readFiles.every((node: unknown) => isStringRecord(node, ["hostId", "nodeId"])
                && runHostIds.includes(String(node.hostId))
                && Boolean(node.nodeId))
            || new Set(nav.readFiles.map((node: { hostId: string; nodeId: string }) =>
                JSON.stringify([node.hostId, node.nodeId]))).size !== nav.readFiles.length)) return false;
        const knownNetworkNodes = new Set((nav.knownNetworkNodes ?? []).map((node: { hostId: string; nodeId: string }) =>
            JSON.stringify([node.hostId, node.nodeId])));
        if ((nav.readFiles ?? []).some((node: { hostId: string; nodeId: string }) =>
            !knownNetworkNodes.has(JSON.stringify([node.hostId, node.nodeId])))) return false;
        const pairs = nav.knownLinks.map((link: { from: string; to: string }) => JSON.stringify([link.from, link.to]));
        if (new Set(pairs).size !== pairs.length) return false;
    }
    const hostStates = value.hostStates;
    if (value.status !== "draft"
        && !value.hostIds.every((hostId) => isMatrixHostRunState(hostStates[hostId]))) return false;
    if (value.gridAccounts !== undefined) {
        if (!isRecord(value.gridAccounts)) return false;
        if (Object.values(value.gridAccounts).some((accounts) => (
            !isRecord(accounts)
            || Object.values(accounts).some((account) => !Number.isInteger(account) || (account as number) < 0)
        ))) return false;
    }
    return true;
}

export function isMatrixGridData(value: unknown): value is MatrixGrid {
    return isRecord(value)
        && typeof value.id === "string"
        && value.id.trim().length > 0
        && typeof value.name === "string"
        && value.name.trim().length > 0;
}

export function isMatrixSecurityProfileData(value: unknown): value is MatrixSecurityProfile {
    if (!isRecord(value)
        || typeof value.id !== "string"
        || typeof value.name !== "string"
        || typeof value.description !== "string"
        || !Array.isArray(value.triggers)
        || !value.triggers.every(isSecurityTrigger)
        || !Array.isArray(value.ic)
        || !value.ic.every(isIcConfiguration)
        || (value.securityCode !== undefined && !["blue", "green", "orange", "red"].includes(String(value.securityCode)))
        || (value.entryClass !== undefined && !["easy", "average", "difficult"].includes(String(value.entryClass)))) return false;
    const profile = value as unknown as MatrixSecurityProfile;
    const icIds = new Set(profile.ic.map((ic) => ic.id));
    return hasUniqueIds(profile.ic)
        && hasUniqueIds(profile.triggers)
        && new Set(profile.triggers.map((trigger) => trigger.threshold)).size === profile.triggers.length
        && profile.triggers.every((trigger) => trigger.activateIcIds.every((id) => icIds.has(id)));
}

function uniqueDocumentId<T extends { data: { id: string } }>(records: T[], kind: string): void {
    const ids = new Set<string>();
    for (const record of records) {
        if (ids.has(record.data.id)) throw new Error(`Duplicate ${kind} ID ${record.data.id} found in world JournalEntries.`);
        ids.add(record.data.id);
    }
}

function listedRecords<T extends { id: string }>(
    flag: string,
    validate: (value: unknown) => value is T,
    kind: string,
): Array<{ document: MatrixJournalDocument; data: T }> {
    assertGameMaster();
    const currentGame = game as unknown as MatrixGameContext;
    const records: Array<{ document: MatrixJournalDocument; data: T }> = [];
    for (const document of currentGame.journal.contents) {
        const value = document.getFlag(NAMESPACE, flag) as unknown;
        if (value === undefined) continue;
        if (!validate(value)) throw new Error(`Matrix ${kind} data on JournalEntry "${document.name}" is invalid.`);
        records.push({ document, data: value });
    }
    uniqueDocumentId(records, kind);
    return records;
}

export const MATRIX_HOST_ITEM_TYPE = "matrixhost";
const MATRIX_ITEM_FOLDER = "Matrix";

type MatrixItemFolder = { id: string; name: string; type: string; folder: { id: string } | string | null };
type MatrixFolderGame = {
    user: { id: string; isGM: boolean } | null;
    users: { activeGM: { id: string } | null };
    folders: { contents: MatrixItemFolder[] };
    items: { contents: MatrixItemDocument[] };
};

async function ensureMatrixItemFolder(): Promise<MatrixItemFolder> {
    const currentGame = game as unknown as MatrixFolderGame;
    const existing = currentGame.folders.contents.find((folder) =>
        folder.type === "Item" && folder.name === MATRIX_ITEM_FOLDER && !folder.folder);
    if (existing) return existing;
    const folderApi = Folder as unknown as {
        create(data: { name: string; type: string }): Promise<MatrixItemFolder | null>;
    };
    const created = await folderApi.create({ name: MATRIX_ITEM_FOLDER, type: "Item" });
    if (!created) throw new Error('Foundry did not create the "Matrix" Item folder.');
    return created;
}

export async function organizeMatrixHostItems(): Promise<void> {
    const currentGame = game as unknown as MatrixFolderGame;
    if (!currentGame.user?.isGM || currentGame.users.activeGM?.id !== currentGame.user.id) return;
    const unfiled = currentGame.items.contents.filter((item) =>
        item.type === MATRIX_HOST_ITEM_TYPE && !item.folder);
    if (!unfiled.length) return;
    const folder = await ensureMatrixItemFolder();
    for (const item of unfiled) await item.update({ folder: folder.id });
}

// Replaces the whole host object (not merge) using the v14 ForcedReplacement operator when available.
export function replaceMatrixHostUpdate(host: MatrixHost): Record<string, unknown> {
    const plain = JSON.parse(JSON.stringify(host)) as MatrixHost;
    const operators = (foundry.data as unknown as {
        operators?: { ForcedReplacement?: new (value: unknown) => unknown };
    }).operators;
    if (operators?.ForcedReplacement) return { system: { host: new operators.ForcedReplacement(plain) } };
    return { "system.==host": plain };
}

type MatrixItemDocument = MatrixJournalDocument & {
    type: string;
    system: { host?: unknown };
    folder?: { id: string } | string | null;
};

export function listMatrixHosts(): MatrixHostRecord[] {
    const currentGame = game as unknown as { items: { contents: MatrixItemDocument[] } };
    const records: MatrixHostRecord[] = [];
    for (const document of currentGame.items.contents) {
        if (document.type !== MATRIX_HOST_ITEM_TYPE) continue;
        const value = document.system?.host;
        if (isRecord(value) && Object.keys(value).length === 0) continue;
        if (!isMatrixHostData(value)) throw new Error(`Matrix host data on Item "${document.name}" is invalid.`);
        records.push({ document, data: value });
    }
    uniqueDocumentId(records, "host");
    return records;
}

export function listMatrixRuns(): MatrixRunRecord[] {
    return listedRecords(RUN_FLAG, isMatrixRunData, "run");
}

export function listMatrixSecurityProfiles(): MatrixProfileRecord[] {
    return listedRecords(PROFILE_FLAG, isMatrixSecurityProfileData, "security profile");
}

export function listMatrixGrids(): MatrixGridRecord[] {
    return listedRecords(GRID_FLAG, isMatrixGridData, "grid");
}

async function createFlaggedEntry<T>(
    name: string,
    flag: string,
    value: T,
): Promise<MatrixJournalDocument> {
    assertGameMaster();
    const trimmedName = name.trim();
    if (!trimmedName) throw new Error("A JournalEntry name is required.");
    const currentGame = game as unknown as MatrixGameContext;
    const entryApi = JournalEntry as unknown as MatrixJournalEntryApi;
    const document = await entryApi.create({
        name: trimmedName,
        ownership: { default: 0, [currentGame.user!.id]: 3 },
        flags: { [NAMESPACE]: { [flag]: value } },
    });
    if (!document) throw new Error(`Foundry did not create the Matrix ${flag} JournalEntry.`);
    return document;
}

async function updateFlaggedEntry<T>(
    document: MatrixJournalDocument,
    name: string,
    flag: string,
    value: T,
): Promise<void> {
    assertGameMaster();
    const trimmedName = name.trim();
    if (!trimmedName) throw new Error("A JournalEntry name is required.");
    if (document.getFlag(NAMESPACE, flag) === undefined) {
        throw new Error(`JournalEntry "${document.name}" is not a Matrix ${flag} document.`);
    }
    await document.update({
        name: trimmedName,
        [`flags.${NAMESPACE}.${flag}`]: value,
    });
}

export async function createMatrixHostDocument(host: MatrixHost): Promise<MatrixJournalDocument> {
    if (!isMatrixHostData(host)) throw new Error("Cannot save invalid Matrix host data.");
    if (listMatrixHosts().some((record) => record.data.id === host.id)) {
        throw new Error(`Matrix host ID ${host.id} already exists.`);
    }
    const existingHosts = listMatrixHosts().map((record) => record.data);
    validateFileLinkTargets([...existingHosts, host]);
    const hostIds = new Set(existingHosts.map((entry) => entry.id));
    if (host.gridId && !listMatrixGrids().some(({ data }) => data.id === host.gridId)) {
        throw new Error(`Matrix grid ${host.gridId} does not exist.`);
    }
    if (host.linkedHostIds.some((hostId) => !hostIds.has(hostId))) {
        throw new Error("Host connections must reference existing world hosts.");
    }
    assertGameMaster();
    const name = host.name.trim();
    if (!name) throw new Error("A host name is required.");
    const currentGame = game as unknown as MatrixGameContext;
    const folder = await ensureMatrixItemFolder();
    const itemApi = Item as unknown as MatrixJournalEntryApi;
    const document = await itemApi.create({
        name,
        type: MATRIX_HOST_ITEM_TYPE,
        folder: folder.id,
        ownership: { default: 0, [currentGame.user!.id]: 3 },
        system: { host },
    });
    if (!document) throw new Error("Foundry did not create the Matrix host Item.");
    return document;
}

export async function updateMatrixHostDocument(document: MatrixJournalDocument, host: MatrixHost): Promise<void> {
    if (!isMatrixHostData(host)) throw new Error("Cannot save invalid Matrix host data.");
    assertGameMaster();
    const existing = (document as MatrixItemDocument).system?.host;
    if (!isMatrixHostData(existing) || existing.id !== host.id) throw new Error("Matrix host document ID does not match.");
    if ((existing.gridId ?? "") !== (host.gridId ?? "")
        && listMatrixRuns().some(({ data }) => data.status === "active" && data.hostIds.includes(host.id))) {
        throw new Error("A host's grid membership cannot change during an active Matrix run.");
    }
    const existingHosts = listMatrixHosts().map((record) => record.data);
    validateFileLinkTargets(existingHosts.map((entry) => entry.id === host.id ? host : entry));
    const hostIds = new Set(existingHosts.map((entry) => entry.id));
    if (host.gridId && !listMatrixGrids().some(({ data }) => data.id === host.gridId)) {
        throw new Error(`Matrix grid ${host.gridId} does not exist.`);
    }
    if (host.linkedHostIds.some((hostId) => !hostIds.has(hostId))) {
        throw new Error("Host connections must reference existing world hosts.");
    }
    const name = host.name.trim();
    if (!name) throw new Error("A host name is required.");
    await document.update({ name, ...replaceMatrixHostUpdate(host) });
}

export async function deleteMatrixHostDocument(document: MatrixJournalDocument, hostId: string): Promise<void> {
    assertGameMaster();
    const existing = (document as MatrixItemDocument).system?.host;
    if (!isMatrixHostData(existing) || existing.id !== hostId) throw new Error("Matrix host document ID does not match.");
    const hasIncomingLinks = listMatrixHosts().some(
        ({ data }) => data.id !== hostId && data.linkedHostIds.includes(hostId),
    );
    if (hasIncomingLinks) throw new Error("Unlink this host from other hosts before deleting it.");
    if (listMatrixHosts().some(({ data }) => data.id !== hostId && data.networkNodes.some(
        (node) => node.fileLinkTarget?.hostId === hostId,
    ))) throw new Error("Remove file links pointing to this host before deleting it.");
    const hasActiveRun = listMatrixRuns().some(({ data }) => data.status === "active" && data.hostIds.includes(hostId));
    if (hasActiveRun) throw new Error("A host used by an active Matrix run cannot be deleted.");
    await document.delete();
    await removeMatrixHostFromEditorLayouts(hostId);
}

export async function createMatrixRunDocument(run: MatrixRun): Promise<MatrixJournalDocument> {
    if (!isMatrixRunData(run)) throw new Error("Cannot save invalid Matrix run data.");
    if (listMatrixRuns().some((record) => record.data.id === run.id)) {
        throw new Error(`Matrix run ID ${run.id} already exists.`);
    }
    const hostIds = new Set(listMatrixHosts().map((record) => record.data.id));
    if (run.hostIds.some((hostId) => !hostIds.has(hostId))) {
        throw new Error("A Matrix run can only reference hosts in this world.");
    }
    return createFlaggedEntry(run.name, RUN_FLAG, run);
}

export async function updateMatrixRunDocument(document: MatrixJournalDocument, run: MatrixRun): Promise<void> {
    if (!isMatrixRunData(run)) throw new Error("Cannot save invalid Matrix run data.");
    const existing = document.getFlag(NAMESPACE, RUN_FLAG);
    if (!isMatrixRunData(existing) || existing.id !== run.id) throw new Error("Matrix run document ID does not match.");
    const hostIds = new Set(listMatrixHosts().map((record) => record.data.id));
    if (run.hostIds.some((hostId) => !hostIds.has(hostId))) {
        throw new Error("A Matrix run can only reference hosts in this world.");
    }
    assertGameMaster();
    const name = run.name.trim();
    if (!name) throw new Error("A JournalEntry name is required.");
    const plain = JSON.parse(JSON.stringify(run)) as MatrixRun;
    const operators = (globalThis.foundry?.data as unknown as {
        operators?: { ForcedReplacement?: new (value: unknown) => unknown };
    } | undefined)?.operators;
    const update = operators?.ForcedReplacement
        ? { [`flags.${NAMESPACE}.${RUN_FLAG}`]: new operators.ForcedReplacement(plain) }
        : { [`flags.${NAMESPACE}.==${RUN_FLAG}`]: plain };
    await document.update({ name, ...update });
}

export async function deleteMatrixRunDocument(document: MatrixJournalDocument, runId: string): Promise<void> {
    assertGameMaster();
    const existing = document.getFlag(NAMESPACE, RUN_FLAG);
    if (!isMatrixRunData(existing) || existing.id !== runId) throw new Error("Matrix run document ID does not match.");
    await document.delete();
}

export async function createMatrixSecurityProfileDocument(profile: MatrixSecurityProfile): Promise<MatrixJournalDocument> {
    if (!isMatrixSecurityProfileData(profile)) throw new Error("Cannot save invalid Matrix security profile data.");
    if (listMatrixSecurityProfiles().some((record) => record.data.id === profile.id)) {
        throw new Error(`Matrix security profile ID ${profile.id} already exists.`);
    }
    return createFlaggedEntry(profile.name, PROFILE_FLAG, profile);
}

export async function updateMatrixSecurityProfileDocument(
    document: MatrixJournalDocument,
    profile: MatrixSecurityProfile,
): Promise<void> {
    if (!isMatrixSecurityProfileData(profile)) throw new Error("Cannot save invalid Matrix security profile data.");
    const existing = document.getFlag(NAMESPACE, PROFILE_FLAG);
    if (!isMatrixSecurityProfileData(existing) || existing.id !== profile.id) {
        throw new Error("Matrix security profile document ID does not match.");
    }
    await updateFlaggedEntry(document, profile.name, PROFILE_FLAG, profile);
}

export async function deleteMatrixSecurityProfileDocument(
    document: MatrixJournalDocument,
    profileId: string,
): Promise<void> {
    assertGameMaster();
    const existing = document.getFlag(NAMESPACE, PROFILE_FLAG);
    if (!isMatrixSecurityProfileData(existing) || existing.id !== profileId) {
        throw new Error("Matrix security profile document ID does not match.");
    }
    const usedByHost = listMatrixHosts().some(({ data }) => data.profileId === profileId);
    if (usedByHost) throw new Error("A security profile applied to a host cannot be deleted.");
    await document.delete();
}

export async function createMatrixGridDocument(grid: MatrixGrid): Promise<MatrixJournalDocument> {
    if (!isMatrixGridData(grid)) throw new Error("Cannot save invalid Matrix grid data.");
    if (listMatrixGrids().some(({ data }) => data.id === grid.id)) {
        throw new Error(`Matrix grid ID ${grid.id} already exists.`);
    }
    return createFlaggedEntry(grid.name, GRID_FLAG, grid);
}

export async function updateMatrixGridDocument(
    document: MatrixJournalDocument,
    grid: MatrixGrid,
): Promise<void> {
    if (!isMatrixGridData(grid)) throw new Error("Cannot save invalid Matrix grid data.");
    const existing = document.getFlag(NAMESPACE, GRID_FLAG);
    if (!isMatrixGridData(existing) || existing.id !== grid.id) {
        throw new Error("Matrix grid document ID does not match.");
    }
    await updateFlaggedEntry(document, grid.name, GRID_FLAG, grid);
}

export async function deleteMatrixGridDocument(
    document: MatrixJournalDocument,
    gridId: string,
): Promise<void> {
    assertGameMaster();
    const existing = document.getFlag(NAMESPACE, GRID_FLAG);
    if (!isMatrixGridData(existing) || existing.id !== gridId) {
        throw new Error("Matrix grid document ID does not match.");
    }
    const usedByHost = listMatrixHosts().some(({ data }) => data.gridId === gridId);
    if (usedByHost) throw new Error("A grid assigned to a host cannot be deleted.");
    await document.delete();
}
