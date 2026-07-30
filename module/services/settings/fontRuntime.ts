const MODULE_ID = "sr3e";
const UI_FONT = "uiFont";

export type FontChoice = "vt323" | "exo2";

export const DEFAULT_FONT: FontChoice = "exo2";

export const FONT_FAMILIES: Record<FontChoice, string> = {
    vt323: '"VT323", "VT323-Local", monospace',
    exo2: '"Exo2-Local", "Exo 2", sans-serif',
};

export const FONT_LABELS: Record<FontChoice, string> = {
    vt323: "VT323 (Pixel)",
    exo2: "Exo 2 (Sci-Fi)",
};

export const fontSettingKeys = {
    moduleId: MODULE_ID,
    uiFont: UI_FONT,
} as const;

export function normalizeFont(value: unknown): FontChoice {
    return value === "vt323" ? "vt323" : DEFAULT_FONT;
}

export function getFont(): FontChoice {
    return normalizeFont((game.settings as any).get(MODULE_ID, UI_FONT));
}

export async function setFont(value: FontChoice): Promise<void> {
    await (game.settings as any).set(MODULE_ID, UI_FONT, normalizeFont(value));
}

export async function resetFont(): Promise<void> {
    await setFont(DEFAULT_FONT);
}

export function applyFont(value: FontChoice): void {
    const family = FONT_FAMILIES[normalizeFont(value)] ?? FONT_FAMILIES[DEFAULT_FONT];
    document.documentElement.style.setProperty("--sr3e-ui-font-family", family);
}
