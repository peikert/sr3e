export type DeckProgram = {
    id: string;
    system: { deckId?: string; loaded?: boolean; size?: number };
};

export function programSize(program: DeckProgram): number {
    const size = program.system.size;
    return typeof size === "number" && Number.isInteger(size) && size >= 0 ? size : 0;
}

export function deckMemoryUsage(programs: readonly DeckProgram[], deckId: string): { storage: number; active: number } {
    return programs.reduce((usage, program) => {
        if (program.system.deckId !== deckId) return usage;
        const size = programSize(program);
        usage.storage += size;
        if (program.system.loaded) usage.active += size;
        return usage;
    }, { storage: 0, active: 0 });
}

export function memoryAdmission(size: number, used: number, capacity: number): "ok" | "size" | "capacity" {
    if (!Number.isInteger(size) || size <= 0) return "size";
    return used + size > capacity ? "capacity" : "ok";
}
