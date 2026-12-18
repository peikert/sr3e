import { afterEach, describe, expect, it, vi } from "vitest";
import { detectMatrixTokenFolder, matrixIcon, matrixTokenFolder, saveMatrixTokenFolder } from "./matrixIcons";

afterEach(() => vi.unstubAllGlobals());

describe("Matrix token images", () => {
    it("uses configured pack defaults and allows individual overrides", () => {
        expect(matrixIcon("host", "assets/sr3e/matrix_token")).toBe("assets/sr3e/matrix_token/HOST-NODO_2.png");
        expect(matrixIcon("file", "assets/sr3e/matrix_token/")).toBe("assets/sr3e/matrix_token/ICON-ICONE_16.png");
        expect(matrixIcon("file", "", "assets/custom.png")).toBe("assets/custom.png");
        expect(matrixIcon("unknown", "")).toBe("systems/sr3e/textures/matrix/other.svg");
    });

    it("rejects incomplete packs before changing the setting", async () => {
        const set = vi.fn();
        vi.stubGlobal("game", { settings: { set } });
        vi.stubGlobal("foundry", { applications: { apps: { FilePicker: { implementation: { browse: async () => ({ files: [] }) } } } } });
        await expect(saveMatrixTokenFolder("assets\\sr3e\\matrix_token")).rejects.toThrow("Missing Matrix token files");
        expect(set).not.toHaveBeenCalled();
    });

    it("validates and saves the data-relative folder", async () => {
        const set = vi.fn();
        const browse = vi.fn().mockResolvedValue({ files: ["HOST-NODO_2", "ICON-ICONE_18", "ICON-ICONE_16", "ICON-ICONE_44", "ICON-ICONE_31", "ICON-ICONE_33", "ICON-ICONE_11", "ICON-ICONE_24"].map((name) => `assets/sr3e/matrix_token/${name}.png`) });
        vi.stubGlobal("game", { settings: { set } });
        vi.stubGlobal("foundry", { applications: { apps: { FilePicker: { implementation: { browse } } } } });
        await saveMatrixTokenFolder("assets\\sr3e\\matrix_token\\");
        expect(browse).toHaveBeenCalledWith("data", "assets/sr3e/matrix_token");
        expect(set).toHaveBeenCalledWith("sr3e", "matrixTokenFolder", "assets/sr3e/matrix_token");
    });

    it("automatically selects the supplied pack only when every default image exists", async () => {
        vi.stubGlobal("game", { settings: { get: () => "auto" } });
        vi.stubGlobal("foundry", { utils: { getRoute: (path: string) => path } });
        vi.stubGlobal("Hooks", { callAll: vi.fn() });
        const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });
        vi.stubGlobal("fetch", fetch);
        await detectMatrixTokenFolder();
        expect(fetch).toHaveBeenCalledTimes(8);
        expect(matrixTokenFolder()).toBe("systems/sr3e/textures/matrix/private-pack");
        fetch.mockImplementation(async (path: string) => ({
            ok: path.startsWith("assets/"),
            status: path.startsWith("assets/") ? 200 : 404,
        }));
        await detectMatrixTokenFolder();
        expect(matrixTokenFolder()).toBe("assets/sr3e/matrix_token");
        fetch.mockResolvedValue({ ok: false, status: 404 });
        await detectMatrixTokenFolder();
        expect(matrixTokenFolder()).toBe("");
        fetch.mockResolvedValue({ ok: false, status: 403 });
        await expect(detectMatrixTokenFolder()).rejects.toThrow("HTTP 403");
    });

    it("does not override a manually configured folder", async () => {
        vi.stubGlobal("game", { settings: { get: () => "assets/custom" } });
        const fetch = vi.fn();
        vi.stubGlobal("fetch", fetch);
        await detectMatrixTokenFolder();
        expect(fetch).not.toHaveBeenCalled();
        expect(matrixTokenFolder()).toBe("assets/custom");
    });
});
