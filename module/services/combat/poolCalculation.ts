export type DerivedPoolKey = "combat" | "control" | "astral" | "spell" | "athletics" | "social";

export type DerivedPoolAttributes = {
    intelligence: number;
    quickness: number;
    strength: number;
    willpower: number;
    charisma: number;
    magic: number;
};

export function computeDerivedDicePoolValue(key: DerivedPoolKey, attrs: DerivedPoolAttributes): number {
    switch (key) {
        case "combat":
            return Math.floor((attrs.intelligence + attrs.quickness + attrs.willpower) * 0.5);
        case "control":
            return Math.floor((attrs.intelligence + attrs.quickness) * 0.5);
        case "astral":
            return Math.floor((attrs.intelligence + attrs.charisma + attrs.willpower) * 0.5);
        case "spell":
            return Math.floor((attrs.intelligence + attrs.magic + attrs.willpower) / 3);
        case "athletics":
            return Math.floor((attrs.quickness + attrs.strength) * 0.5);
        case "social":
            return Math.floor((attrs.charisma + attrs.intelligence) * 0.5);
        default:
            return 0;
    }
}
