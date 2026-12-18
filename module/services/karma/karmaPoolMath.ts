export const DEFAULT_KARMA_FACTOR = 0.05;

type KarmaLike = {
    lifetimeKarma?: number;
    karmaPoolCeiling?: number;
    burnedKarma?: number | null;
};

type ActorWithItems = { items?: Iterable<{ type: string; system?: unknown }> };

export interface KarmaPoolState {
    burnedKarma: number;
    karmaPoolCeiling: number;
    karmaPoolValue: number;
}

// Karma pool contributed by lifetime karma alone, before burns.
export function earnedKarmaPool(lifetimeKarma: number, factor: number): number {
    return Math.floor(Math.max(0, lifetimeKarma) * factor);
}

// Ceiling = floor(Karma Total * factor) - Burned Karma, never below zero.
export function karmaPoolCeiling(lifetimeKarma: number, factor: number, burnedKarma: number): number {
    return Math.max(0, earnedKarmaPool(lifetimeKarma, factor) - Math.max(0, burnedKarma));
}

// Actors created before burnedKarma existed have it unset (null); the burns are
// recovered from the gap between the earned pool and the stored ceiling.
export function resolveBurnedKarma(karma: KarmaLike | undefined, factor: number): number {
    if (karma?.burnedKarma !== null && karma?.burnedKarma !== undefined) return Math.max(0, karma.burnedKarma);
    const earned = earnedKarmaPool(karma?.lifetimeKarma ?? 0, factor);
    return Math.max(0, earned - (karma?.karmaPoolCeiling ?? earned));
}

export function recalculateKarmaPoolForMetatype(
    karma: KarmaLike | undefined,
    previousFactor: number,
    nextFactor: number,
): KarmaPoolState {
    const burnedKarma = resolveBurnedKarma(karma, previousFactor);
    const karmaPoolCeilingValue = karmaPoolCeiling(karma?.lifetimeKarma ?? 0, nextFactor, burnedKarma);

    return {
        burnedKarma,
        karmaPoolCeiling: karmaPoolCeilingValue,
        karmaPoolValue: karmaPoolCeilingValue,
    };
}

export function getMetatypeKarmaFactor(actor: ActorWithItems): number {
    const items = actor.items ? [...actor.items] : [];
    const metatype = items.find((item) => item.type === "metatype");
    const factor = (metatype?.system as { karma?: { factor?: number } } | undefined)?.karma?.factor;
    return typeof factor === "number" ? factor : DEFAULT_KARMA_FACTOR;
}
