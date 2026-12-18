export function isCombatActive(): boolean {
    return typeof game !== "undefined" && Boolean((game as any).combat?.started);
}
