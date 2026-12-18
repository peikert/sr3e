import {
    applyConfirmedTriggers,
    applySecurityImpact,
    confirmPendingReaction,
    recalculateAutomaticRatings,
    rollMatrixRatings,
} from "./matrixRules";
import type {
    MatrixHost,
    MatrixHostRunState,
    MatrixAlarmState,
    MatrixGrid,
    MatrixNetworkNode,
    MatrixReactionMode,
    MatrixRun,
    MatrixSecurityEvent,
    MatrixSecurityProfile,
} from "./matrixTypes";

export function createMatrixHost(
    id: string,
    name: string,
    entryClass: MatrixHost["entryClass"],
    securityCode: MatrixHost["securityCode"],
    rollDie?: (sides: number) => number,
): MatrixHost {
    const trimmedName = name.trim();
    if (!id.trim()) throw new Error("A host ID is required.");
    if (!trimmedName) throw new Error("A host name is required.");

    return {
        id,
        name: trimmedName,
        gridId: "",
        description: "",
        operator: "",
        location: "",
        purpose: "",
        gmNotes: "",
        entryClass,
        securityCode,
        ratings: rollMatrixRatings(entryClass, rollDie),
        linkedHostIds: [],
        networkNodes: [],
        networkConnections: [],
        ic: [],
        triggers: [],
        profileId: "",
        updatedAt: Date.now(),
    };
}

export function createMatrixHostRunState(): MatrixHostRunState {
    return {
        alarmState: "none",
        subsystemBonus: 0,
        accounts: {},
        activeIcIds: [],
        pendingReactions: [],
    };
}

export function createMatrixGrid(id: string, name: string): MatrixGrid {
    const trimmedName = name.trim();
    if (!id.trim()) throw new Error("A grid ID is required.");
    if (!trimmedName) throw new Error("A grid name is required.");
    return { id, name: trimmedName };
}

export function createMatrixRun(
    id: string,
    name: string,
    hostIds: string[],
    reactionMode: MatrixReactionMode = "manual",
): MatrixRun {
    const trimmedName = name.trim();
    const uniqueHostIds = [...new Set(hostIds)];
    if (!id.trim()) throw new Error("A run ID is required.");
    if (!trimmedName) throw new Error("A run name is required.");
    if (uniqueHostIds.length === 0) throw new Error("A Matrix run must include at least one host.");
    const currentHostId = uniqueHostIds[0];
    if (!currentHostId) throw new Error("A Matrix run must include at least one host.");

    return {
        id,
        name: trimmedName,
        status: "active",
        hostIds: uniqueHostIds,
        currentHostId,
        reactionMode,
        hostStates: Object.fromEntries(uniqueHostIds.map((hostId) => [hostId, createMatrixHostRunState()])),
        gridAccounts: {},
        events: [],
        startedAt: Date.now(),
    };
}

export function createMatrixRunDraft(
    id: string,
    name: string,
    reactionMode: MatrixReactionMode = "manual",
): MatrixRun {
    const trimmedName = name.trim();
    if (!id.trim()) throw new Error("A run ID is required.");
    if (!trimmedName) throw new Error("A run name is required.");

    return {
        id,
        name: trimmedName,
        status: "draft",
        hostIds: [],
        currentHostId: "",
        reactionMode,
        hostStates: {},
        gridAccounts: {},
        events: [],
    };
}

export function setMatrixRunHosts(run: MatrixRun, hostIds: string[]): MatrixRun {
    if (run.status !== "draft") throw new Error("Hosts can only be changed on a Matrix run draft.");
    const uniqueHostIds = [...new Set(hostIds)];
    if (uniqueHostIds.some((hostId) => !hostId.trim())) throw new Error("Host IDs are required.");
    return { ...run, hostIds: uniqueHostIds };
}

export function startMatrixRun(run: MatrixRun, startedAt = Date.now()): MatrixRun {
    if (run.status !== "draft") throw new Error("Only a Matrix run draft can be started.");
    if (run.hostIds.length === 0) throw new Error("A Matrix run must include at least one host before it can start.");
    const currentHostId = run.hostIds[0];
    if (!currentHostId) throw new Error("A Matrix run must include at least one host before it can start.");

    return {
        ...run,
        status: "active",
        currentHostId,
        hostStates: Object.fromEntries(run.hostIds.map((hostId) => [hostId, createMatrixHostRunState()])),
        startedAt,
    };
}

