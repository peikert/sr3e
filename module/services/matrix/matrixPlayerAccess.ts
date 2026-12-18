import {
    approveMove, isDirectHostEntry, playerView, reachableHosts, revealHost, revealLink, revealNetworkNode,
    type MatrixMoveRequest, type MatrixPlayerView, type MatrixTargetSelection,
} from "./matrixNavigation";
import { MATRIX_SUBSYSTEMS, type MatrixHost, type MatrixRun } from "./matrixTypes";
import {
    resolveDirectHostLogin, resolveHostTransition, updateDirectHostLoginAfterReroll, updateHostTransitionAfterReroll,
} from "./matrixSystemTest";
import { syncConfiguredMatrixMaps } from "./matrixMapScene";
import { buildMatrixMap } from "./matrixMap";
import { hideResetMatrixTokens, moveMatrixPersona } from "./matrixScene";
import { recordMatrixSecurityEvent, resetMatrixRun } from "./matrixData";
import { SR3ERoll } from "../combat/orchestration/SR3ERoll";
import { serializeByKey } from "../writeQueue";
import { deckDetectionFactor } from "../../ui/items/cyberdeckCalculations";
import {
    listMatrixHosts, listMatrixRuns, updateMatrixRunDocument,
} from "./matrixStorage";
import { escapeHtml } from "../utilities";

const VIEW_FLAG = "matrixPlayerView";
const REQUEST_FLAG = "matrixMoveRequest";
const promptedHostSearchMessages = new Set<string>();
const resourceSearchPrompts = new Set<string>();

type ResourceSearch = { category: "file" | "device"; query: string; closed?: boolean };
const RESOURCE_SEARCH_ACTION = "Resource search";

function resourceSearchNote(note: string): ResourceSearch | null {
    try {
        const value: unknown = JSON.parse(note);
        if (!value || typeof value !== "object") return null;
        const entry = value as Partial<ResourceSearch>;
        return (entry.category === "file" || entry.category === "device") && typeof entry.query === "string"
            ? { category: entry.category, query: entry.query, closed: entry.closed === true } : null;
    } catch {
        return null;
    }
}

function matchesSearch(event: MatrixRun["events"][number], actorId: string, hostId: string, search: ResourceSearch): boolean {
    if (event.accountKey !== actorId || event.hostId !== hostId || event.matrixAction !== RESOURCE_SEARCH_ACTION) return false;
    const note = resourceSearchNote(event.gmNote);
    if (!note) throw new Error("Invalid recorded Matrix search.");
    return note.category === search.category && note.query.toLocaleLowerCase() === search.query.toLocaleLowerCase();
}

function searchProgress(run: MatrixRun, actorId: string, hostId: string, search: ResourceSearch): number {
    let total = 0;
    for (const event of run.events) {
        if (!matchesSearch(event, actorId, hostId, search)) continue;
        const note = resourceSearchNote(event.gmNote);
        if (!note) throw new Error("Invalid recorded Matrix search.");
        const successes = Number(event.result.split(" / ")[0]);
        if (!Number.isInteger(successes) || successes < 0) throw new Error("Invalid recorded Matrix search result.");
        total += Math.max(0, successes - event.securityImpact);
        if (note.closed) total = 0;
    }
    return total;
}

