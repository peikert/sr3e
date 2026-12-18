import { MATRIX_SUBSYSTEMS, type MatrixHost, type MatrixNavigation, type MatrixRun, type MatrixSubsystem } from "./matrixTypes";
import { buildMatrixMap } from "./matrixMap";

export type MatrixPublicHost = {
    id: string;
    name: string;
    subsystems?: Partial<Record<MatrixSubsystem, number>>;
    subsystemBonus?: number;
};
export type MatrixTargetSelection =
    | { kind: "host"; hostId: string }
    | { kind: "node"; hostId: string; nodeId: string };
export type MatrixPublicNetworkNode = {
    hostId: string;
    nodeId: string;
    name: string;
    kind: string;
    directHostEntry?: boolean;
    hostName?: string;
    subsystems?: Partial<Record<MatrixSubsystem, number>>;
    subsystemBonus?: number;
};
export type MatrixPlayerView = {
    runId: string;
    runName: string;
    currentHostId: string;
    loggedIn?: boolean;
    hosts: MatrixPublicHost[];
    links: Array<{ from: string; to: string }>;
    nodes?: MatrixPublicNetworkNode[];
    selectedTarget?: MatrixTargetSelection | null;
};

export type MatrixMoveRequest = { runId: string; from: string; to: string; id: string };
export type MatrixNetworkNodeReference = { hostId: string; nodeId: string };

export function isDirectHostEntry(node: { kind: string; directHostEntry?: boolean }): boolean {
    return node.kind === "access" || (node.kind === "device" && node.directHostEntry === true);
}

function referenceKey(reference: MatrixNetworkNodeReference): string {
    return JSON.stringify([reference.hostId, reference.nodeId]);
}

export function isNetworkNodeKnown(
    run: MatrixRun,
    reference: MatrixNetworkNodeReference,
): boolean {
    return (run.navigation?.knownNetworkNodes ?? []).some((known) => referenceKey(known) === referenceKey(reference));
}

export function emptyNavigation(): MatrixNavigation {
    return { knownHostIds: [], knownLinks: [], locations: {}, participantActorIds: [] };
}

export function addRunParticipant(run: MatrixRun, actorId: string): MatrixRun {
    if (run.status !== "active" || !actorId) throw new Error("Choose a character in an active run.");
    const navigation = run.navigation ?? emptyNavigation();
    const participants = [...new Set([
        ...(navigation.participantActorIds ?? []),
        ...Object.keys(navigation.locations),
    ])];
    if (participants.includes(actorId)) throw new Error("This character is already in the Matrix run.");
    return {
        ...run,
        navigation: { ...navigation, participantActorIds: [...participants, actorId] },
    };
}

export function revealHost(run: MatrixRun, hostId: string): MatrixRun {
    if (run.status !== "active" || !run.hostIds.includes(hostId)) throw new Error("Host is not in this active run.");
    const navigation = run.navigation ?? emptyNavigation();
    return { ...run, navigation: { ...navigation, knownHostIds: [...new Set([...navigation.knownHostIds, hostId])] } };
}

export function revealLink(run: MatrixRun, hosts: MatrixHost[], from: string, to: string): MatrixRun {
    const navigation = run.navigation ?? emptyNavigation();
    if (run.status !== "active" || !navigation.knownHostIds.includes(from) || !navigation.knownHostIds.includes(to)) {
        throw new Error("Both hosts must be revealed in the active run.");
    }
    const fromHost = hosts.find((host) => host.id === from);
    if (!fromHost?.linkedHostIds.includes(to)) {
        throw new Error("The directed host connection does not exist.");
    }
    const bidirectional = hosts.find((host) => host.id === to)?.linkedHostIds.includes(from) ?? false;
    const links = bidirectional ? [{ from, to }, { from: to, to: from }] : [{ from, to }];
    const knownLinks = [...navigation.knownLinks];
    for (const link of links) {
        if (!knownLinks.some((known) => known.from === link.from && known.to === link.to)) knownLinks.push(link);
    }
    if (knownLinks.length === navigation.knownLinks.length) return run;
    return { ...run, navigation: { ...navigation, knownLinks } };
}

export function revealNetworkNode(
    run: MatrixRun,
    hosts: MatrixHost[],
    reference: MatrixNetworkNodeReference,
): MatrixRun {
    const navigation = run.navigation ?? emptyNavigation();
    const host = hosts.find((entry) => entry.id === reference.hostId);
    if (run.status !== "active" || !run.hostIds.includes(reference.hostId)
        || !host?.networkNodes.some((node) => node.id === reference.nodeId)) {
        throw new Error("The network resource is not part of this active run.");
    }
    if (isNetworkNodeKnown(run, reference)) return run;
    return {
        ...run,
        navigation: {
            ...navigation,
            knownNetworkNodes: [...(navigation.knownNetworkNodes ?? []), reference],
        },
    };
}

export function forgetNetworkNode(run: MatrixRun, reference: MatrixNetworkNodeReference): MatrixRun {
    const navigation = run.navigation;
    if (run.status !== "active" || !navigation || !isNetworkNodeKnown(run, reference)) {
        throw new Error("The resource is not known in this active Matrix run.");
    }
    const matches = (entry: MatrixNetworkNodeReference) => referenceKey(entry) === referenceKey(reference);
    return {
        ...run,
        navigation: {
            ...navigation,
            knownNetworkNodes: (navigation.knownNetworkNodes ?? []).filter((entry) => !matches(entry)),
            ...(navigation.readFiles ? { readFiles: navigation.readFiles.filter((entry) => !matches(entry)) } : {}),
        },
    };
}

