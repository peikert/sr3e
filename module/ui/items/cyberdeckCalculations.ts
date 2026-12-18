export const personaKeys = ["bod", "evasion", "masking", "sensor"] as const;

export function numberValue(value: unknown): number {
    return Number.isFinite(Number(value)) ? Number(value) : 0;
}

export function actorAttributeTotal(item: Item, key: string): number {
    const attribute = (item as any).parent?.system?.attributes?.[key];
    return numberValue(attribute?.value) + numberValue(attribute?.mod);
}

export function responseIncreaseMax(mpcp: number): number {
    return Math.min(3, Math.floor(mpcp / 4));
}

export function computeDetectionFactor(masking: unknown, sleazeRating: unknown): number {
    return Math.ceil((numberValue(masking) + numberValue(sleazeRating)) / 2);
}

export function deckSleazeRating(deckId: string | null, programs: Iterable<Item>): number {
    if (!deckId) return 0;
    let rating = 0;
    for (const program of programs) {
        const system = program.system as Record<string, unknown>;
        if (program.type === "matrixprogram" && system.deckId === deckId && system.loaded && system.isSleaze) {
            rating = Math.max(rating, numberValue(system.rating));
        }
    }
    return rating;
}

export function deckDetectionFactor(deck: Item, programs: Iterable<Item>): number {
    const system = deck.system as Record<string, any>;
    return computeDetectionFactor(system.persona?.masking, deckSleazeRating(deck.id, programs));
}

export function computeHackingPool(item: Item, mpcp: number): number {
    return Math.floor((actorAttributeTotal(item, "intelligence") + mpcp) / 3);
}

export function cyberdeckMetricUpdates(
    item: Item,
    masking: unknown,
    mpcp: number,
    sleazeRating: unknown,
): Record<string, unknown> {
    return {
        "system.derived.detectionFactor": computeDetectionFactor(masking, sleazeRating),
        "system.derived.hackingPool": computeHackingPool(item, mpcp),
    };
}