export function readPlayerView(actor: Actor): MatrixPlayerView | null {
    const value = actor.getFlag("sr3e", VIEW_FLAG);
    if (!value || typeof value !== "object") return null;
    const view = value as MatrixPlayerView;
    const validHost = (host: MatrixPlayerView["hosts"][number]): boolean => {
        const subsystems = host?.subsystems;
        return Boolean(host && typeof host.id === "string" && typeof host.name === "string")
            && (host.subsystemBonus === undefined || (Number.isInteger(host.subsystemBonus) && host.subsystemBonus >= 0))
            && (subsystems === undefined || MATRIX_SUBSYSTEMS.every((subsystem) =>
                subsystems[subsystem] === undefined || Number.isInteger(subsystems[subsystem])));
    };
    const validNode = (node: NonNullable<MatrixPlayerView["nodes"]>[number]): boolean => {
        const subsystems = node?.subsystems;
        return Boolean(node && typeof node.hostId === "string" && typeof node.nodeId === "string"
            && typeof node.name === "string" && typeof node.kind === "string")
            && (node.directHostEntry === undefined || (node.kind === "device" && typeof node.directHostEntry === "boolean"))
            && (node.subsystemBonus === undefined || (Number.isInteger(node.subsystemBonus) && node.subsystemBonus >= 0))
            && (subsystems === undefined || MATRIX_SUBSYSTEMS.every((subsystem) =>
                subsystems[subsystem] === undefined || Number.isInteger(subsystems[subsystem])));
    };
    if (typeof view.runId !== "string" || typeof view.runName !== "string" || typeof view.currentHostId !== "string"
        || !Array.isArray(view.hosts) || !Array.isArray(view.links)
        || !view.hosts.every(validHost)
        || !view.links.every((link) => link && typeof link.from === "string" && typeof link.to === "string")
        || (view.nodes !== undefined && (!Array.isArray(view.nodes) || !view.nodes.every(validNode)))
        || (view.selectedTarget !== undefined && view.selectedTarget !== null && !isVisibleTarget(view, view.selectedTarget))
        || (view.loggedIn !== undefined && typeof view.loggedIn !== "boolean")
        || (view.currentHostId !== "" && !view.hosts.some((host) => host.id === view.currentHostId))) {
        throw new Error("Invalid player Matrix view.");
    }
    return view;
}

function isVisibleTarget(view: MatrixPlayerView, target: MatrixTargetSelection): boolean {
    if (target.kind === "host") return view.hosts.some((host) => host.id === target.hostId);
    return target.kind === "node"
        && (view.nodes ?? []).some((node) => node.hostId === target.hostId && node.nodeId === target.nodeId);
}

export function readMoveRequest(actor: Actor): MatrixMoveRequest | null {
    const value = actor.getFlag("sr3e", REQUEST_FLAG);
    if (!value || typeof value !== "object") return null;
    const request = value as MatrixMoveRequest;
    if (![request.id, request.runId, request.from, request.to].every((field) => typeof field === "string" && field.length > 0)) {
        throw new Error("Invalid Matrix move request.");
    }
    return request;
}

export async function publishPlayerViews(run: MatrixRun, hosts: MatrixHost[]): Promise<void> {
    if (!(game.user as { isGM?: boolean } | null)?.isGM) throw new Error("Only the GM may publish Matrix run views.");
    const actorIds = new Set([
        ...Object.keys(run.navigation?.locations ?? {}),
        ...(run.navigation?.participantActorIds ?? []),
    ]);
    for (const actorId of actorIds) {
        const actor = game.actors?.get(actorId);
        if (!actor) throw new Error(`Matrix participant ${actorId} no longer exists.`);
        const current = readPlayerView(actor);
        if (current && current.runId !== run.id) throw new Error(`${actor.name} is already in another Matrix run.`);
        const view = playerView(run, hosts, actorId);
        if (view) await actor.setFlag("sr3e", VIEW_FLAG, view);
        else await actor.unsetFlag("sr3e", VIEW_FLAG);
        if (run.status === "completed" && readMoveRequest(actor)?.runId === run.id) {
            await clearMatrixMove(actor);
        }
    }
}

type MatrixLoginFlag = {
    runId: string;
    actorId: string;
    hostId: string;
    nodeId?: string;
    fromHostId?: string;
    deckId: string;
    targetNumber: number;
};

type MatrixHostSearchFlag = {
    runId: string;
    actorId: string;
    fromHostId: string;
    targetNumber: number;
};

type MatrixLoginChatMessage = {
    id?: string;
    timestamp?: number;
    getFlag?: (scope: string, key: string) => unknown;
    speaker?: { actor?: string };
    author?: { id?: string; isGM?: boolean };
    user?: { id?: string; isGM?: boolean };
};

function predatesReset(message: MatrixLoginChatMessage, run: MatrixRun): boolean {
    return run.resetAt !== undefined
        && (typeof message.timestamp !== "number" || message.timestamp < run.resetAt);
}

