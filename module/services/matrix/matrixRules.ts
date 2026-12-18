import {
    MATRIX_SUBSYSTEMS,
    type MatrixAlarmState,
    type MatrixEntryClass,
    type MatrixHost,
    type MatrixHostRunState,
    type MatrixReactionMode,
    type MatrixRatings,
    type MatrixSecurityTrigger,
    type MatrixSubsystem,
    type RatedValue,
} from "./matrixTypes";

type DieRoller = (sides: number) => number;

const RATING_FORMULAS: Record<MatrixEntryClass, { security: string; subsystem: string }> = {
    easy: { security: "1d3+3", subsystem: "1d3+7" },
    average: { security: "1d3+6", subsystem: "2d3+9" },
    difficult: { security: "2d3+6", subsystem: "1d6+12" },
};

function rollDice(count: number, sides: number, rollDie: DieRoller): number {
    let total = 0;
    for (let die = 0; die < count; die++) {
        const result = rollDie(sides);
        if (!Number.isInteger(result) || result < 1 || result > sides) {
            throw new RangeError(`Die roller returned ${result}; expected an integer from 1 to ${sides}.`);
        }
        total += result;
    }
    return total;
}

function rollRatedValue(formula: string, count: number, sides: number, modifier: number, rollDie: DieRoller): RatedValue {
    return {
        value: rollDice(count, sides, rollDie) + modifier,
        source: "rolled",
        formula,
    };
}

export function rollMatrixRatings(entryClass: MatrixEntryClass, rollDie: DieRoller = (sides) => Math.floor(Math.random() * sides) + 1): MatrixRatings {
    const formulas = RATING_FORMULAS[entryClass];
    if (!formulas) throw new RangeError(`Unknown Matrix entry class: ${String(entryClass)}.`);

    const securityFormula = formulas.security.match(/^(\d+)d(\d+)\+(\d+)$/);
    const subsystemFormula = formulas.subsystem.match(/^(\d+)d(\d+)\+(\d+)$/);
    if (!securityFormula || !subsystemFormula) throw new Error("Invalid internal Matrix rating formula.");

    const securityValue = rollRatedValue(
        formulas.security,
        Number(securityFormula[1]),
        Number(securityFormula[2]),
        Number(securityFormula[3]),
        rollDie,
    );
    const subsystems = Object.fromEntries(
        MATRIX_SUBSYSTEMS.map((subsystem) => [
            subsystem,
            rollRatedValue(
                formulas.subsystem,
                Number(subsystemFormula[1]),
                Number(subsystemFormula[2]),
                Number(subsystemFormula[3]),
                rollDie,
            ),
        ]),
    ) as Record<MatrixSubsystem, RatedValue>;

    return { securityValue, subsystems };
}

export function recalculateAutomaticRatings(
    entryClass: MatrixEntryClass,
    current: MatrixRatings,
    rollDie?: DieRoller,
): MatrixRatings {
    const rolled = rollMatrixRatings(entryClass, rollDie);
    return {
        securityValue: current.securityValue.source === "manual" ? current.securityValue : rolled.securityValue,
        subsystems: Object.fromEntries(
            MATRIX_SUBSYSTEMS.map((subsystem) => [
                subsystem,
                current.subsystems[subsystem].source === "manual"
                    ? current.subsystems[subsystem]
                    : rolled.subsystems[subsystem],
            ]),
        ) as Record<MatrixSubsystem, RatedValue>,
    };
}

export function manualRatedValue(value: number, formula = "Manual"): RatedValue {
    if (!Number.isInteger(value) || value < 0) {
        throw new RangeError("Matrix ratings must be non-negative integers.");
    }
    return { value, source: "manual", formula };
}

export function validateMatrixRatings(ratings: MatrixRatings): string[] {
    const errors: string[] = [];
    if (!Number.isInteger(ratings.securityValue.value) || ratings.securityValue.value < 0) {
        errors.push("Security value must be a non-negative integer.");
    }
    for (const subsystem of MATRIX_SUBSYSTEMS) {
        const rating = ratings.subsystems[subsystem]?.value;
        if (!Number.isInteger(rating) || rating < 0) {
            errors.push(`${subsystem} rating must be a non-negative integer.`);
        }
    }
    return errors;
}

export function addSecuritySuccesses(currentAccount: number, hostSuccesses: number): number {
    if (!Number.isInteger(currentAccount) || currentAccount < 0) {
        throw new RangeError("Current security account must be a non-negative integer.");
    }
    if (!Number.isInteger(hostSuccesses) || hostSuccesses < 0) {
        throw new RangeError("Host successes must be a non-negative integer.");
    }
    return currentAccount + hostSuccesses;
}

