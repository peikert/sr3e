import { recordMatrixSecurityEvent } from "./matrixData";
import { approveMove, isDirectHostEntry, isNetworkNodeKnown, revealHost, setJackpointEntryLocation } from "./matrixNavigation";
import type { MatrixHost, MatrixRun } from "./matrixTypes";

export type MatrixSystemTestResult = {
    deckerSuccesses: number;
    systemSuccesses: number;
    successful: boolean;
};

export function resolveMatrixSystemTest(deckerSuccesses: number, systemSuccesses: number): MatrixSystemTestResult {
    if (!Number.isInteger(deckerSuccesses) || deckerSuccesses < 0
        || !Number.isInteger(systemSuccesses) || systemSuccesses < 0) {
        throw new RangeError("Matrix system-test successes must be non-negative integers.");
    }
    return {
        deckerSuccesses,
        systemSuccesses,
        successful: deckerSuccesses > 0 && deckerSuccesses >= systemSuccesses,
    };
}

export function resolveDirectHostLogin(
    run: MatrixRun,
    hosts: MatrixHost[],
    input: {
        eventId: string;
        actorId: string;
        actorName: string;
        hostId: string;
        nodeId: string;
        deckerSuccesses: number;
        systemSuccesses: number;
    },
): { run: MatrixRun; result: MatrixSystemTestResult; triggeredThresholds: number[] } {
    const result = resolveMatrixSystemTest(input.deckerSuccesses, input.systemSuccesses);
    if (!input.eventId.trim() || !input.actorId.trim() || !input.actorName.trim()) {
        throw new Error("An event ID and Matrix participant are required.");
    }
    if (run.events.some((event) => event.id === input.eventId)) {
        throw new Error("This Matrix system test has already been recorded.");
    }
    const host = hosts.find((candidate) => candidate.id === input.hostId);
    const node = host?.networkNodes.find((candidate) => candidate.id === input.nodeId);
    if (run.status !== "active" || !run.hostIds.includes(input.hostId) || !host
        || !node || !isDirectHostEntry(node)
        || (node.hiddenFromPlayers && !isNetworkNodeKnown(run, { hostId: input.hostId, nodeId: input.nodeId }))) {
        throw new Error("The selected Jackpoint is not available in this active Matrix run.");
    }
    if (!(run.navigation?.participantActorIds ?? []).includes(input.actorId)
        || run.navigation?.locations[input.actorId]) {
        throw new Error("The Matrix participant must be waiting at a Jackpoint.");
    }
    const recorded = recordMatrixSecurityEvent(run, host, {
        id: input.eventId,
        round: "",
        accountKey: input.actorId,
        userName: input.actorName,
        matrixAction: "Direct host login",
        result: `${input.deckerSuccesses} / ${input.systemSuccesses}`,
        securityImpact: input.systemSuccesses,
        reaction: "",
        icId: "",
        gmNote: `entry:${input.nodeId}`,
    });
    const nextRun = result.successful
        ? revealHost(setJackpointEntryLocation(recorded.run, hosts, input.actorId, input.hostId, input.nodeId), input.hostId)
        : recorded.run;
    return { run: nextRun, result, triggeredThresholds: recorded.triggeredThresholds };
}