export async function resetMatrixRunAndPublish(runId: string): Promise<void> {
    if (!(game.user as { isGM?: boolean } | null)?.isGM) throw new Error("Only the GM may reset a Matrix run.");
    await serializeByKey(`matrix-login-run:${runId}`, async () => {
        const record = listMatrixRuns().find((candidate) => candidate.data.id === runId);
        if (!record) throw new Error("The Matrix run no longer exists.");
        const nextRun = resetMatrixRun(record.data);
        const hosts = listMatrixHosts().map((entry) => entry.data);
        for (const actorId of nextRun.navigation?.participantActorIds ?? []) {
            const actor = game.actors?.get(actorId);
            if (!actor) throw new Error(`Matrix participant ${actorId} no longer exists.`);
            if (readMoveRequest(actor)?.runId === runId) await clearMatrixMove(actor);
        }
        await updateMatrixRunDocument(record.document, nextRun);
        const visibleNodeKeys = new Set(buildMatrixMap(nextRun, hosts).nodes.map((node) => node.key));
        await hideResetMatrixTokens(runId, visibleNodeKeys);
        await publishPlayerViews(nextRun, hosts);
        await syncConfiguredMatrixMaps(nextRun, hosts);
    });
}

export async function applySuccessfulMatrixLogin(message: MatrixLoginChatMessage): Promise<void> {
    const user = game.user as { id: string; isGM: boolean } | null;
    if (!user?.isGM || game.users?.activeGM?.id !== user.id) return;
    const value = message.getFlag?.("sr3e", "matrixLogin") as Partial<MatrixLoginFlag> | undefined;
    const targetNumber = value?.targetNumber;
    if (!value || typeof value.runId !== "string" || typeof value.actorId !== "string"
        || typeof value.hostId !== "string"
        || !((typeof value.nodeId === "string" && value.nodeId && value.fromHostId === undefined)
            || (typeof value.fromHostId === "string" && value.fromHostId && value.nodeId === undefined))
        || typeof value.deckId !== "string" || !value.deckId || !message.id
        || typeof targetNumber !== "number" || !Number.isInteger(targetNumber) || targetNumber < 2
        || message.speaker?.actor !== value.actorId) return;
    const reroll = message.getFlag?.("sr3e", "reroll") as {
        actorId?: string;
        results?: Array<{ result: number; bought?: boolean }>;
    } | undefined;
    if (reroll?.actorId !== value.actorId || !Array.isArray(reroll.results)) return;
    const successes = reroll.results.filter((die) => die.bought || die.result >= targetNumber).length;
    const actor = game.actors?.get(value.actorId);
    if (!actor) throw new Error(`Matrix login actor ${value.actorId} no longer exists.`);
    const author = message.author ?? message.user;
    if (!author || (!author.isGM && !actor.testUserPermission(author as User, "OWNER"))) return;

    const eventId = `matrix-login:${message.id}`;
    await serializeByKey(`matrix-login-run:${value.runId}`, async () => {
        const record = listMatrixRuns().find((candidate) => candidate.data.id === value.runId);
        if (!record || record.data.status !== "active" || predatesReset(message, record.data)) return;
        const view = readPlayerView(actor);
        if (!view || view.runId !== value.runId) return;
        const hosts = listMatrixHosts().map((entry) => entry.data);
        const host = hosts.find((entry) => entry.id === value.hostId);
        if (!host) throw new Error("The Matrix login host no longer exists.");
        const existingEvent = record.data.events.find((event) => event.id === eventId);
        let nextRun: MatrixRun;
        if (existingEvent) {
            nextRun = value.fromHostId
                ? updateHostTransitionAfterReroll(record.data, hosts, {
                    eventId, actorId: value.actorId!, hostId: value.hostId!, fromHostId: value.fromHostId, deckerSuccesses: successes,
                })
                : updateDirectHostLoginAfterReroll(record.data, hosts, {
                    eventId, actorId: value.actorId!, hostId: value.hostId!, nodeId: value.nodeId!, deckerSuccesses: successes,
                });
        } else {
            if (value.fromHostId) {
                approveMove(record.data, hosts, value.actorId!, {
                    id: eventId, runId: value.runId!, from: value.fromHostId, to: value.hostId!,
                });
            } else {
                if (record.data.navigation?.locations[value.actorId!]) {
                    throw new Error("This character is already logged in to the Matrix run.");
                }
                if (!view.nodes?.some((node) =>
                    node.hostId === value.hostId && node.nodeId === value.nodeId && isDirectHostEntry(node))) {
                    throw new Error("The selected Matrix Jackpoint is no longer visible.");
                }
            }
            const deck = actor.items.get(value.deckId!);
            if (!deck || deck.type !== "cyberdeck" || !(deck.system as { jackedIn?: boolean }).jackedIn) {
                throw new Error("The cyberdeck used for the Matrix login is no longer connected.");
            }
            const detection = Math.max(2, deckDetectionFactor(deck, actor.items));
            if (!Number.isInteger(detection)) throw new Error("Invalid cyberdeck detection factor.");
            const roll = await SR3ERoll.build(host.ratings.securityValue.value, detection).evaluate();
            const systemSuccesses = roll.countSuccesses();
            if (systemSuccesses === null) throw new Error("The Matrix security test has no target number.");
            const base = {
                eventId, actorId: value.actorId!, actorName: actor.name, hostId: value.hostId!,
                deckerSuccesses: successes, systemSuccesses,
            };
            nextRun = value.fromHostId
                ? resolveHostTransition(record.data, hosts, { ...base, fromHostId: value.fromHostId }).run
                : resolveDirectHostLogin(record.data, hosts, { ...base, nodeId: value.nodeId! }).run;
            await updateMatrixRunDocument(record.document, nextRun);
            await roll.toMessage({
                flavor: game.i18n.localize("sr3e.deckConsole.securityRoll"),
                whisper: ChatMessage.getWhisperRecipients("GM").map((recipient) =>
                    (recipient as { id: string }).id),
            });
        }
        if (existingEvent && nextRun !== record.data) await updateMatrixRunDocument(record.document, nextRun);
        await publishPlayerViews(nextRun, hosts);
        await syncConfiguredMatrixMaps(nextRun, hosts);
        if (nextRun.navigation?.locations[value.actorId!] === value.hostId) {
            const request = readMoveRequest(actor);
            if (value.fromHostId && request?.runId === value.runId
                && request.from === value.fromHostId && request.to === value.hostId) {
                await clearMatrixMove(actor);
            }
            await moveMatrixPersona(value.runId!, value.actorId!, value.hostId!);
        }
    });
}