export function createMatrixSecurityProfile(id: string, name: string, description = ""): MatrixSecurityProfile {
    const trimmedName = name.trim();
    if (!id.trim()) throw new Error("A security profile ID is required.");
    if (!trimmedName) throw new Error("A security profile name is required.");
    return {
        id,
        name: trimmedName,
        description,
        triggers: [],
        ic: [],
    };
}

export function applyMatrixSecurityProfile(host: MatrixHost, profile: MatrixSecurityProfile): MatrixHost {
    const entryClass = profile.entryClass ?? host.entryClass;
    return {
        ...host,
        securityCode: profile.securityCode ?? host.securityCode,
        entryClass,
        ratings: recalculateAutomaticRatings(entryClass, host.ratings),
        triggers: cloneMatrixData(profile.triggers),
        ic: cloneMatrixData(profile.ic),
        profileId: profile.id,
        updatedAt: Date.now(),
    };
}

export type MatrixEventInput = {
    id: string;
    timestamp?: number;
    round: string;
    accountKey: string;
    userName: string;
    matrixAction: string;
    result: string;
    securityImpact: number;
    reaction: string;
    icId: string;
    gmNote: string;
};

export function recordMatrixSecurityEvent(
    run: MatrixRun,
    host: MatrixHost,
    input: MatrixEventInput,
): { run: MatrixRun; event: MatrixSecurityEvent; triggeredThresholds: number[] } {
    if (run.status !== "active") throw new Error("Cannot add events to a completed Matrix run.");
    if (!run.hostIds.includes(host.id)) throw new Error(`Host ${host.id} is not part of run ${run.id}.`);
    const currentHostState = run.hostStates[host.id];
    if (!currentHostState) throw new Error(`Run ${run.id} has no state for host ${host.id}.`);
    const impact = input.securityImpact;
    if (!Number.isInteger(impact) || impact < 0) {
        throw new RangeError("Security impact must be a non-negative integer. Use a GM reset action to lower an account.");
    }

    const gridId = host.gridId?.trim();
    const accountState = gridId ? run.gridAccounts?.[gridId] ?? {} : currentHostState.accounts;
    const applied = applySecurityImpact(
        host,
        { ...currentHostState, accounts: accountState },
        input.accountKey,
        impact,
        run.reactionMode,
    );
    const event: MatrixSecurityEvent = {
        id: input.id,
        timestamp: input.timestamp ?? Date.now(),
        round: input.round,
        hostId: host.id,
        accountKey: input.accountKey,
        userName: input.userName,
        matrixAction: input.matrixAction,
        result: input.result,
        securityImpact: impact,
        reaction: input.reaction,
        icId: input.icId,
        alarmStateAfter: applied.state.alarmState,
        gmNote: input.gmNote,
    };

    return {
        run: {
            ...run,
            hostStates: {
                ...run.hostStates,
                [host.id]: gridId ? { ...applied.state, accounts: currentHostState.accounts } : applied.state,
            },
            ...(gridId
                ? { gridAccounts: { ...run.gridAccounts, [gridId]: applied.state.accounts } }
                : {}),
            events: [...run.events, event],
        },
        event,
        triggeredThresholds: applied.triggered.map((trigger) => trigger.threshold),
    };
}

