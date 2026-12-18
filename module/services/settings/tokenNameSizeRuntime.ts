const MODULE_ID = "sr3e";
const TOKEN_NAME_SIZE = "tokenNameSize";

type TokenNameplateHolder = {
    nameplate?: { style: { fontSize: number | string } };
};

export const DEFAULT_TOKEN_NAME_SIZE = 24;
export const MIN_TOKEN_NAME_SIZE = 8;
export const MAX_TOKEN_NAME_SIZE = 48;

export const tokenNameSizeSettingKeys = {
    moduleId: MODULE_ID,
    tokenNameSize: TOKEN_NAME_SIZE,
} as const;

export function normalizeTokenNameSize(value: unknown): number {
    if (value === null || value === undefined || value === "") return DEFAULT_TOKEN_NAME_SIZE;
    const size = Math.round(Number(value));
    if (!Number.isFinite(size)) return DEFAULT_TOKEN_NAME_SIZE;
    return Math.max(MIN_TOKEN_NAME_SIZE, Math.min(MAX_TOKEN_NAME_SIZE, size));
}

export function getTokenNameSize(): number {
    return normalizeTokenNameSize((game.settings as any).get(MODULE_ID, TOKEN_NAME_SIZE));
}

export async function setTokenNameSize(value: unknown): Promise<void> {
    await (game.settings as any).set(MODULE_ID, TOKEN_NAME_SIZE, normalizeTokenNameSize(value));
}

export async function resetTokenNameSize(): Promise<void> {
    await setTokenNameSize(DEFAULT_TOKEN_NAME_SIZE);
}

export function applyTokenNameSize(value: unknown): void {
    const size = normalizeTokenNameSize(value);
    for (const token of canvas.tokens?.placeables ?? []) {
        applyTokenNameSizeToToken(token, size);
    }
}

export function applyTokenNameSizeToToken(token: TokenNameplateHolder, size: number): void {
    if (token.nameplate) token.nameplate.style.fontSize = size;
}

export function registerTokenNameSizeHook(): void {
    Hooks.on("refreshToken", (token: Token) => {
        applyTokenNameSizeToToken(token, getTokenNameSize());
    });
}
