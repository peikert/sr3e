// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { writable } from "svelte/store";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import GadgetApp from "./GadgetApp.svelte";

vi.mock("../../documents/SR3EItem", () => ({ default: class {} }));
vi.mock("../common-components/Commodity.svelte", async () => ({ default: (await import("../common-components/ItemSheetComponent.svelte")).default }));
vi.mock("../common-components/Portability.svelte", async () => ({ default: (await import("../common-components/ItemSheetComponent.svelte")).default }));
vi.mock("../common-components/ActiveEffectsViewer.svelte", async () => ({ default: (await import("../common-components/ItemSheetComponent.svelte")).default }));
vi.mock("../common-components/JournalViewer.svelte", async () => ({ default: (await import("../common-components/ItemSheetComponent.svelte")).default }));
vi.mock("../../services/gadgets/gadgetTargets", () => ({
    gadgetTargetOptions: () => [{ value: "general", label: "General" }],
    normalizeGadgetTargetItemType: (type: string) => type,
}));
vi.mock("../../utilities/StoreManager.svelte", () => ({
    StoreManager: { Instance: {
        Subscribe: vi.fn(),
        Unsubscribe: vi.fn(),
        GetRWStore: (item: { system: Record<string, unknown> }, key: string) => writable(item.system[key]),
    } },
}));

beforeEach(() => {
    vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });
    vi.stubGlobal("CONFIG", { SR3E: { GADGET: { type: "Type", quantity: "Quantity", category: "Category" }, EFFECTS: { effectview: "Effects" } } });
    vi.stubGlobal("ui", { notifications: { error: vi.fn() } });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

it("displays and saves the gadget category", async () => {
    const item = { name: "Survival-Kit", img: "", system: { type: "general", category: "Überleben" }, update: vi.fn().mockResolvedValue(undefined) };
    render(GadgetApp, { props: { item: item as never } });

    const category = screen.getByLabelText("Category") as HTMLInputElement;
    expect(category.value).toBe("Überleben");
    await fireEvent.change(category, { target: { value: "Elektronik" } });
    expect(item.update).toHaveBeenCalledWith({ "system.category": "Elektronik" });
});

it("restores the saved category and reports a failed update", async () => {
    const item = { name: "Survival-Kit", img: "", system: { type: "general", category: "Überleben" }, update: vi.fn().mockRejectedValue(new Error("failed")) };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
        render(GadgetApp, { props: { item: item as never } });
        const category = screen.getByLabelText("Category") as HTMLInputElement;
        await fireEvent.change(category, { target: { value: "Elektronik" } });
        expect(category.value).toBe("Überleben");
        expect(ui.notifications.error).toHaveBeenCalled();
    } finally {
        log.mockRestore();
    }
});
