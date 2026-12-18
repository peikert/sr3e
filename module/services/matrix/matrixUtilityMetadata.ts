export type MatrixUtilityMetadata = {
    englishName?: string;
    category?: string;
    multiplier?: string;
    description?: string;
};

export function matrixUtilityMetadata(item: Item): MatrixUtilityMetadata | null {
    const metadata: unknown = item.flags?.["sr3-compendium"]?.matrixUtility;
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
    const data = metadata as Record<string, unknown>;
    return {
        englishName: typeof data.englishName === "string" ? data.englishName : undefined,
        category: typeof data.category === "string" ? data.category : undefined,
        multiplier: typeof data.multiplier === "string" ? data.multiplier : undefined,
        description: typeof data.description === "string" ? data.description : undefined,
    };
}
