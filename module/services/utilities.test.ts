import { afterEach, describe, expect, it, vi } from "vitest";
import { pickImagePath } from "./utilities";

const pickerConstructor = vi.fn();

class MockFilePicker {
    callback?: (path: string) => void;
    render = vi.fn(() => this.callback?.("selected.png"));

    constructor(options: object) {
        pickerConstructor(options);
    }
}

afterEach(() => {
    pickerConstructor.mockClear();
    vi.unstubAllGlobals();
});

describe("pickImagePath", () => {
    it("opens the image picker in tile mode when requested", async () => {
        vi.stubGlobal("foundry", {
            applications: { apps: { FilePicker: { implementation: MockFilePicker } } },
        });

        await expect(pickImagePath("current.png", "tiles")).resolves.toBe("selected.png");

        expect(pickerConstructor).toHaveBeenCalledWith({
            type: "image",
            current: "current.png",
            displayMode: "tiles",
        });
    });

    it("keeps the default display mode when none is requested", async () => {
        vi.stubGlobal("foundry", {
            applications: { apps: { FilePicker: { implementation: MockFilePicker } } },
        });

        await expect(pickImagePath("current.png")).resolves.toBe("selected.png");

        expect(pickerConstructor).toHaveBeenCalledWith({
            type: "image",
            current: "current.png",
        });
    });
});
