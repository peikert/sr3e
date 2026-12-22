// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

const openPrint = vi.hoisted(() => vi.fn());
const mountSvelte = vi.hoisted(() => vi.fn(() => ({})));
const baseDropItem = vi.hoisted(() => vi.fn((_event: DragEvent, _data: Record<string, unknown>) => undefined));
const purchase = vi.hoisted(() => vi.fn());
const creditStickTransfer = vi.hoisted(() => vi.fn());
vi.mock("../../services/printing/characterPrintPreview", () => ({ openCharacterPrint: openPrint }));
vi.mock("../../ui/actors/CharacterSheetApp.svelte", () => ({ default: {} }));
vi.mock("../../ui/actors/LootChestSheetApp.svelte", () => ({ default: "LootChestSheetApp" }));
vi.mock("../../ui/actors/injections/EditModeButton.svelte", () => ({ default: {} }));
vi.mock("../../ui/actors/injections/FinishCharacterCreationButton.svelte", () => ({ default: {} }));
vi.mock("../../ui/actors/injections/CharacterCreationManager.svelte", () => ({ default: {} }));
vi.mock("../../services/loot/lootService", () => ({ CHEST_FLAG: "lootChest" }));
vi.mock("../../services/economy/purchaseOfferFlow", () => ({ initiatePurchase: purchase }));
vi.mock("../../services/economy/creditStickLootRelay", () => ({ requestCreditStickLootTransfer: creditStickTransfer }));
vi.mock("svelte", async (importOriginal) => ({
    ...await importOriginal<typeof import("svelte")>(),
    mount: mountSvelte,
}));
vi.mock("./SR3EActorBase", () => ({
    SR3EActorBase: class {
        static DEFAULT_OPTIONS = { actions: { existingAction: () => {} } };
        document = { name: "Runner", prototypeToken: { actorLink: false }, getFlag: vi.fn(() => undefined) };
        form = document.createElement("form");
        apps: unknown[] = [];
        get actorDocument() { return this.document; }
        _getHeaderControls() { return [{ action: "configurePrototypeToken", label: "old", icon: "token" }]; }
        _onDropItem(event: DragEvent, data: Record<string, unknown>) { return baseDropItem(event, data); }
    },
}));

afterEach(() => {
    vi.unstubAllGlobals();
    openPrint.mockReset();
    mountSvelte.mockReset();
    baseDropItem.mockReset();
    purchase.mockReset();
});

describe("character sheet header controls", () => {
    it("shows the prototype label as Prototype", async () => {
        vi.stubGlobal("CONFIG", { SR3E: { PROTOTYPE: { label: "sr3e.prototype.label", revert: "sr3e.prototype.revert" } } });
        vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });
        const { default: CharacterActorSheet } = await import("./CharacterSheet");
        const sheet = new CharacterActorSheet({} as never);
        sheet.document.isToken = false;
        sheet.document.pack = null;
        sheet.document.prototypeToken = { actorLink: false };
        const header = document.createElement("header");

        sheet._injectPrototypeLabel(header);

        expect(header.querySelector(".sr3e-prototype-label")?.textContent).toBe("Prototype");
    });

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

describe("loot chest sheet", () => {
    it("mounts the inventory-only sheet for actors flagged as loot chests", async () => {
        vi.stubGlobal("foundry", { utils: { randomID: () => "sheet" } });
        vi.stubGlobal("CONFIG", { SR3E: { PROTOTYPE: { label: "prototype" } } });
        vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });
        mountSvelte.mockReturnValue({} as never);
        const { default: CharacterActorSheet } = await import("./CharacterSheet");
        class TestSheet extends CharacterActorSheet {
            replaceHTML(content: HTMLElement) { this._replaceHTML("", content, {} as never); }
            appCount() { return this.apps.length; }
        }
        const sheet = new TestSheet({} as never);
        sheet.document.getFlag = vi.fn(() => ({ userIds: [] }));
        const content = document.createElement("div");

        sheet.replaceHTML(content);

        expect(mountSvelte).toHaveBeenCalledWith("LootChestSheetApp", {
            target: content,
            props: { actor: sheet.document },
        });
        expect(sheet.appCount()).toBe(1);
    });

    it("transfers a Rats-Race credit stick drop to the target actor", async () => {
        vi.stubGlobal("game", { user: { isGM: false } });
        const { default: CharacterActorSheet } = await import("./CharacterSheet");
        class TestSheet extends CharacterActorSheet {
            drop(event: DragEvent, data: Record<string, unknown>) { return this._onDropItem(event, data); }
        }
        const sheet = new TestSheet({} as never);
        sheet.document.id = "target";
        await sheet.drop({} as DragEvent, {
            type: "Item",
            sr3eCreditStick: true,
            sourceActorId: "mudlark",
            itemId: "stick",
        });
        expect(creditStickTransfer).toHaveBeenCalledWith("mudlark", "stick", "target");
        expect(baseDropItem).not.toHaveBeenCalled();
    });

    it("uses the normal item drop rather than purchasing for a GM's chest", async () => {
        vi.stubGlobal("game", { user: { isGM: true } });
        const { default: CharacterActorSheet } = await import("./CharacterSheet");
        class TestSheet extends CharacterActorSheet {
            drop(event: DragEvent, data: Record<string, unknown>) { return this._onDropItem(event, data); }
        }
        const sheet = new TestSheet({} as never);
        sheet.document.getFlag = vi.fn(() => ({ userIds: [] }));
        const event = {} as DragEvent;
        const data = { type: "Item", uuid: "Item.weapon" };
        await sheet.drop(event, data);
        expect(baseDropItem).toHaveBeenCalledWith(event, data);
        expect(purchase).not.toHaveBeenCalled();
    });
});