export function updateDirectHostLoginAfterReroll(
    run: MatrixRun,
    hosts: MatrixHost[],
    input: { eventId: string; actorId: string; hostId: string; nodeId: string; deckerSuccesses: number },
): MatrixRun {
    const event = run.events.find((entry) => entry.id === input.eventId);
    if (!event || event.accountKey !== input.actorId || event.hostId !== input.hostId
        || event.matrixAction !== "Direct host login"
        || (event.gmNote !== "" && event.gmNote !== `entry:${input.nodeId}`)) {
        throw new Error("The original Matrix login event is unavailable.");
    }
    const node = hosts.find((host) => host.id === input.hostId)?.networkNodes.find((entry) => entry.id === input.nodeId);
    if (!node || !isDirectHostEntry(node)
        || (node.hiddenFromPlayers && !isNetworkNodeKnown(run, { hostId: input.hostId, nodeId: input.nodeId }))) {
        throw new Error("The selected Jackpoint is no longer available.");
    }
    const eventIndex = run.events.findIndex((entry) => entry.id === input.eventId);
    if (run.events.slice(eventIndex + 1).some((entry) => entry.accountKey === input.actorId
        && (entry.matrixAction === "Host transition login" || entry.matrixAction === "Direct host login"))) return run;
    const result = resolveMatrixSystemTest(input.deckerSuccesses, event.securityImpact);
    const previousLocation = run.navigation?.locations[input.actorId];
    if (previousLocation) return run;
    const resultText = `${input.deckerSuccesses} / ${event.securityImpact}`;
    const updated = event.result === resultText ? run : {
        ...run,
        events: run.events.map((entry) => entry.id === event.id ? { ...entry, result: resultText } : entry),
    };
    if (!result.successful) return updated;
    return revealHost(setJackpointEntryLocation(updated, hosts, input.actorId, input.hostId, input.nodeId), input.hostId);
}

type HostTransitionInput = {
    eventId: string;
    actorId: string;
    hostId: string;
    fromHostId: string;
    deckerSuccesses: number;
};

function transition(run: MatrixRun, hosts: MatrixHost[], input: HostTransitionInput): MatrixRun {
    return approveMove(run, hosts, input.actorId, {
        id: input.eventId, runId: run.id, from: input.fromHostId, to: input.hostId,
    });
}

export function resolveHostTransition(
    run: MatrixRun,
    hosts: MatrixHost[],
    input: HostTransitionInput & { actorName: string; systemSuccesses: number },
): { run: MatrixRun; result: MatrixSystemTestResult } {
    const result = resolveMatrixSystemTest(input.deckerSuccesses, input.systemSuccesses);
    if (!input.eventId.trim() || !input.actorId.trim() || !input.actorName.trim()) {
        throw new Error("An event ID and Matrix participant are required.");
    }
    if (run.events.some((event) => event.id === input.eventId)) {
        throw new Error("This Matrix system test has already been recorded.");
    }
    const host = hosts.find((entry) => entry.id === input.hostId);
    if (!host) throw new Error("The destination host no longer exists.");
    transition(run, hosts, input);
    const recorded = recordMatrixSecurityEvent(run, host, {
        id: input.eventId, round: "", accountKey: input.actorId, userName: input.actorName,
        matrixAction: "Host transition login", result: `${input.deckerSuccesses} / ${input.systemSuccesses}`,
        securityImpact: input.systemSuccesses, reaction: "", icId: "", gmNote: `from:${input.fromHostId}`,
    });
    return { run: result.successful ? transition(recorded.run, hosts, input) : recorded.run, result };
}

export function updateHostTransitionAfterReroll(
    run: MatrixRun,
    hosts: MatrixHost[],
    input: HostTransitionInput,
): MatrixRun {
    const eventIndex = run.events.findIndex((entry) => entry.id === input.eventId);
    const event = run.events[eventIndex];
    if (!event || event.accountKey !== input.actorId || event.hostId !== input.hostId
        || event.matrixAction !== "Host transition login" || event.gmNote !== `from:${input.fromHostId}`) {
        throw new Error("The original Matrix login event is unavailable.");
    }
    if (run.events.slice(eventIndex + 1).some((entry) => entry.accountKey === input.actorId
        && (entry.matrixAction === "Host transition login" || entry.matrixAction === "Direct host login"))) return run;
    const previousSuccesses = Number(event.result.split(" / ")[0]);
    if (resolveMatrixSystemTest(previousSuccesses, event.securityImpact).successful
        || run.navigation?.locations[input.actorId] !== input.fromHostId) return run;
    const result = resolveMatrixSystemTest(input.deckerSuccesses, event.securityImpact);
    const resultText = `${input.deckerSuccesses} / ${event.securityImpact}`;
    const updated = event.result === resultText ? run : {
        ...run,
        events: run.events.map((entry) => entry.id === event.id ? { ...entry, result: resultText } : entry),
    };
    return result.successful ? transition(updated, hosts, input) : updated;
}