export async function applySuccessfulMatrixHostSearch(message: MatrixLoginChatMessage): Promise<void> {
    const user = game.user as { id: string; isGM: boolean } | null;
    if (!user?.isGM || game.users?.activeGM?.id !== user.id) return;
    const value = message.getFlag?.("sr3e", "matrixHostSearch") as Partial<MatrixHostSearchFlag> | undefined;
    const targetNumber = value?.targetNumber;
    if (!value || typeof value.runId !== "string" || typeof value.actorId !== "string"
        || typeof value.fromHostId !== "string" || !value.fromHostId || !message.id
        || typeof targetNumber !== "number" || !Number.isInteger(targetNumber) || targetNumber < 2
        || message.speaker?.actor !== value.actorId) return;
    const runId = value.runId;
    const actorId = value.actorId;
    const fromHostId = value.fromHostId;
    const reroll = message.getFlag?.("sr3e", "reroll") as {
        actorId?: string;
        results?: Array<{ result: number; bought?: boolean }>;
    } | undefined;
    if (reroll?.actorId !== value.actorId || !Array.isArray(reroll.results)) return;
    const successes = reroll.results.filter((die) => die.bought || die.result >= targetNumber).length;
    if (!successes || promptedHostSearchMessages.has(message.id)) return;
    const actor = game.actors?.get(actorId);
    if (!actor) throw new Error(`Matrix host search actor ${actorId} no longer exists.`);
    const author = message.author ?? message.user;
    if (!author || (!author.isGM && !actor.testUserPermission(author as User, "OWNER"))) return;
    promptedHostSearchMessages.add(message.id);

    const record = listMatrixRuns().find((candidate) => candidate.data.id === runId);
    const navigation = record?.data.navigation;
    if (!record || record.data.status !== "active" || predatesReset(message, record.data) || !navigation
        || navigation.locations[actorId] !== fromHostId) return;
    const hosts = listMatrixHosts().map((entry) => entry.data);
    const source = hosts.find((host) => host.id === fromHostId);
    if (!source || !record.data.hostIds.includes(source.id)) return;
    const knownHosts = new Set(navigation.knownHostIds);
    const candidates = source.linkedHostIds
        .filter((hostId) => record.data.hostIds.includes(hostId) && !knownHosts.has(hostId))
        .map((hostId) => hosts.find((host) => host.id === hostId))
        .filter((host): host is MatrixHost => Boolean(host));
    if (!candidates.length) {
        ui.notifications.info(game.i18n.localize("sr3e.deckConsole.hostSearchNoCandidates"));
        return;
    }

    const dialog = foundry.applications.api.DialogV2 as unknown as {
        input(config: { window: { title: string }; content: string }): Promise<Record<string, unknown> | null>;
    };
    const prompt = game.i18n.localize("sr3e.deckConsole.hostSearchPrompt");
    const options = candidates.map((host) =>
        `<option value="${escapeHtml(host.id)}">${escapeHtml(host.name)}</option>`,
    ).join("");
    const answer = await dialog.input({
        window: { title: game.i18n.localize("sr3e.deckConsole.hostSearchTitle") },
        content: `<label>${escapeHtml(prompt)}<select name="hostId">${options}</select></label>`,
    });
    if (!answer || typeof answer.hostId !== "string") return;
    const targetHostId = answer.hostId;

    await serializeByKey(`matrix-login-run:${runId}`, async () => {
        const latest = listMatrixRuns().find((candidate) => candidate.data.id === runId);
        const latestNavigation = latest?.data.navigation;
        if (!latest || latest.data.status !== "active" || predatesReset(message, latest.data) || !latestNavigation
            || latestNavigation.locations[actorId] !== fromHostId) return;
        const latestHosts = listMatrixHosts().map((entry) => entry.data);
        const latestSource = latestHosts.find((host) => host.id === fromHostId);
        const target = latestHosts.find((host) => host.id === targetHostId);
        if (!target || !latest.data.hostIds.includes(targetHostId)
            || !latestSource?.linkedHostIds.includes(targetHostId)
            || latestNavigation.knownHostIds.includes(targetHostId)) {
            throw new Error("The selected connected host is no longer available to reveal.");
        }
        const nextRun = revealLink(
            revealHost(latest.data, targetHostId), latestHosts, fromHostId, targetHostId,
        );
        await updateMatrixRunDocument(latest.document, nextRun);
        await publishPlayerViews(nextRun, latestHosts);
        await syncConfiguredMatrixMaps(nextRun, latestHosts);
        ui.notifications.info(game.i18n.localize("sr3e.deckConsole.hostSearchRevealed") + `: ${target.name}`);
    });
}