export function getReachedTriggers(
    previousAccount: number,
    currentAccount: number,
    triggers: MatrixSecurityTrigger[],
): MatrixSecurityTrigger[] {
    if (!Number.isInteger(previousAccount) || previousAccount < 0 || !Number.isInteger(currentAccount) || currentAccount < previousAccount) {
        throw new RangeError("Security account totals must be non-negative integers and cannot decrease during an event.");
    }
    const seenIds = new Set<string>();
    const seenThresholds = new Set<number>();
    for (const trigger of triggers) {
        if (!trigger.id || seenIds.has(trigger.id)) throw new Error("Security trigger IDs must be non-empty and unique.");
        if (!Number.isInteger(trigger.threshold) || trigger.threshold < 1) {
            throw new RangeError(`Trigger ${trigger.id} must have a positive integer threshold.`);
        }
        if (seenThresholds.has(trigger.threshold)) {
            throw new Error(`More than one security trigger uses threshold ${trigger.threshold}.`);
        }
        seenIds.add(trigger.id);
        seenThresholds.add(trigger.threshold);
    }
    return triggers
        .filter((trigger) => trigger.threshold > previousAccount && trigger.threshold <= currentAccount)
        .sort((left, right) => left.threshold - right.threshold);
}

export function applyConfirmedTriggers(
    host: MatrixHost,
    state: MatrixHostRunState,
    applications: Array<{ accountKey: string; triggerId: string }>,
): MatrixHostRunState {
    const nextState: MatrixHostRunState = {
        ...state,
        accounts: { ...state.accounts },
        activeIcIds: [...state.activeIcIds],
        pendingReactions: state.pendingReactions.filter(
            (pending) => !applications.some(
                (application) => application.accountKey === pending.accountKey && application.triggerId === pending.triggerId,
            ),
        ),
    };

    for (const application of applications) {
        const trigger = host.triggers.find((candidate) => candidate.id === application.triggerId);
        if (!trigger) throw new Error(`Unknown security trigger ${application.triggerId}.`);
        if (trigger.alarmState) {
            nextState.alarmState = higherAlarmState(nextState.alarmState, trigger.alarmState);
            if (nextState.alarmState !== "none") nextState.subsystemBonus = 2;
        }
        for (const icId of trigger.activateIcIds) {
            if (!host.ic.some((ic) => ic.id === icId)) {
                throw new Error(`Trigger ${trigger.id} references unknown IC configuration ${icId}.`);
            }
            if (!nextState.activeIcIds.includes(icId)) nextState.activeIcIds.push(icId);
        }
    }
    return nextState;
}

export function applySecurityImpact(
    host: MatrixHost,
    state: MatrixHostRunState,
    accountKey: string,
    successes: number,
    mode: MatrixReactionMode,
): { state: MatrixHostRunState; triggered: MatrixSecurityTrigger[] } {
    if (!accountKey.trim()) throw new Error("A Matrix user is required to track a security account.");
    const previousAccount = state.accounts[accountKey] ?? 0;
    const currentAccount = addSecuritySuccesses(previousAccount, successes);
    const triggered = getReachedTriggers(previousAccount, currentAccount, host.triggers);
    let nextState: MatrixHostRunState = {
        ...state,
        accounts: { ...state.accounts, [accountKey]: currentAccount },
        pendingReactions: [...state.pendingReactions],
    };

    if (mode === "supported") {
        for (const trigger of triggered) {
            if (!nextState.pendingReactions.some((pending) => (
                pending.accountKey === accountKey && pending.triggerId === trigger.id
            ))) {
                nextState.pendingReactions.push({ accountKey, triggerId: trigger.id });
            }
        }
    } else if (mode === "automatic") {
        nextState = applyConfirmedTriggers(
            host,
            nextState,
            triggered.map((trigger) => ({ accountKey, triggerId: trigger.id })),
        );
    }
    return { state: nextState, triggered };
}

export function confirmPendingReaction(
    host: MatrixHost,
    state: MatrixHostRunState,
    accountKey: string,
    triggerId: string,
): MatrixHostRunState {
    if (!state.pendingReactions.some((pending) => (
        pending.accountKey === accountKey && pending.triggerId === triggerId
    ))) {
        throw new Error(`No pending reaction exists for trigger ${triggerId} and Matrix user ${accountKey}.`);
    }
    return applyConfirmedTriggers(host, state, [{ accountKey, triggerId }]);
}

export function transitionAlarmState(current: MatrixAlarmState, target: MatrixAlarmState): MatrixAlarmState {
    return higherAlarmState(current, target);
}

function higherAlarmState(current: MatrixAlarmState, target: MatrixAlarmState): MatrixAlarmState {
    const order: Record<MatrixAlarmState, number> = { none: 0, passive: 1, active: 2 };
    return order[target] > order[current] ? target : current;
}
