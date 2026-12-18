// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MatrixProgramApp from "./MatrixProgramApp.svelte";

vi.mock("../../documents/SR3EItem", () => ({ default: class {} }));
vi.mock("../common-components/Commodity.svelte", async () => ({ default: (await import("../common-components/ItemSheetComponent.svelte")).default }));
vi.mock("../common-components/Portability.svelte", async () => ({ default: (await import("../common-components/ItemSheetComponent.svelte")).default }));
vi.mock("../common-components/GadgetViewer.svelte", async () => ({ default: (await import("../common-components/ItemSheetComponent.svelte")).default }));
vi.mock("../common-components/JournalViewer.svelte", async () => ({ default: (await import("../common-components/ItemSheetComponent.svelte")).default }));

beforeEach(() => {
    vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });
    vi.stubGlobal("CONFIG", { SR3E: {
        MATRIX_PROGRAM: { tnModifier: "modifier", rating: "rating", size: "size", isSleaze: "sleaze", utilityType: "type" },
        GADGET_TYPES: { patch: "patch" },
    } });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("MatrixProgramApp compendium templates", () => {
    it("shows imported setup details and preserves the mapped operation type", () => {
        const item = {
            name: "Schmöker", img: "", update: vi.fn(),
            system: { utilityType: "browse", isSleaze: false, rating: 0, size: 0, tnModifier: { value: 0 } },
            flags: { "sr3-compendium": { matrixUtility: { englishName: "Browse", category: "", multiplier: "1", description: "Locate an access node." } } },
        };
        render(MatrixProgramApp, { props: { item: item as never } });

        expect((screen.getByLabelText("type") as HTMLSelectElement).value).toBe("browse");
        expect(screen.getByText("sr3e.matrixProgram.setupHint")).toBeTruthy();
        expect(screen.getByText("sr3e.matrixProgram.englishName: Browse")).toBeTruthy();
        expect(screen.getByText("sr3e.matrixProgram.multiplier: 1")).toBeTruthy();
        expect(screen.getByText("Locate an access node.")).toBeTruthy();
        expect(item.update).not.toHaveBeenCalled();
    });

    it("keeps an untyped extra unassigned and explains its unsupported rules", async () => {
        const item = {
            name: "Medie", img: "", update: vi.fn().mockResolvedValue(undefined),
            system: { utilityType: "", isSleaze: false, rating: 0, size: 0, tnModifier: { value: 0 } },
            flags: { "sr3-compendium": { matrixUtility: { englishName: "Medic", category: "Defensive", multiplier: "4", description: "Repairs the icon." } } },
        };
        render(MatrixProgramApp, { props: { item: item as never } });

        const type = screen.getByLabelText("type") as HTMLSelectElement;
        expect(type.value).toBe("");
        expect(within(type).getAllByRole("option")).toHaveLength(9);
        expect(screen.getByText("sr3e.matrixProgram.additionalUtilityHint")).toBeTruthy();
        expect(screen.getByText("sr3e.matrixProgram.category: Defensive")).toBeTruthy();
        expect(item.update).not.toHaveBeenCalled();
        await fireEvent.change(type, { target: { value: "analysis" } });
        expect(item.update).toHaveBeenCalledWith({ "system.utilityType": "analysis" });
    });

    it("explains the detection-factor effect of untyped Sleaze", () => {
        const item = {
            name: "Schleicher", img: "", update: vi.fn(),
            system: { utilityType: "", isSleaze: true, rating: 0, size: 0, tnModifier: { value: 0 } },
            flags: { "sr3-compendium": { matrixUtility: { englishName: "Sleaze" } } },
        };
        render(MatrixProgramApp, { props: { item: item as never } });

        expect(screen.getByText("sr3e.matrixProgram.sleazeHint")).toBeTruthy();
        expect((screen.getByLabelText("type") as HTMLSelectElement).value).toBe("");
        expect(item.update).not.toHaveBeenCalled();
    });
});