export function readMatrixFile(
    run: MatrixRun,
    hosts: MatrixHost[],
    reference: MatrixNetworkNodeReference,
): MatrixRun {
    const navigation = run.navigation ?? emptyNavigation();
    const sourceHost = hosts.find((entry) => entry.id === reference.hostId);
    const source = sourceHost?.networkNodes.find((node) => node.id === reference.nodeId);
    if (run.status !== "active" || !run.hostIds.includes(reference.hostId)
        || source?.kind !== "file") {
        throw new Error("The selected file is not part of this active run.");
    }
    if (!isNetworkNodeKnown(run, reference)) {
        throw new Error("Find the file with an Index search before reading it.");
    }
    const readFiles = navigation.readFiles ?? [];
    if (readFiles.some((file) => referenceKey(file) === referenceKey(reference))) return run;
    return {
        ...run,
        navigation: {
            ...navigation,
            readFiles: [...readFiles, reference],
        },
    };
}

export function setEntryLocation(run: MatrixRun, actorId: string, hostId: string): MatrixRun {
    const navigation = run.navigation ?? emptyNavigation();
    if (run.status !== "active" || !actorId || !navigation.knownHostIds.includes(hostId)) {
        throw new Error("Choose a character and a revealed entry host in an active run.");
    }
    if (navigation.locations[actorId]) throw new Error("This character already has a location in the run.");
    const participantActorIds = [...new Set([
        ...(navigation.participantActorIds ?? []),
        ...Object.keys(navigation.locations),
        actorId,
    ])];
    return {
        ...run,
        navigation: {
            ...navigation,
            participantActorIds,
            locations: { ...navigation.locations, [actorId]: hostId },
        },
    };
}

export function setJackpointEntryLocation(
    run: MatrixRun,
    hosts: MatrixHost[],
    actorId: string,
    hostId: string,
    nodeId: string,
): MatrixRun {
    const navigation = run.navigation ?? emptyNavigation();
    const host = hosts.find((entry) => entry.id === hostId);
    const isParticipant = (navigation.participantActorIds ?? []).includes(actorId)
        || Object.prototype.hasOwnProperty.call(navigation.locations, actorId);
    if (run.status !== "active" || !isParticipant || !run.hostIds.includes(hostId)
        || !host?.networkNodes.some((node) => node.id === nodeId && isDirectHostEntry(node))) {
        throw new Error("The selected Jackpoint is not available in this active Matrix run.");
    }
    if (navigation.locations[actorId]) return run;
    return {
        ...run,
        navigation: { ...navigation, locations: { ...navigation.locations, [actorId]: hostId } },
    };
}

export function approveMove(run: MatrixRun, hosts: MatrixHost[], actorId: string, request: MatrixMoveRequest): MatrixRun {
    const navigation = run.navigation ?? emptyNavigation();
    if (run.status !== "active" || request.runId !== run.id || navigation.locations[actorId] !== request.from
        || !navigation.knownHostIds.includes(request.to)
        || !navigation.knownLinks.some((link) => link.from === request.from && link.to === request.to)
        || !hosts.find((host) => host.id === request.from)?.linkedHostIds.includes(request.to)) {
        throw new Error("This host transition is no longer valid.");
    }
    return { ...run, navigation: { ...navigation, locations: { ...navigation.locations, [actorId]: request.to } } };
}

export function playerView(run: MatrixRun, hosts: MatrixHost[], actorId: string): MatrixPlayerView | null {
    const navigation = run.navigation;
    const locationHostId = navigation?.locations[actorId];
    const isParticipant = (navigation?.participantActorIds ?? []).includes(actorId)
        || Boolean(locationHostId);
    if (run.status !== "active" || !navigation || !isParticipant) return null;
    const known = new Set(navigation.knownHostIds);
    return {
        runId: run.id,
        runName: run.name,
        currentHostId: locationHostId && known.has(locationHostId) ? locationHostId : "",
        loggedIn: Boolean(locationHostId),
        hosts: hosts.filter((host) => known.has(host.id)).map((host) => ({
            id: host.id,
            name: host.name,
            subsystems: Object.fromEntries(MATRIX_SUBSYSTEMS.map((subsystem: MatrixSubsystem) =>
                [subsystem, host.ratings.subsystems[subsystem].value])) as Record<MatrixSubsystem, number>,
            subsystemBonus: run.hostStates[host.id]?.subsystemBonus ?? 0,
        })),
        links: navigation.knownLinks.filter((link) =>
            known.has(link.from) && known.has(link.to)
            && hosts.some((host) => host.id === link.from && host.linkedHostIds.includes(link.to)),
        ).map(({ from, to }) => ({ from, to })),
        nodes: buildMatrixMap(run, hosts).nodes
            .filter((node) => node.key.startsWith("node:"))
            .map(({ hostId, id, name, kind }) => {
                const host = hosts.find((entry) => entry.id === hostId);
                const originalNode = host?.networkNodes.find((node) => node.id === id);
                const isEntry = originalNode ? isDirectHostEntry(originalNode) : false;
                const accessPointRatings = isEntry && host
                    ? Object.fromEntries((["access", "index"] as const).map((subsystem) =>
                        [subsystem, host.ratings.subsystems[subsystem].value]))
                    : undefined;
                return {
                    hostId, nodeId: id, name, kind,
                    ...(kind === "device" && isEntry ? { directHostEntry: true } : {}),
                    ...(accessPointRatings ? { subsystems: accessPointRatings } : {}),
                    ...(isEntry && host
                        ? { subsystemBonus: run.hostStates[hostId]?.subsystemBonus ?? 0 }
                        : {}),
                };
            }),
        selectedTarget: null,
    };
}

export function reachableHosts(view: MatrixPlayerView): MatrixPublicHost[] {
    const ids = new Set(view.links.filter((link) => link.from === view.currentHostId).map((link) => link.to));
    return view.hosts.filter((host) => ids.has(host.id));
}