export async function applyMatrixResourceSearch(message: MatrixLoginChatMessage): Promise<void> {
    const user = game.user as { id: string; isGM: boolean } | null;
    if (!user?.isGM || game.users?.activeGM?.id !== user.id) return;
    const value = message.getFlag?.("sr3e", "matrixResourceSearch") as {
        runId?: unknown; actorId?: unknown; hostId?: unknown; deckId?: unknown;
        category?: unknown; query?: unknown; targetNumber?: unknown;
    } | undefined;
    if (!value || typeof value.runId !== "string" || !value.runId
        || typeof value.actorId !== "string" || !value.actorId
        || typeof value.hostId !== "string" || !value.hostId
        || typeof value.deckId !== "string" || !value.deckId
        || (value.category !== "file" && value.category !== "device")
        || typeof value.query !== "string" || !value.query.trim() || value.query.length > 160
        || typeof value.targetNumber !== "number" || !Number.isInteger(value.targetNumber) || value.targetNumber < 2
        || !message.id || message.speaker?.actor !== value.actorId) return;
    const { runId, actorId, hostId, deckId, targetNumber } = value;
    const search: ResourceSearch = { category: value.category, query: value.query.trim() };
    const reroll = message.getFlag?.("sr3e", "reroll") as {
        actorId?: string; results?: Array<{ result: number; bought?: boolean }>;
    } | undefined;
    if (reroll?.actorId !== actorId || !Array.isArray(reroll.results)) return;
    const successes = reroll.results.filter((die) => die.bought || die.result >= targetNumber).length;
    const actor = game.actors?.get(actorId);
    if (!actor) throw new Error(`Matrix search actor ${actorId} no longer exists.`);
    const author = message.author ?? message.user;
    if (!author || (!author.isGM && !actor.testUserPermission(author as User, "OWNER"))) return;

    const eventId = `matrix-resource-search:${message.id}`;
    const promptId = `${eventId}:${successes}`;
    let progress = 0;
    let updated = false;
    await serializeByKey(`matrix-login-run:${runId}`, async () => {
        const record = listMatrixRuns().find((candidate) => candidate.data.id === runId);
        if (!record || record.data.status !== "active" || predatesReset(message, record.data)
            || record.data.navigation?.locations[actorId] !== hostId) return;
        const view = readPlayerView(actor);
        if (!view || view.runId !== runId || view.currentHostId !== hostId) return;
        const hosts = listMatrixHosts().map((entry) => entry.data);
        const host = hosts.find((entry) => entry.id === hostId);
        if (!host || !record.data.hostIds.includes(hostId)) throw new Error("The Matrix search host no longer exists.");
        const existing = record.data.events.find((event) => event.id === eventId);
        let nextRun = record.data;
        if (existing) {
            const note = resourceSearchNote(existing.gmNote);
            if (existing.accountKey !== actorId || existing.hostId !== hostId
                || existing.matrixAction !== RESOURCE_SEARCH_ACTION || note?.category !== search.category
                || note.query !== search.query) throw new Error("The recorded Matrix search does not match the roll.");
            if (note.closed) return;
            const eventIndex = record.data.events.indexOf(existing);
            if (record.data.events.slice(eventIndex + 1).some((event) =>
                matchesSearch(event, actorId, hostId, search) && resourceSearchNote(event.gmNote)?.closed)) return;
            const result = `${successes} / ${existing.securityImpact}`;
            if (existing.result !== result) {
                nextRun = { ...nextRun, events: nextRun.events.map((event) =>
                    event.id === eventId ? { ...event, result } : event) };
                await updateMatrixRunDocument(record.document, nextRun);
                updated = true;
            }
        } else {
            const deck = actor.items.get(deckId);
            if (!deck || deck.type !== "cyberdeck" || !(deck.system as { jackedIn?: boolean }).jackedIn) {
                throw new Error("The cyberdeck used for the Matrix search is no longer connected.");
            }
            const detection = Math.max(2, deckDetectionFactor(deck, actor.items));
            if (!Number.isInteger(detection)) throw new Error("Invalid cyberdeck detection factor.");
            const roll = await SR3ERoll.build(host.ratings.securityValue.value, detection).evaluate();
            const systemSuccesses = roll.countSuccesses();
            if (systemSuccesses === null) throw new Error("The Matrix security test has no target number.");
            nextRun = recordMatrixSecurityEvent(nextRun, host, {
                id: eventId, round: "", accountKey: actorId, userName: actor.name,
                matrixAction: RESOURCE_SEARCH_ACTION, result: `${successes} / ${systemSuccesses}`,
                securityImpact: systemSuccesses, reaction: "", icId: "", gmNote: JSON.stringify(search),
            }).run;
            await updateMatrixRunDocument(record.document, nextRun);
            updated = true;
            await roll.toMessage({
                flavor: game.i18n.localize("sr3e.deckConsole.securityRoll"),
                whisper: ChatMessage.getWhisperRecipients("GM").map((recipient) => (recipient as { id: string }).id),
            });
            await publishPlayerViews(nextRun, hosts);
            await syncConfiguredMatrixMaps(nextRun, hosts);
        }
        progress = searchProgress(nextRun, actorId, hostId, search);
    });
    if (progress < 3) {
        if (updated) {
            const content = `${escapeHtml(search.query)}: ${escapeHtml(game.i18n.localize("sr3e.deckConsole.resourceSearchOngoing"))}`;
            await (ChatMessage as unknown as { create(data: { content: string }): Promise<unknown> }).create({ content });
        }
        return;
    }
    if (resourceSearchPrompts.has(promptId)) return;
    resourceSearchPrompts.add(promptId);

    await serializeByKey(`matrix-resource-prompt:${JSON.stringify([runId, actorId, hostId, search.category, search.query.toLocaleLowerCase()])}`, async () => {
    const record = listMatrixRuns().find((candidate) => candidate.data.id === runId);
    const host = listMatrixHosts().map((entry) => entry.data).find((entry) => entry.id === hostId);
    if (!record || !host || record.data.navigation?.locations[actorId] !== hostId) return;
    progress = searchProgress(record.data, actorId, hostId, search);
    if (progress < 3) return;
    const threshold = search.category === "file" ? 5 : 3;
    const candidates = progress >= threshold ? host.networkNodes.filter((node) =>
        search.category === "file" ? node.kind === "file" || node.kind === "database" : node.kind === "device") : [];
    const text = (key: string) => game.i18n.localize(`sr3e.deckConsole.${key}`);
    const options = candidates.map((node) =>
        `<option value="node:${escapeHtml(node.id)}">${escapeHtml(node.name)}</option>`).join("");
    const dialog = foundry.applications.api.DialogV2 as unknown as {
        input(config: { window: { title: string }; content: string }): Promise<Record<string, unknown> | null>;
    };
    const answer = await dialog.input({
        window: { title: text("resourceSearchTitle") },
        content: `<p>${escapeHtml(actor.name)}: ${escapeHtml(search.query)} (${progress})</p>`
            + `<label>${escapeHtml(text("resourceSearchDecision"))}<select name="result">`
            + `<option value="">${escapeHtml(text("resourceSearchContinue"))}</option>`
            + `<option value="__none__">${escapeHtml(text("resourceSearchNone"))}</option>${options}</select></label>`,
    });
    if (!answer || typeof answer.result !== "string" || answer.result === "") {
        const content = `${escapeHtml(search.query)}: ${escapeHtml(text("resourceSearchOngoing"))}`;
        await (ChatMessage as unknown as { create(data: { content: string }): Promise<unknown> }).create({ content });
        return;
    }
    const result = answer.result;
    await serializeByKey(`matrix-login-run:${runId}`, async () => {
        const latest = listMatrixRuns().find((candidate) => candidate.data.id === runId);
        if (!latest || latest.data.status !== "active" || predatesReset(message, latest.data)
            || latest.data.navigation?.locations[actorId] !== hostId) return;
        const latestHosts = listMatrixHosts().map((entry) => entry.data);
        const latestHost = latestHosts.find((entry) => entry.id === hostId);
        const event = latest.data.events.find((entry) => entry.id === eventId);
        const note = event && resourceSearchNote(event.gmNote);
        if (!latestHost || !event || !note || note.closed) return;
        if (searchProgress(latest.data, actorId, hostId, search) < (result === "__none__" ? 3 : threshold)) return;
        let nextRun = latest.data;
        let resultText = text("resourceSearchNothingFound");
        if (result !== "__none__") {
            const nodeId = result.startsWith("node:") ? result.slice(5) : "";
            const node = latestHost.networkNodes.find((entry) => entry.id === nodeId);
            if (!node || !candidates.some((entry) => entry.id === nodeId)) {
                throw new Error("The selected Matrix search result is no longer available.");
            }
            nextRun = revealNetworkNode(nextRun, latestHosts, { hostId, nodeId: node.id });
            resultText = `${text("resourceSearchFound")}: ${node.name}`;
        }
        const lastEvent = [...nextRun.events].reverse().find((entry) => matchesSearch(entry, actorId, hostId, search));
        if (!lastEvent) throw new Error("The Matrix search history no longer exists.");
        const lastNote = resourceSearchNote(lastEvent.gmNote);
        if (!lastNote) throw new Error("Invalid recorded Matrix search.");
        nextRun = { ...nextRun, events: nextRun.events.map((entry) =>
            entry.id === lastEvent.id ? { ...entry, gmNote: JSON.stringify({ ...lastNote, closed: true }) } : entry) };
        await updateMatrixRunDocument(latest.document, nextRun);
        await publishPlayerViews(nextRun, latestHosts);
        await syncConfiguredMatrixMaps(nextRun, latestHosts);
        await (ChatMessage as unknown as { create(data: { content: string }): Promise<unknown> })
            .create({ content: `${escapeHtml(search.query)}: ${escapeHtml(resultText)}` });
    });
    });
}

