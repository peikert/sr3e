// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

const openPrint = vi.hoisted(() => vi.fn());
vi.mock("../../services/printing/characterPrintPreview", () => ({ openCharacterPrint: openPrint }));
vi.mock("../../ui/actors/CharacterSheetApp.svelte", () => ({ default: {} }));
vi.mock("../../ui/combat/RollComposerComponent.svelte", () => ({ default: {} }));
vi.mock("../../ui/actors/injections/EditModeButton.svelte", () => ({ default: {} }));
vi.mock("../../ui/actors/injections/FinishCharacterCreationButton.svelte", () => ({ default: {} }));
vi.mock("../../ui/actors/injections/CharacterCreationManager.svelte", () => ({ default: {} }));
vi.mock("./SR3EActorBase", () => ({
    SR3EActorBase: class {
        static DEFAULT_OPTIONS = { actions: { existingAction: () => {} } };
        document = { name: "Runner", prototypeToken: { actorLink: false } };
        get actorDocument() { return this.document; }
        _getHeaderControls() { return [{ action: "configurePrototypeToken", label: "old", icon: "token" }]; }
    },
}));

afterEach(() => {
    vi.unstubAllGlobals();
    openPrint.mockReset();
});

describe("character sheet header controls", () => {
    it("adds a print action to the menu and passes the current actor to the preview", async () => {
        vi.stubGlobal("foundry", { utils: { randomID: () => "sheet" } });
        vi.stubGlobal("CONFIG", { SR3E: { PROTOTYPE: { label: "prototype" } } });
        vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });
        const { default: CharacterActorSheet } = await import("./CharacterSheet");
        class TestSheet extends CharacterActorSheet {
            controls() { return this._getHeaderControls(); }
        }
        const sheet = new TestSheet({} as never);
        const controls = sheet.controls();
        expect(controls).toContainEqual({ action: "printCharacter", icon: "fa-solid fa-print", label: "sr3e.print.preview" });
        expect(controls).toContainEqual({ action: "configurePrototypeToken", label: "Prototype", icon: "token" });
        const actions = CharacterActorSheet.DEFAULT_OPTIONS.actions;
        actions.printCharacter.call(sheet);
        expect(openPrint).toHaveBeenCalledWith(sheet.document);
    });
});
