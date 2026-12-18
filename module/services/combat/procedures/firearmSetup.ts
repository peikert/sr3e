import { beginAttack, onFirearmAttackResolved, planFire } from "./firearmFamily";
import { resolveLinkedSkill } from "./resolveLinkedSkill";
import { recoilModifier, multiTargetModifier, priorShotsFired, inCombat } from "../recoilTracker";
import { rangeModifier, resolveRange } from "../rangeService";
import { hasItemSpecialEffect, ITEM_SPECIAL_EFFECTS } from "../itemSpecialEffects";
import { localize } from "../../../services/utilities";
import { firearmActionKind } from "../actionEconomy";
import type { ProcedureSetup } from "./simpleSetups";
import type { Modifier } from "../modifierList";

// Converts raw canvas pixel positions to scene distance units (meters) using
// the active grid's pixel-per-square and distance-per-square settings.
function gridMeasure(a: { x: number; y: number }, b: { x: number; y: number }): { distance: number } {
    const g = typeof canvas !== "undefined" ? (canvas as any).grid : null;
    const size: number = g?.size ?? 100;
    const distPerSquare: number = g?.distance ?? 1;
    const pixels = Math.hypot(b.x - a.x, b.y - a.y);
    return { distance: (pixels / size) * distPerSquare };
}

type WeaponSystem = {
    linkedSkillId?: string;
    isDefaulting?: boolean;
    mode?: string;
    ammoId?: string;
    isSmartlinked?: boolean;
};

type ActorId = { id: string };
type ActorWithItems = {
    system: Record<string, unknown>;
    items: { get?: (id: string) => { id: string; type: string; system: Record<string, unknown> } | undefined; contents?: Array<{ id: string; type: string; system: Record<string, unknown> }> };
};

type FirearmOpts = {
    declaredRounds?: number;
    ammoAvailable?: number | null;
    attackerToken?: { x?: number; y?: number } | null;
    targetToken?: { x?: number; y?: number } | null;
    rangeShiftLeft?: number;
};

export function buildFirearmSetup(
    actor: ActorId & ActorWithItems & { update?: (d: Record<string, unknown>) => Promise<unknown> },
    weapon: { system: Record<string, unknown>; update?: (d: Record<string, unknown>) => Promise<unknown> },
    opts: FirearmOpts = {},
): ProcedureSetup {
    const ws = weapon.system as WeaponSystem;
    const linkedSkillId = ws.linkedSkillId ?? "";
    const resolved = resolveLinkedSkill(actor, linkedSkillId);
    const baseTN = 4;

    const dice = resolved?.dice ?? 0;
    const mods: Modifier[] = [];

    const declaredRounds = opts.declaredRounds ?? 1;
    const ammoAvailable = opts.ammoAvailable ?? null;
    const targetId = (opts.targetToken as { id?: string } | null | undefined)?.id ?? null;
    const firePlan = planFire(actor.id, weapon, { declaredRounds, ammoAvailable });
    const recoilMod = recoilModifier(actor.id, weapon, firePlan.roundsFired);
    if (recoilMod) mods.push(recoilMod);
    const multiMod = multiTargetModifier(actor.id, weapon, targetId);
    if (multiMod) mods.push(multiMod);
    if (ws.isSmartlinked && hasItemSpecialEffect(actor, ITEM_SPECIAL_EFFECTS.smartgunConnection)) {
        mods.push({
            id: "special-effect-smartgun-connection",
            name: localize(CONFIG.SR3E.ITEM_EFFECTS.smartgunConnection),
            value: -1,
        });
    }

    let tn = baseTN;
    if (opts.attackerToken && opts.targetToken) {
        const resolution = resolveRange(
            weapon,
            opts.attackerToken as never,
            opts.targetToken as never,
            opts.rangeShiftLeft ?? 0,
            gridMeasure,
        );
        const rMod = rangeModifier(resolution);
        if (rMod) mods.push(rMod);
        if (resolution.baseTN !== null) tn = resolution.baseTN;
    }

    const rollState = { dice, poolDice: 0, karmaDice: 0, targetNumber: tn, modifiers: mods };
    const skillName = (resolved?.skill as unknown as { name?: string })?.name ?? "Firearm Attack";
    const title = resolved?.specName ?? skillName;

    return {
        kind: "firearm",
        title,
        rollState,
        blockReason: fireBlockReason(actor.id, weapon, ammoAvailable),
        actionCost: firearmActionKind(ws.mode),
        lockPriority: "advanced",
        selfPublish: true,
        defaultingAttributeKey: resolved?.linkedAttribute ?? null,
        // When the weapon itself defaults on roll, linkedSkillId already
        // points AT the substitute skill (e.g. Guns for an Assault Rifle) —
        // nothing to exclude, it's the pre-selected candidate instead.
        defaultingExcludeSkillId: ws.isDefaulting ? null : (resolved?.skillId ?? null),
        itemDefaultsOnRoll: ws.isDefaulting ?? false,
        defaultingPreselectedSkillId: ws.isDefaulting ? (linkedSkillId || null) : null,
        defenseHint: { type: "attribute", key: "reaction", tnMod: 0, tnLabel: "Reaction" },
        exportFn: () => {
            const { plan, damage } = beginAttack(actor as never, weapon, { ...opts, resolveAmmo: undefined });
            return {
                familyKey: "firearm",
                weaponId: ws.ammoId ?? null,
                weaponName: (weapon as unknown as { name?: string }).name ?? "",
                plan,
                damage,
                tnBase: tn,
                tnMods: mods,
                next: { kind: "dodge", ui: { label: "Dodge" }, args: {} },
            };
        },
        commitFn: async (_roll, _actor) => {
            const plan = planFire(actor.id, weapon, { declaredRounds, ammoAvailable });
            await onFirearmAttackResolved(actor as never, weapon as never, plan, [actor as never], targetId);
        },
    };
}

const MODE_ACTIONS_PER_PHASE: Record<string, number> = { manual: 1, semiauto: 2 };

// Single-shot and semi-auto weapons are limited in shots per phase; every
// ammo-fed mode needs at least one round loaded.
function fireBlockReason(
    actorId: string,
    weapon: { system: Record<string, unknown> },
    ammoAvailable: number | null,
): string | undefined {
    const mode = (weapon.system as WeaponSystem).mode ?? "";
    if (mode === "energy") return undefined;
    if (!ammoAvailable || ammoAvailable <= 0) return "No ammunition loaded in this weapon.";
    const limit = MODE_ACTIONS_PER_PHASE[mode];
    if (inCombat() && limit !== undefined && priorShotsFired(actorId) >= limit) {
        return "Shot limit for this fire mode reached this phase.";
    }
    return undefined;
}
