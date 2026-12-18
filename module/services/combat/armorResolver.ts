import type { DamagePacket } from "./damagePacket";

export type EffectiveArmor = {
    armorType: "ballistic" | "impact" | "flechette" | "flechette-unarmored";
    base: number;
    effective: number;
    ballisticBase: number;
    impactBase: number;
};

type WearableSystem = {
    ballistic?: number;
    impact?: number;
};

type WearableItem = {
    type?: string;
    system: Record<string, unknown>;
    flags?: { sr3e?: Record<string, unknown> };
    getFlag?: (scope: string, key: string) => unknown;
};

function isEquippedWearable(item: WearableItem): boolean {
    if (item.type !== "wearable") return false;
    const flag = item.getFlag ? item.getFlag("sr3e", "isEquipped") : item.flags?.sr3e?.isEquipped;
    return Boolean(flag);
}

function layeredTotal(ratings: number[]): number {
    if (ratings.length === 0) return 0;
    const sorted = [...ratings].sort((a, b) => b - a);
    return sorted[0]! + sorted.slice(1).reduce((sum, r) => sum + Math.floor(r / 2), 0);
}

export function computeEffectiveArmor(
    defender: { items: { contents: WearableItem[] } },
    packet: DamagePacket,
): EffectiveArmor {
    const wearables = defender.items.contents
        .filter(isEquippedWearable)
        .map(i => i.system as WearableSystem);

    const ballisticRatings = wearables.map(s => Number(s.ballistic ?? 0)).filter(v => v > 0);
    const impactRatings = wearables.map(s => Number(s.impact ?? 0)).filter(v => v > 0);

    const ballisticBase = layeredTotal(ballisticRatings);
    const impactBase = layeredTotal(impactRatings);

    const base = packet.armorUse === "ballistic" ? ballisticBase : impactBase;
    const effective = Math.floor(base * (
        packet.armorUse === "ballistic" ? packet.armorMult.ballistic : packet.armorMult.impact
    ));

    return { armorType: packet.armorUse, base, effective, ballisticBase, impactBase };
}
