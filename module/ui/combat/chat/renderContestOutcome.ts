import { renderAdvancedRollSummary, extractDieResults, type DieEntry } from "./renderRollSummary";
import type { RollSnapshot } from "../../../services/combat/engine/types";

export type ContestRenderCtx = {
    initiator: { name: string };
    target: { name: string };
    weaponName: string;
    initiatorRoll: RollSnapshot;
    targetRoll: RollSnapshot;
    // Pass the original DieEntry[] (bought/rerolled flags intact) when re-rendering
    // after a buy/reroll — the roll snapshots above are reconstructed synthetically
    // for success-counting only and don't carry those flags through their terms.
    initiatorResults?: DieEntry[];
    targetResults?: DieEntry[];
    initiatorDone?: boolean;
    targetDone?: boolean;
    netSuccesses: number;
    extraHtml?: string;
    // First phase of a firearm attack: only the attacker's roll, expected
    // damage and rerolls — the defender is prompted after a hit.
    attackMode?: boolean;
    damageText?: string;
    defenseMode?: boolean;
};

function renderSide(actor: { name: string }, roll: RollSnapshot, results: DieEntry[] | undefined, done: boolean, hideActorLine = false, betweenHtml = ""): string {
    const dice = renderAdvancedRollSummary(actor, roll, results ?? extractDieResults(roll.terms), hideActorLine);
    const button = done
        ? `<button type="button" class="sr3e-contest-done sr3e-contest-done--committed" disabled>✓ Done</button>`
        : `<button type="button" class="sr3e-contest-done" data-contest-done>Done</button>`;
    return `${dice}${betweenHtml}${button}`;
}

function winnerLine(ctx: ContestRenderCtx): string {
    if (ctx.netSuccesses > 0) {
        return `<div class="sr3e-contest-winner sr3e-attacker-wins">${ctx.initiator.name} wins — ${ctx.netSuccesses} net success${ctx.netSuccesses !== 1 ? "es" : ""}</div>`;
    }
    if (ctx.netSuccesses < 0) {
        return `<div class="sr3e-contest-winner sr3e-defender-wins">${ctx.target.name} wins — ${Math.abs(ctx.netSuccesses)} net success${Math.abs(ctx.netSuccesses) !== 1 ? "es" : ""}</div>`;
    }
    return `<div class="sr3e-contest-winner sr3e-tie">Tie — defender wins ties</div>`;
}

export function renderContestOutcome(ctx: ContestRenderCtx): string {
    const header = ctx.weaponName
        ? `${ctx.initiator.name} attacks ${ctx.target.name} with ${ctx.weaponName}`
        : `${ctx.initiator.name} vs ${ctx.target.name}`;
    const skill = ctx.initiatorRoll.meta.flavor;
    const skillLine = ctx.attackMode && skill ? `\n  <div class="sr3e-contest-skill">(${skill})</div>` : "";

    if (ctx.attackMode) {
        const damageLine = ctx.damageText
            ? `\n  <div class="sr3e-contest-damage">Damage: ${ctx.damageText}</div>`
            : "";
        return `<div class="sr3e-contest-outcome sr3e-contest-attack">
  <div class="sr3e-contest-header">${header}</div>${skillLine}
  <div class="sr3e-contest-side" data-side="initiator">${renderSide(ctx.initiator, ctx.initiatorRoll, ctx.initiatorResults, !!ctx.initiatorDone, true, damageLine)}</div>
</div>`;
    }

    // Attacker already confirmed in the attack message — only the defender's
    // roll, the verdict and their Done button remain.
    if (ctx.defenseMode) {
        return `<div class="sr3e-contest-outcome sr3e-contest-defense">
  <div class="sr3e-contest-side" data-side="target">${renderSide(ctx.target, ctx.targetRoll, ctx.targetResults, !!ctx.targetDone, false, `\n  ${winnerLine(ctx)}\n  ${ctx.extraHtml ?? ""}`)}</div>
</div>`;
    }

    return `<div class="sr3e-contest-outcome">
  <div class="sr3e-contest-header">${header}</div>
  <div class="sr3e-contest-side" data-side="initiator">${renderSide(ctx.initiator, ctx.initiatorRoll, ctx.initiatorResults, !!ctx.initiatorDone)}</div>
  <div class="sr3e-contest-side" data-side="target">${renderSide(ctx.target, ctx.targetRoll, ctx.targetResults, !!ctx.targetDone)}</div>
  ${winnerLine(ctx)}
  ${ctx.extraHtml ?? ""}
</div>`;
}
