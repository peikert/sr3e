export function difficultyLabel(tn: number): string {
    if (tn <= 2) return "Easy";
    if (tn === 3) return "Routine";
    if (tn === 4) return "Standard";
    if (tn === 5) return "Challenging";
    if (tn === 6) return "Hard";
    if (tn === 7) return "Hard";
    if (tn === 8) return "Very Hard";
    if (tn === 9) return "Extreme";
    if (tn === 10) return "Almost Impossible";
    return "";
}
