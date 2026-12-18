import { startContest, waitForResponse, waitForBothDone, computeSignedNetSuccesses, computeNetSuccesses } from "../engine/contestCoordinator";
import { handleContestStub } from "./defenderFlow";
import { serializeProcedure } from "../engine/procedureSerializer";
import { buildRollSnapshot } from "./rollSnapshot";
import { promptResistance } from "./resistanceFlow";
import { renderContestOutcome } from "../../../ui/combat/chat/renderContestOutcome";
import { extractDieResults } from "../../../ui/combat/chat/renderRollSummary";
import { buildResistance } from "../resistanceEngine";
import { renderSpellDamageStaging, spellDamageStaging } from "../../spells/spellCombat";
import { computeFinalNetSuccesses, rerenderContestMessage, toRollSnapshot, type ContestOutcomeFlag, type ContestSideData } from "./contestRerollHandler";
import { shieldingTargetNumberModifier } from "../../spells/shieldingTargets";
import type { SR3ERoll } from "./SR3ERoll";
import type { RollState } from "../diceFormula";
import type { ProcedureSetup } from "../procedures/simpleSetups";
import type { ContestExport, ResistancePrep, RollSnapshot } from "../engine/types";

const ABORT_PROCEDURE_KIND = "__aborted";

function isAborted(roll: RollSnapshot): boolean {
    return roll.meta.procedureKind === ABORT_PROCEDURE_KIND;
}

// Posts the attacker-only roll message (expected damage, Karma Pool rerolls,
// Done) and resolves with the final negotiated flag once the attacker
// confirms. The target side is pre-marked done so a single click completes it.
async function runAttackPhase(
    exportCtx: ContestExport,
    initiatorRoll: RollSnapshot,
    actor: { id: string },
    targetActor: { id: string },
    initiatorName: string,
    targetName: string,
): Promise<ContestOutcomeFlag> {
    const attackId = `attack:${Date.now()}:${Math.random().toString(36).slice(2)}`;
    const flag: ContestOutcomeFlag = {
        contestId: attackId,
        weaponName: exportCtx.weaponName,
        exportCtx,
        attackMode: true,
        initiator: {
            actorId: actor.id,
            actorName: initiatorName,
            options: initiatorRoll.options,
            meta: initiatorRoll.meta,
            results: extractDieResults(initiatorRoll.terms),
            rerollCount: 0,
            done: false,
        },
        target: {
            actorId: targetActor.id,
            actorName: targetName,
            options: {},
            meta: { flavor: "", procedureKind: "" },
            results: [],
            rerollCount: 0,
            done: true,
        },
    };

    await (ChatMessage as any).create?.({
        content: rerenderContestMessage(flag),
        speaker: (ChatMessage as any).getSpeaker?.({ actor }),
        flags: { sr3e: { contestOutcome: flag } },
    });

    return await waitForBothDone(attackId) as ContestOutcomeFlag;
}