export function confirmMatrixSecurityReaction(
    run: MatrixRun,
    host: MatrixHost,
    accountKey: string,
    triggerId: string,
    eventId: string,
): MatrixRun {
    if (run.status !== "active") throw new Error("Cannot change a completed Matrix run.");
    if (!run.hostIds.includes(host.id)) throw new Error(`Host ${host.id} is not part of run ${run.id}.`);
    const state = run.hostStates[host.id];
    if (!state) throw new Error(`Run ${run.id} has no state for host ${host.id}.`);
    const trigger = host.triggers.find((candidate) => candidate.id === triggerId);
    if (!trigger) throw new Error(`Unknown security trigger ${triggerId}.`);
    const nextState = confirmPendingReaction(host, state, accountKey, triggerId);
    const triggeringEvent = [...run.events].reverse().find(
        (event) => event.hostId === host.id && event.accountKey === accountKey,
    );
    const event: MatrixSecurityEvent = {
        id: eventId,
        timestamp: Date.now(),
        round: triggeringEvent?.round ?? "",
        hostId: host.id,
        accountKey,
        userName: triggeringEvent?.userName ?? accountKey,
        matrixAction: "Confirm security reaction",
        result: trigger.description || `Trigger ${trigger.threshold}`,
        securityImpact: 0,
        reaction: "Confirmed by GM",
        icId: trigger.activateIcIds[0] ?? "",
        alarmStateAfter: nextState.alarmState,
        gmNote: "",
    };
    return {
        ...run,
        hostStates: { ...run.hostStates, [host.id]: nextState },
        events: [...run.events, event],
    };
}

export function addNetworkNode(host: MatrixHost, node: MatrixNetworkNode): MatrixHost {
    if (!node.id.trim() || !node.name.trim()) throw new Error("Network nodes need an ID and a name.");
    if (host.networkNodes.some((existing) => existing.id === node.id)) {
        throw new Error(`Network node ID ${node.id} is already in use.`);
    }
    return { ...host, networkNodes: [...host.networkNodes, node], updatedAt: Date.now() };
}

export function linkMatrixHosts(host: MatrixHost, linkedHostId: string): MatrixHost {
    if (!linkedHostId || linkedHostId === host.id) throw new Error("Choose a different host to connect.");
    if (host.linkedHostIds.includes(linkedHostId)) throw new Error("These hosts are already connected.");
    return {
        ...host,
        linkedHostIds: [...host.linkedHostIds, linkedHostId],
        updatedAt: Date.now(),
    };
}

export function unlinkMatrixHost(host: MatrixHost, linkedHostId: string): MatrixHost {
    return {
        ...host,
        linkedHostIds: host.linkedHostIds.filter((id) => id !== linkedHostId),
        updatedAt: Date.now(),
    };
}

export function removeNetworkNode(host: MatrixHost, nodeId: string): MatrixHost {
    if (!host.networkNodes.some((node) => node.id === nodeId)) {
        throw new Error(`Network node ${nodeId} does not exist.`);
    }
    const networkNodes = host.networkNodes
        .filter((node) => node.id !== nodeId)
        .map((node) => node.fileLinkTarget?.hostId === host.id && node.fileLinkTarget.nodeId === nodeId
            ? { ...node, fileLinkTarget: undefined }
            : node);
    return {
        ...host,
        networkNodes,
        networkConnections: host.networkConnections.filter(
            (connection) => connection.fromNodeId !== nodeId && connection.toNodeId !== nodeId,
        ),
        updatedAt: Date.now(),
    };
}

export function setCurrentMatrixHost(run: MatrixRun, hostId: string): MatrixRun {
    if (!run.hostIds.includes(hostId)) throw new Error(`Host ${hostId} is not part of run ${run.id}.`);
    return { ...run, currentHostId: hostId };
}

export function setMatrixReactionMode(run: MatrixRun, reactionMode: MatrixReactionMode): MatrixRun {
    return { ...run, reactionMode };
}

export function completeMatrixRun(run: MatrixRun, completedAt = Date.now()): MatrixRun {
    if (run.status === "completed") return run;
    if (run.status !== "active") throw new Error("Only an active Matrix run can be completed.");
    return { ...run, status: "completed", completedAt };
}

export function resetMatrixRun(run: MatrixRun, resetAt = Date.now()): MatrixRun {
    if (run.status !== "active") throw new Error("Only an active Matrix run can be reset.");
    if (!Number.isFinite(resetAt)) throw new Error("Invalid Matrix run reset time.");
    const navigation = run.navigation;
    const participants = [...new Set([
        ...(navigation?.participantActorIds ?? []),
        ...Object.keys(navigation?.locations ?? {}),
    ])];
    return {
        ...run,
        hostStates: Object.fromEntries(run.hostIds.map((hostId) => [hostId, createMatrixHostRunState()])),
        gridAccounts: {},
        events: [],
        resetAt,
        navigation: { knownHostIds: [], knownLinks: [], locations: {}, participantActorIds: participants },
    };
}

