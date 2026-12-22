import { buildSimpleRollSnapshot, buildRollSnapshot } from "./rollSnapshot";
import { extractDieResults, renderSimpleRollSummary } from "../../../ui/combat/chat/renderRollSummary";
import { computeFinalTN } from "../diceFormula";
import type { RerollFlag } from "./rerollHandler";
import type { SR3ERoll } from "./SR3ERoll";
import type { RollState } from "../diceFormula";
import type { ProcedureSetup } from "../procedures/simpleSetups";

export async function executeSimpleFlow(
    setup: ProcedureSetup,
    state: RollState,
    roll: SR3ERoll,
    actor: unknown,
    opts: { poolKey?: string } = {},
): Promise<void> {
    // Contest responses (selfPublish: false) are rendered later from this
    // snapshot, so they need the full options/meta, not just the bare roll.
    const snapshot = buildSimpleRollSnapshot(roll, setup, state, opts.poolKey);
    await setup.commitFn(
        setup.openTest
            ? snapshot
            : (setup.selfPublish ? roll.toSnapshot() : buildRollSnapshot(roll, setup, state, opts.poolKey)),
        actor,
    );

    if (!setup.selfPublish) return;

    const results = extractDieResults(roll.terms);
    const actorRef = actor as { name: string };
    const html = renderSimpleRollSummary(actorRef, snapshot, results);

    const actorId = (actor as any)?.id as string | undefined;
    const reroll: RerollFlag | undefined = actorId ? {
        actorId,
        actorName: (actor as any)?.name as string ?? "",
        pipeline: "simple",
        options: snapshot.options,
        meta: snapshot.meta,
        results,
        rerollCount: 0,
        vehicleSpeedAdjustment: setup.vehicleSpeedAdjustment,
    } : undefined;
    const login = setup.matrixLogin && actorId ? {
        ...setup.matrixLogin,
        actorId,
        targetNumber: computeFinalTN(state, 2),
    } : undefined;
    const hostSearch = setup.matrixHostSearch && actorId ? {
        ...setup.matrixHostSearch,
        actorId,
        targetNumber: computeFinalTN(state, 2),
    } : undefined;
    const resourceSearch = setup.matrixResourceSearch && actorId ? {
        ...setup.matrixResourceSearch,
        actorId,
        targetNumber: computeFinalTN(state, 2),
    } : undefined;
    const sr3eFlags = {
        ...(reroll ? { reroll } : {}),
        ...(login ? { matrixLogin: login } : {}),
        ...(hostSearch ? { matrixHostSearch: hostSearch } : {}),
        ...(resourceSearch ? { matrixResourceSearch: resourceSearch } : {}),
    };

    const speaker = typeof ChatMessage !== "undefined"
        ? (ChatMessage as any).getSpeaker?.({ actor }) ?? {}
        : {};

    await (ChatMessage as any).create?.({
        content: html,
        speaker,
        rolls: roll.foundryRoll ? [roll.foundryRoll] : undefined,
        flags: Object.keys(sr3eFlags).length > 0 ? { sr3e: sr3eFlags } : undefined,
        ...(setup.whisperToGM ? { whisper: (ChatMessage as any).getWhisperRecipients?.("GM")?.map((u: { id: string }) => u.id) } : {}),
    });
}
