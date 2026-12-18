// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import MatrixProgramCard from "./MatrixProgramCard.svelte";

const mocks = vi.hoisted(() => ({
    state: { isOpen: true, programModifiers: [] },
    toggle: vi.fn(),
}));
vi.mock("../../../services/combat/procedures/composerService.svelte", () => ({
    getComposerState: () => mocks.state,
    toggleComposerProgramModifier: mocks.toggle,
}));

vi.stubGlobal("Hooks", { on: vi.fn(() => 1), off: vi.fn() });
vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("MatrixProgramCard", () => {
    it.each([3, -3])("shows and applies %i as a TN reduction", async (value) => {
        render(MatrixProgramCard, {
            props: {
                actor: { id: "actor" } as never,
                program: { id: "program", name: "Utility", system: { tnModifier: { value } } } as never,
            },
        });

        await fireEvent.click(screen.getByRole("button", { name: "-3" }));
        expect(mocks.toggle).toHaveBeenCalledWith("actor", { id: "program-program", name: "Utility", value: -3 });
    });

    it("does not offer an untyped compendium utility as a generic TN modifier", () => {
        render(MatrixProgramCard, {
            props: {
                actor: { id: "actor" } as never,
                program: {
                    id: "medic", name: "Medic",
                    system: { utilityType: "", tnModifier: { value: 3 } },
                    flags: { "sr3-compendium": { matrixUtility: { englishName: "Medic", category: "Defensive" } } },
                } as never,
            },
        });

        expect(screen.queryByRole("button", { name: "-3" })).toBeNull();
        expect(screen.getByTitle("sr3e.matrixProgram.additionalUtilityHint").textContent).toBe("-3");
        expect(mocks.toggle).not.toHaveBeenCalled();
    });
});
