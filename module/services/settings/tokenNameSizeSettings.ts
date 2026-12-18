import {
    applyTokenNameSize,
    getTokenNameSize,
    tokenNameSizeSettingKeys,
    DEFAULT_TOKEN_NAME_SIZE,
    MAX_TOKEN_NAME_SIZE,
    MIN_TOKEN_NAME_SIZE,
    registerTokenNameSizeHook,
} from "./tokenNameSizeRuntime";

export function registerTokenNameSizeSettings(): void {
    (game.settings as any).register(tokenNameSizeSettingKeys.moduleId, tokenNameSizeSettingKeys.tokenNameSize, {
        name: "Token Name Size",
        hint: "Font size in pixels for all token names.",
        scope: "client",
        config: false,
        type: Number,
        default: DEFAULT_TOKEN_NAME_SIZE,
        range: { min: MIN_TOKEN_NAME_SIZE, max: MAX_TOKEN_NAME_SIZE, step: 1 },
        onChange: (value: number) => applyTokenNameSize(value),
    });

    registerTokenNameSizeHook();
}

export function applyTokenNameSizeSetting(): void {
    applyTokenNameSize(getTokenNameSize());
}
