import { buildDamagePacket } from "../damagePacket";
import { buildResistance } from "../resistanceEngine";
import { recoilModifier, ownRecoilPoints, bumpPhaseShots, bumpOOCShots, noteTarget, inCombat } from "../recoilTracker";
import { resolveRange } from "../rangeService";
import { getAttachedAmmo, consume, ammoDirectives } from "./ammoService";
import type { DamagePacket, AttackPlan } from "../damagePacket";
import type { ResistanceBuild } from "../resistanceEngine";
import type { RangeBand } from "../rangeService";

type FireMode = "manual" | "semiauto" | "burst" | "fullauto" | "energy";

type WeaponSystem = {
    power?: number;
    damageType?: string;
    levelDelta?: number;
    mode?: string;
    ammoId?: string;
};

type ActorId = { id: string };

export type FirearmPlan = {
    mode: string;
    roundsFired: number;
    attackerTNMod: number;
    powerDelta: number;
    levelDelta: number;
    notes: string[];
    recoilPoints?: number;
};

type PlanOpts = {
    phaseShotsFired?: number;
    declaredRounds?: number;
    ammoAvailable?: number | null;
};

// Burst: +3 power / +1 level, short burst (2 rounds): +2 / +0.
// Full-auto: +1 power per round, +1 level per 3 rounds.
function modeDamageDeltas(mode: FireMode, rounds: number): { powerDelta: number; levelDelta: number } {
    if (mode === "burst") {
        if (rounds >= 3) return { powerDelta: 3, levelDelta: 1 };
        if (rounds === 2) return { powerDelta: 2, levelDelta: 0 };
    }
    if (mode === "fullauto") return { powerDelta: rounds, levelDelta: Math.floor(rounds / 3) };
    return { powerDelta: 0, levelDelta: 0 };
}

export function planFire(
    actorId: string,
    weapon: { system: Record<string, unknown> },
    opts: PlanOpts = {},
): FirearmPlan {
    const ws = weapon.system as WeaponSystem;
    const mode = (ws.mode ?? "semiauto") as FireMode;
    const declaredRounds = opts.declaredRounds ?? 1;
    const ammoAvailable = opts.ammoAvailable ?? null;

    let roundsFired = declaredRounds;
    if (ammoAvailable !== null) roundsFired = Math.max(0, Math.min(roundsFired, ammoAvailable));

    const recoilMod = recoilModifier(actorId, weapon, roundsFired);
    const attackerTNMod = recoilMod?.value ?? 0;
    const recoilPoints = ownRecoilPoints(actorId, weapon, roundsFired);
    const { powerDelta, levelDelta } = modeDamageDeltas(mode, roundsFired);

    const notes: string[] = [];
    if (attackerTNMod > 0) notes.push(`recoil +${attackerTNMod}`);
    if (roundsFired < declaredRounds) notes.push(`short burst (${roundsFired} rounds)`);

    return { mode, roundsFired, attackerTNMod, powerDelta, levelDelta, notes, recoilPoints };
}

type BeginAttackOpts = {
    declaredRounds?: number;
    ammoAvailable?: number | null;
    attackerToken?: { x?: number; y?: number } | null;
    targetToken?: { x?: number; y?: number } | null;
    rangeShiftLeft?: number;
    resolveAmmo?: (actor: unknown, weapon: unknown) => { item: unknown; directives: ReturnType<typeof ammoDirectives> } | null;
};

export function beginAttack(
    actor: ActorId & { system: Record<string, unknown> },
    weapon: { system: Record<string, unknown> },
    opts: BeginAttackOpts = {},
): { plan: FirearmPlan; damage: DamagePacket; ammoId: string; rangeBand: RangeBand | null } {
    const ws = weapon.system as WeaponSystem;
    const ammoAvailable = opts.ammoAvailable ?? null;
    const plan = planFire(actor.id, weapon, { declaredRounds: opts.declaredRounds, ammoAvailable });

    let directives: ReturnType<typeof ammoDirectives> = [];
    let ammoId = ws.ammoId ?? "";

    if (opts.resolveAmmo) {
        const resolved = opts.resolveAmmo(actor, weapon);
        if (resolved) {
            directives = resolved.directives;
            ammoId = (resolved.item as { id: string }).id;
        }
    }

    let rangeBand: RangeBand | null = null;
    if (opts.attackerToken && opts.targetToken) {
        const resolution = resolveRange(weapon, opts.attackerToken as never, opts.targetToken as never, opts.rangeShiftLeft ?? 0);
        rangeBand = resolution.band;
    }

    const attackPlan: AttackPlan = {
        modeName: plan.mode,
        roundsFired: plan.roundsFired,
        attackerTNMod: plan.attackerTNMod,
        powerDelta: plan.powerDelta,
        levelDelta: plan.levelDelta,
        notes: [...plan.notes],
    };

    const damage = buildDamagePacket(weapon, attackPlan, directives, rangeBand);
    return { plan, damage, ammoId, rangeBand };
}

export function prepareFirearmResistance(
    defender: Parameters<typeof buildResistance>[0],
    _plan: FirearmPlan,
    damage: DamagePacket,
    netAttackSuccesses = 0,
): ResistanceBuild {
    return buildResistance(defender, damage, netAttackSuccesses);
}

export async function onFirearmAttackResolved(
    actor: Parameters<typeof getAttachedAmmo>[0] & ActorId & { update?: (d: Record<string, unknown>) => Promise<unknown> },
    weapon: Parameters<typeof getAttachedAmmo>[1] & { update?: (d: Record<string, unknown>) => Promise<unknown> },
    plan: FirearmPlan,
    // Vehicle-mounted weapons can draw ammo from either the vehicle or the
    // shooting character — defaults to just the acting actor for the
    // personal-weapon path, where ammo always lives on the same actor.
    ammoActors: Parameters<typeof getAttachedAmmo>[0][] = [actor],
    targetId?: string | null,
): Promise<void> {
    await consume(ammoActors, weapon, plan.roundsFired);
    const recoil = plan.recoilPoints ?? plan.roundsFired;
    if (inCombat()) {
        bumpPhaseShots(actor.id, plan.roundsFired, recoil);
    } else {
        bumpOOCShots(actor.id, plan.roundsFired, recoil);
    }
    noteTarget(actor.id, targetId);
}
