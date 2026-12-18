const SETTING = "matrixTokenFolder";
const AUTO = "auto";
export const DEFAULT_MATRIX_TOKEN_FOLDER = "assets/sr3e/matrix_token";
export const PRIVATE_MATRIX_TOKEN_FOLDER = "systems/sr3e/textures/matrix/private-pack";
let automaticFolder = "";
type MatrixSettings = {
    register(scope: string, key: string, options: { scope: string; config: boolean; type: StringConstructor; default: string }): void;
    get(scope: string, key: string): unknown;
    set(scope: string, key: string, value: string): Promise<unknown>;
};

function settings(): MatrixSettings {
    return game.settings as unknown as MatrixSettings;
}

const packImages: Record<string, string> = {
    host: "HOST-NODO_2.png",
    subsystem: "ICON-ICONE_18.png",
    file: "ICON-ICONE_16.png",
    database: "ICON-ICONE_44.png",
    access: "ICON-ICONE_31.png",
    slave: "ICON-ICONE_33.png",
    device: "ICON-ICONE_11.png",
    other: "ICON-ICONE_24.png",
};

export function registerMatrixIconSettings(): void {
    settings().register("sr3e", SETTING, {
        scope: "world", config: false, type: String, default: AUTO,
    });
}

export function matrixIcon(kind: string, folder: string, selected?: string): string {
    if (selected?.trim()) return selected.trim();
    const key = Object.hasOwn(packImages, kind) ? kind : "other";
    const base = folder.trim().replace(/\/+$/, "");
    return base ? `${base}/${packImages[key]}` : `systems/sr3e/textures/matrix/${key}.svg`;
}

export function matrixTokenFolder(): string {
    const configured = String(settings().get("sr3e", SETTING));
    return configured === AUTO ? automaticFolder : configured;
}

export async function detectMatrixTokenFolder(): Promise<void> {
    if (settings().get("sr3e", SETTING) !== AUTO) return;
    automaticFolder = "";
    for (const folder of [PRIVATE_MATRIX_TOKEN_FOLDER, DEFAULT_MATRIX_TOKEN_FOLDER]) {
        const responses = await Promise.all(Object.values(packImages).map((file) =>
            fetch(foundry.utils.getRoute(`${folder}/${file}`), { method: "HEAD" })));
        const failed = responses.find((response) => !response.ok && response.status !== 404);
        if (failed) throw new Error(`Matrix token package check failed: HTTP ${failed.status}.`);
        if (responses.every((response) => response.ok)) {
            automaticFolder = folder;
            break;
        }
    }
    Hooks.callAll("sr3eMatrixIconsReady");
}

export async function saveMatrixTokenFolder(value: string): Promise<void> {
    const folder = value.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (folder) {
        const picker = foundry.applications.apps.FilePicker as unknown as {
            implementation: { browse(source: string, target: string): Promise<{ files: string[] }> };
        };
        const api = picker.implementation;
        const result = await api.browse("data", folder);
        const files = new Set(result.files.map((path) => decodeURI(path).split("/").pop()?.toLowerCase()));
        const missing = Object.values(packImages).filter((file) => !files.has(file.toLowerCase()));
        if (missing.length) throw new Error(`Missing Matrix token files: ${missing.join(", ")}`);
    }
    await settings().set("sr3e", SETTING, folder);
}