export async function executeContestedFlow(
    setup: ProcedureSetup,
    state: RollState,
    roll: SR3ERoll,
    actor: { id: string; system: Record<string, unknown> },
    targets: Array<{ id?: string; scene?: { id?: string }; actor?: { id: string; system: Record<string, unknown>; items?: unknown } }>,
    opts: {
        promptResistanceFn?: typeof promptResistance;
    } = {},
): Promise<void> {
    const initiatorRoll = buildRollSnapshot(roll, setup, state);
    const exportCtx = setup.exportFn();
    const resistFn = opts.promptResistanceFn ?? promptResistance;

    const weapon = exportCtx.weaponId
        ? { id: exportCtx.weaponId, uuid: exportCtx.weaponId } as never
        : null;

    const serialized = serializeProcedure(
        setup.kind,
        actor as never,
        weapon,
        state,
        exportCtx,
    );

    for (const target of targets) {
        const targetActor = target.actor ?? null;
        if (!targetActor) continue;

        let contestInitiatorRoll = initiatorRoll;
        if (setup.kind === "spellcasting" && !state.modifiers.some(modifier => modifier.id === "shielding")) {
            const bonus = shieldingTargetNumberModifier(target);
            if (bonus > 0) {
                contestInitiatorRoll = {
                    ...initiatorRoll,
                    options: {
                        ...initiatorRoll.options,
                        targetNumber: Number(initiatorRoll.options.targetNumber ?? 0) + bonus,
                        tnMods: [...state.modifiers, { id: "shielding", name: "Abschirmung", value: bonus }],
                    },
                };
            }
        }
        let contestInitiatorResults: ContestSideData["results"] | undefined;
        const initiatorName = (actor as unknown as { name?: string }).name ?? "Attacker";
        const targetName = (targetActor as unknown as { name?: string }).name ?? "Defender";

        if (exportCtx.next.kind === "dodge" && exportCtx.damage && typeof ChatMessage !== "undefined") {
            const attackFlag = await runAttackPhase(exportCtx, initiatorRoll, actor, targetActor as { id: string }, initiatorName, targetName);
            if (computeFinalNetSuccesses(attackFlag) <= 0) continue;
            contestInitiatorRoll = toRollSnapshot(attackFlag.initiator);
            contestInitiatorResults = attackFlag.initiator.results;
        }

        const { contestId, stub } = startContest(
            serialized,
            exportCtx,
            setup.defenseHint ?? { type: "attribute", key: "reaction", tnMod: 0, tnLabel: "Reaction" },
            targetActor as never,
            target as never,
            contestInitiatorRoll,
        );

        void handleContestStub(stub);

        const defenderRoll = await waitForResponse(contestId);

        if (isAborted(defenderRoll)) {
            // Cancellation chat already posted by handleDefenderChoice
            continue;
        }

        // Signed for display (winnerLine reports whoever actually won); the
        // damage gate below uses the clamped, final-negotiated value instead.
        const netSuccesses = computeSignedNetSuccesses(contestInitiatorRoll, defenderRoll);

        const attackerAlreadyDone = !!contestInitiatorResults;
        const staging = spellDamageStaging(exportCtx, contestInitiatorRoll, defenderRoll);
        const outcomeHtml = renderContestOutcome({
            initiator: { name: initiatorName },
            target: { name: targetName },
            weaponName: exportCtx.weaponName,
            initiatorRoll: contestInitiatorRoll,
            targetRoll: defenderRoll,
            initiatorResults: contestInitiatorResults,
            initiatorDone: attackerAlreadyDone,
            defenseMode: attackerAlreadyDone,
            netSuccesses,
            extraHtml: renderSpellDamageStaging(staging),
        });
        if (typeof ChatMessage !== "undefined") {
            const takeDamage = attackerAlreadyDone && defenderRoll.options.noDodge === true;
            let finalNetSuccesses: number;

            if (takeDamage) {
                // No dodge roll happened — nothing to confirm, go straight to resistance.
                finalNetSuccesses = computeNetSuccesses(contestInitiatorRoll, defenderRoll);
            } else {
            const contestOutcomeFlag: ContestOutcomeFlag = {
                contestId,
                weaponName: exportCtx.weaponName,
                exportCtx,
                defenseMode: attackerAlreadyDone,
                initiator: {
                    actorId: (actor as unknown as { id: string }).id,
                    actorName: initiatorName,
                    options: contestInitiatorRoll.options,
                    meta: contestInitiatorRoll.meta,
                    results: contestInitiatorResults ?? extractDieResults(contestInitiatorRoll.terms),
                    rerollCount: 0,
                    done: attackerAlreadyDone,
                },
                target: {
                    actorId: (targetActor as unknown as { id: string }).id,
                    actorName: targetName,
                    options: defenderRoll.options,
                    meta: defenderRoll.meta,
                    results: extractDieResults(defenderRoll.terms),
                    rerollCount: 0,
                    done: false,
                },
            };

            // Defender's dodge is spoken by the target, not the attacker.
            await (ChatMessage as any).create?.({
                content: outcomeHtml,
                speaker: (ChatMessage as any).getSpeaker?.({ actor: attackerAlreadyDone ? targetActor : actor }),
                flags: { sr3e: { contestOutcome: contestOutcomeFlag } },
            });

            // Wait for both sides to click Done (they may reroll/buy in the
            // meantime, changing who actually has net successes) before
            // deciding whether damage/resistance follows — a race between
            // posting this message and immediately resolving it defeats the
            // entire point of making rerolls interactive.
            const finalFlag = await waitForBothDone(contestId) as ContestOutcomeFlag;
            finalNetSuccesses = computeFinalNetSuccesses(finalFlag);
            }
            if (finalNetSuccesses > 0 && exportCtx.damage) {
                // Power (incl. ammo/fire-mode adjustments) minus armor gives the
                // resistance TN; the attack's own TN is irrelevant here.
                const build = buildResistance(
                    targetActor as Parameters<typeof buildResistance>[0],
                    exportCtx.damage,
                    finalNetSuccesses,
                );
                if (build.noEffect) continue;
                const resistPrep: ResistancePrep = {
                    familyKey: exportCtx.familyKey,
                    weaponId: exportCtx.weaponId,
                    weaponName: exportCtx.weaponName,
                    tnBase: build.powerTN ?? build.tnBase,
                    tnMods: [
                        ...build.tnMods,
                        ...(build.powerTN !== undefined && build.armor.effective > 0
                            ? [{ name: "Armor", value: -build.armor.effective }]
                            : []),
                    ],
                    stagedStepBeforeResist: build.stagedStepBeforeResist,
                    trackKey: build.trackKey,
                    boxesIfUnresisted: build.boxesIfUnresisted,
                    armor: build.armor,
                };
                await resistFn(resistPrep, targetActor as never);
            }
        }
    }

    await setup.commitFn(roll.toSnapshot(), actor);
}