export function resetMatrixHostRunState(run: MatrixRun, hostId: string, eventId: string, gridId?: string): MatrixRun {
    if (run.status !== "active") throw new Error("Cannot change a completed Matrix run.");
    const state = run.hostStates[hostId];
    if (!state) throw new Error(`Run ${run.id} has no state for host ${hostId}.`);
    const accountState = gridId ? run.gridAccounts?.[gridId] ?? {} : state.accounts;
    const previousAccount = Object.values(accountState).reduce((total, account) => total + account, 0);
    const resetState: MatrixHostRunState = {
        alarmState: "none",
        subsystemBonus: 0,
        accounts: {},
        activeIcIds: [],
        pendingReactions: [],
    };
    const event: MatrixSecurityEvent = {
        id: eventId,
        timestamp: Date.now(),
        round: "",
        hostId,
        accountKey: "",
        userName: "",
        matrixAction: "Manual host security reset",
        result: "GM override",
        securityImpact: -previousAccount,
        reaction: "Alarm state, accounts, active IC, and pending reactions cleared by the GM.",
        icId: "",
        alarmStateAfter: "none",
        gmNote: "",
    };
    return {
        ...run,
        hostStates: { ...run.hostStates, [hostId]: resetState },
        ...(gridId ? { gridAccounts: { ...run.gridAccounts, [gridId]: {} } } : {}),
        events: [...run.events, event],
    };
}

export function setMatrixAlarmStateOverride(
    run: MatrixRun,
    hostId: string,
    alarmState: MatrixAlarmState,
    eventId: string,
): MatrixRun {
    if (run.status !== "active") throw new Error("Cannot change a completed Matrix run.");
    const state = run.hostStates[hostId];
    if (!state) throw new Error(`Run ${run.id} has no state for host ${hostId}.`);
    const event: MatrixSecurityEvent = {
        id: eventId,
        timestamp: Date.now(),
        round: "",
        hostId,
        accountKey: "",
        userName: "",
        matrixAction: "Manual alarm-state override",
        result: `Alarm state set to ${alarmState}.`,
        securityImpact: 0,
        reaction: "GM override",
        icId: "",
        alarmStateAfter: alarmState,
        gmNote: "",
    };
    return {
        ...run,
        hostStates: {
            ...run.hostStates,
            [hostId]: { ...state, alarmState, subsystemBonus: alarmState === "none" ? 0 : 2 },
        },
        events: [...run.events, event],
    };
}

export function setMatrixIcActive(
    run: MatrixRun,
    host: MatrixHost,
    icId: string,
    active: boolean,
    eventId: string,
): MatrixRun {
    if (run.status !== "active") throw new Error("Cannot change a completed Matrix run.");
    if (!run.hostIds.includes(host.id)) throw new Error(`Host ${host.id} is not part of run ${run.id}.`);
    const hostId = host.id;
    const state = run.hostStates[hostId];
    if (!state) throw new Error(`Run ${run.id} has no state for host ${hostId}.`);
    const ic = host.ic.find((candidate) => candidate.id === icId);
    if (!ic) throw new Error(`IC configuration ${icId} does not exist on host ${host.id}.`);
    const activeIcIds = active
        ? [...new Set([...state.activeIcIds, ic.id])]
        : state.activeIcIds.filter((id) => id !== ic.id);
    const event: MatrixSecurityEvent = {
        id: eventId,
        timestamp: Date.now(),
        round: "",
        hostId,
        accountKey: "",
        userName: "",
        matrixAction: active ? "Manual IC activation" : "Manual IC deactivation",
        result: active ? `${ic.name} ${ic.rating} activated.` : `${ic.name} ${ic.rating} deactivated.`,
        securityImpact: 0,
        reaction: "GM override",
        icId: ic.id,
        alarmStateAfter: state.alarmState,
        gmNote: "",
    };
    return {
        ...run,
        hostStates: { ...run.hostStates, [hostId]: { ...state, activeIcIds } },
        events: [...run.events, event],
    };
}