export function registerMatrixLoginHook(): void {
    const handleLoginMessage = (message: MatrixLoginChatMessage) => {
        void applySuccessfulMatrixLogin(message).catch((error) => {
            console.error("SR3E | Could not set the Matrix entry host after login", error);
            ui.notifications.error(error instanceof Error ? error.message : String(error));
        });
        void applySuccessfulMatrixHostSearch(message).catch((error) => {
            console.error("SR3E | Could not reveal a Matrix host found by Index search", error);
            ui.notifications.error(error instanceof Error ? error.message : String(error));
        });
        void applyMatrixResourceSearch(message).catch((error) => {
            console.error("SR3E | Could not resolve a Matrix resource search", error);
            ui.notifications.error(error instanceof Error ? error.message : String(error));
        });
    };
    Hooks.on("createChatMessage", handleLoginMessage);
    Hooks.on("updateChatMessage", handleLoginMessage);
}

export async function requestMatrixMove(actor: Actor, view: MatrixPlayerView, targetId: string): Promise<void> {
    if (readMoveRequest(actor)) throw new Error("A Matrix move request is already pending.");
    if (!reachableHosts(view).some((host) => host.id === targetId)) throw new Error("The selected host is not reachable.");
    await actor.setFlag("sr3e", REQUEST_FLAG, {
        id: foundry.utils.randomID(), runId: view.runId, from: view.currentHostId, to: targetId,
    } satisfies MatrixMoveRequest);
}

