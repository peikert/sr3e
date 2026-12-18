import { killingHandsStep, type KillingHandsStep } from "../itemSpecialEffects";
import { buildMeleeSetup } from "./meleeSetup";
import type { ProcedureSetup } from "./simpleSetups";

const UNARMED_SKILL_NAME = /unarmed|waffenlos|unbewaffnet/i;

type UnarmedItem = { id: string; name?: string; type: string; system: Record<string, unknown> };
type UnarmedActor = {
    id: string;
    system: Record<string, unknown>;
    items: { get?: (id: string) => UnarmedItem | undefined; contents?: UnarmedItem[] };
};

export function findUnarmedSkillId(actor: Pick<UnarmedActor, "items">): string | null {
    const skill = actor.items.contents?.find((item) => item.type === "skill" && UNARMED_SKILL_NAME.test(item.name ?? ""));
    return skill?.id ?? null;
}

// Killing Hands is announced per attack: the stun attack is always available,
// the physical one only exists while an active Killing Hands power is owned.
export function availableUnarmedDamage(actor: UnarmedActor): { stun: true; killing: KillingHandsStep | null } {
    return { stun: true, killing: killingHandsStep(actor as never) };
}

export function buildUnarmedAttack(actor: UnarmedActor, mode: "stun" | "killing"): ProcedureSetup {
    const killing = mode === "killing" ? killingHandsStep(actor as never) : null;
    const weapon = {
        system: {
            linkedSkillId: findUnarmedSkillId(actor) ?? "",
            difficulty: 4,
            damage: 0,
            damageType: killing ? killing : "mstun",
        },
    };
    return buildMeleeSetup(actor as never, weapon);
}