export function setMatrixAccountOverride(
    run: MatrixRun,
    hostId: string,
    accountKey: string,
    value: number,
    eventId: string,
    gridId?: string,
): MatrixRun {
    if (run.status !== "active") throw new Error("Cannot change a completed Matrix run.");
    const state = run.hostStates[hostId];
    if (!state) throw new Error(`Run ${run.id} has no state for host ${hostId}.`);
    if (!Number.isInteger(value) || value < 0) throw new RangeError("Security account must be a non-negative integer.");
    const accountState = gridId ? run.gridAccounts?.[gridId] ?? {} : state.accounts;
    if (!(accountKey in accountState)) throw new Error(`Unknown security account ${accountKey}.`);
    const previous = accountState[accountKey] ?? 0;
    const event: MatrixSecurityEvent = {
        id: eventId,
        timestamp: Date.now(),
        round: "",
        hostId,
        accountKey,
        userName: accountKey,
        matrixAction: "Manual security account override",
        result: `Account set to ${value}.`,
        securityImpact: value - previous,
        reaction: "GM override",
        icId: "",
        alarmStateAfter: state.alarmState,
        gmNote: "",
    };
    if (gridId) {
        return {
            ...run,
            gridAccounts: { ...run.gridAccounts, [gridId]: { ...accountState, [accountKey]: value } },
            events: [...run.events, event],
        };
    }
    return {
        ...run,
        hostStates: { ...run.hostStates, [hostId]: { ...state, accounts: { ...state.accounts, [accountKey]: value } } },
        events: [...run.events, event],
    };
}

export function matrixSecurityAccounts(run: MatrixRun, host: MatrixHost): Record<string, number> {
    const gridId = host.gridId?.trim();
    return gridId
        ? run.gridAccounts?.[gridId] ?? {}
        : run.hostStates[host.id]?.accounts ?? {};
}

export function ensureMatrixSecurityAccount(run: MatrixRun, host: MatrixHost, accountKey: string): MatrixRun {
    if (run.status !== "active" || !run.hostIds.includes(host.id)) {
        throw new Error("A security account can only be initialized on a host in an active run.");
    }
    if (!accountKey.trim()) throw new Error("A Matrix account key is required.");
    const accounts = matrixSecurityAccounts(run, host);
    if (Object.prototype.hasOwnProperty.call(accounts, accountKey)) return run;

    const gridId = host.gridId?.trim();
    if (gridId) {
        return {
            ...run,
            gridAccounts: { ...run.gridAccounts, [gridId]: { ...accounts, [accountKey]: 0 } },
        };
    }
    const state = run.hostStates[host.id];
    if (!state) throw new Error(`Run ${run.id} has no state for host ${host.id}.`);
    return {
        ...run,
        hostStates: {
            ...run.hostStates,
            [host.id]: { ...state, accounts: { ...state.accounts, [accountKey]: 0 } },
        },
    };
}

export function fireMatrixTrigger(run: MatrixRun, host: MatrixHost, triggerId: string, eventId: string): MatrixRun {
    if (run.status !== "active") throw new Error("Cannot change a completed Matrix run.");
    const state = run.hostStates[host.id];
    if (!run.hostIds.includes(host.id) || !state) throw new Error(`Host ${host.id} is not part of run ${run.id}.`);
    const trigger = host.triggers.find((candidate) => candidate.id === triggerId);
    if (!trigger) throw new Error(`Unknown security trigger ${triggerId}.`);
    const nextState = applyConfirmedTriggers(host, state, [{ accountKey: "", triggerId }]);
    const event: MatrixSecurityEvent = {
        id: eventId,
        timestamp: Date.now(),
        round: "",
        hostId: host.id,
        accountKey: "",
        userName: "",
        matrixAction: "Manual trigger activation",
        result: trigger.description || `Trigger ${trigger.threshold}`,
        securityImpact: 0,
        reaction: "GM override",
        icId: trigger.activateIcIds[0] ?? "",
        alarmStateAfter: nextState.alarmState,
        gmNote: "",
    };
    return {
        ...run,
        hostStates: { ...run.hostStates, [host.id]: nextState },
        events: [...run.events, event],
    };
}

export function cloneMatrixData<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}
