import FontSettingsApp from "../../foundry/applications/FontSettingsApp";
import { applyFont, fontSettingKeys, DEFAULT_FONT, getFont } from "./fontRuntime";
import type { FontChoice } from "./fontRuntime";

export function registerFontSettings(): void {
    (game.settings as any).register(fontSettingKeys.moduleId, fontSettingKeys.uiFont, {
        name: "UI Font",
        hint: "Font used throughout SR3E sheets and UI.",
        scope: "client",
        config: false,
        type: String,
        default: DEFAULT_FONT,
        onChange: (value: FontChoice) => applyFont(value),
    });

    (game.settings as any).registerMenu(fontSettingKeys.moduleId, "fontSettings", {
        name: "Font",
        label: "Configure",
        hint: "Choose the typeface used across SR3E sheets.",
        icon: "fas fa-font",
        type: FontSettingsApp,
    });
}

export function applyFontSetting(): void {
    applyFont(getFont());
}