export async function clearMatrixMove(actor: Actor): Promise<void> {
    await actor.unsetFlag("sr3e", REQUEST_FLAG);
}

export function targetedMatrixSelection(runId: string): MatrixTargetSelection | null {
    const user = game.user as { targets?: Iterable<{ document: { getFlag: (scope: string, key: string) => unknown } }> } | null;
    const targets = Array.from(user?.targets ?? []);
    const matrixTargets: MatrixTargetSelection[] = [];
    for (const token of targets) {
        const host = token.document.getFlag("sr3e", "matrixHostToken") as { runId?: string; hostId?: string } | undefined;
        if (host?.runId === runId && typeof host.hostId === "string") {
            matrixTargets.push({ kind: "host", hostId: host.hostId });
            continue;
        }
        const node = token.document.getFlag("sr3e", "matrixMapNode") as { runId?: string; key?: string } | undefined;
        if (node?.runId !== runId || typeof node.key !== "string" || !node.key.startsWith("node:")) continue;
        const reference: unknown = JSON.parse(node.key.slice("node:".length));
        if (!Array.isArray(reference) || reference.length !== 2
            || typeof reference[0] !== "string" || !reference[0]
            || typeof reference[1] !== "string" || !reference[1]) {
            throw new Error("Invalid targeted Matrix resource.");
        }
        matrixTargets.push({ kind: "node", hostId: reference[0], nodeId: reference[1] });
    }
    if (matrixTargets.length > 1) throw new Error("Target only one Matrix host or resource.");
    return matrixTargets[0] ?? null;
}

export function targetedMatrixHost(runId: string): string | null {
    const target = targetedMatrixSelection(runId);
    return target?.kind === "host" ? target.hostId : null;
}
