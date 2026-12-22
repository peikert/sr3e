import { acquireLock, releaseLock } from "../engine/procedureLock";
import { computeFinalTN, computePoolDice } from "../diceFormula";
import { SR3ERoll } from "./SR3ERoll";
import { executeSimpleFlow } from "./simpleFlow";
import { executeAdvancedFlow } from "./advancedFlow";
import { executeContestedFlow } from "./contestedFlow";
import { openComposer } from "../procedures/composerService";
import { buildSpellDrainSetup, isSpellcastingSetup } from "../../spells/spellDrain";
import { consumeActionForActor } from "../actionEconomy";
import { shieldingTargetNumberModifier } from "../../spells/shieldingTargets";
import type { ProcedureSetup } from "../procedures/simpleSetups";
import type { RollState } from "../diceFormula";

const FULL_DEFENSE_FLAG = "fullDefenseActive";

function getFullDefenseFlag(actor: { id: string }): boolean {
    if (typeof game === "undefined" || !game.actors) return false;
    const a = game.actors.get(actor.id) as unknown as { getFlag?: (scope: string, key: string) => unknown } | undefined;
    return !!(a?.getFlag?.("sr3e", FULL_DEFENSE_FLAG));
}

function computePool(state: RollState): number {
    return state.dice + computePoolDice(state, state.poolDice) + (state.focusDice ?? 0) + state.karmaDice;
}

// Every call site below fires this and voids/discards the result — without
// this, a denied roll (full defense, or an actor's prior roll still locked)
// failed completely silently, which made a stuck lock (see contestCoordinator's
// resolvedResponses/resolvedBothDone caches) look like total unresponsiveness
// rather than a denial.
function warnDenied(reason?: string): void {
    if (typeof ui === "undefined") return;
    if (reason === "full-defense") {
        ui.notifications?.warn("This actor is in full defense and cannot roll.");
    } else if (reason === "lock-denied") {
        ui.notifications?.warn("This actor already has a roll in progress.");
    }
}

export type ExecuteProcedureOptions = {
    targets?: Array<{ id?: string; scene?: { id?: string }; actor?: { id: string; system: Record<string, unknown>; items?: unknown } }>;
    fullDefenseOverride?: boolean;
    rollState?: RollState;
    poolKey?: string;
    advanced?: boolean;
};

export async function executeProcedure(
    setup: ProcedureSetup,
    actor: { id: string; system: Record<string, unknown> },
    opts: ExecuteProcedureOptions = {},
): Promise<{ succeeded: boolean; reason?: string }> {
    if (getFullDefenseFlag(actor) || opts.fullDefenseOverride) {
        warnDenied("full-defense");
        return { succeeded: false, reason: "full-defense" };
    }

    const lockKey = `${actor.id}:${setup.kind}`;
    const lockId = acquireLock(lockKey, setup.lockPriority);
    if (!lockId) {
        warnDenied("lock-denied");
        return { succeeded: false, reason: "lock-denied" };
    }

    try {
        let state = opts.rollState ?? setup.rollState;
        const targets = opts.targets ?? [];
        if (setup.kind === "spellcasting" && targets.length > 0) {
            const bonuses = targets.map(shieldingTargetNumberModifier);
            if (bonuses.every(bonus => bonus === bonuses[0])) {
                if (bonuses[0]) state = { ...state, modifiers: [...state.modifiers, { id: "shielding", name: "Abschirmung", value: bonuses[0] }] };
            } else if (!setup.defenseHint) {
                ui.notifications.warn("Ziele mit unterschiedlichen Abschirmungsaufschlägen müssen derzeit einzeln verzaubert werden.");
                return { succeeded: false, reason: "different-shielding-modifiers" };
            }
        }
        const pool = computePool(state);

        const roll = setup.openRoll
            ? SR3ERoll.buildOpen(pool)
            : SR3ERoll.build(pool, computeFinalTN(state, 2));
        await roll.evaluate();

        const isContested = !setup.openTest && !!setup.defenseHint && (opts.targets?.length ?? 0) > 0;
        if (setup.openTest && setup.defenseHint && targets.length > 0 && typeof ui !== "undefined") {
            ui.notifications.warn("Open tests are rolled without a TN-based contest.");
        }

        if (isContested) {
            await executeContestedFlow(setup, state, roll, actor, targets);
        } else if (opts.advanced && !setup.openTest) {
            await executeAdvancedFlow(setup, state, roll, actor, { poolKey: opts.poolKey });
        } else {
            await executeSimpleFlow(setup, state, roll, actor, { poolKey: opts.poolKey });
        }

        if (isSpellcastingSetup(setup)) {
            openComposer(buildSpellDrainSetup(actor as never, setup.extraOptions!.spell as never), actor);
        }

        if (setup.actionCost) await consumeActionForActor(actor.id, setup.actionCost);

        return { succeeded: true };
    } finally {
        releaseLock(lockKey);
    }
}
