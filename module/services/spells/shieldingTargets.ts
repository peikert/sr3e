import { readMagicDefense } from "./magicDefenseAccess";
import { shieldingEffect } from "./magicDefense";

type Target = {
    id?: string;
    uuid?: string;
    scene?: { id?: string };
    document?: { uuid?: string; parent?: { id?: string } | null };
};

export function defenseTargetUuid(target: Target): string {
    const uuid = target.document?.uuid ?? target.uuid;
    if (uuid) return uuid;
    const sceneId = target.scene?.id ?? target.document?.parent?.id;
    if (sceneId && target.id) return `Scene.${sceneId}.Token.${target.id}`;
    throw new Error("Cannot identify the spell target token");
}

export function shieldingTargetNumberModifier(target: Target): number {
    const tokenUuid = defenseTargetUuid(target);
    let total = 0;
    for (const actor of typeof game === "undefined" ? [] : game.actors ?? []) {
        const state = readMagicDefense(actor as never);
        const attributes = actor.system?.attributes as Record<string, { total?: number; value?: number }> | undefined;
        const grade = Number(attributes?.initiationGrade?.total ?? attributes?.initiationGrade?.value ?? 0);
        total += shieldingEffect(state, tokenUuid, grade).targetNumberModifier;
    }
    return total;
}
