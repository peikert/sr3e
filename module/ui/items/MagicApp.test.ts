// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MagicApp from "./MagicApp.svelte";

vi.mock("../../services/utilities", () => ({ localize: (value: string) => value, openFilePicker: vi.fn() }));
vi.mock("../../sheets/JournalSearchApp", () => ({ default: class {} }));
vi.mock("../../documents/SR3EItem", () => ({ default: class {} }));

beforeEach(() => {
    vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });
    vi.stubGlobal("ui", { notifications: { error: vi.fn() } });
    vi.stubGlobal("CONFIG", { SR3E: {
        MAGIC: {
            archetype: "Archetype", priority: "Priority", magicianType: "Type", tradition: "Tradition",
            aspect: "Aspect", drainResistanceAttribute: "Drain", canAstrallyProject: "Projection",
            totem: "Totem", shamannote: "Totem", spellModifiers: "Spell modifiers",
            bonusDice: "Dice", targetModifier: "TN", saveError: "Error",
        },
        ARCHETYPES: { magician: "Magician", adept: "Adept" },
        MAGICIAN_TYPES: { fullmage: "Full" }, TRADITIONS: { shamanic: "Shamanic" },
        ASPECTS: {}, RESISTANCE_ATTRIBUTES: {},
        SPELL_CATEGORIES: { combat: "Combat", detection: "Detection" },
    } });
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("saves independent signed category modifiers on the item", async () => {
    const item = {
        name: "Shaman", img: "image.png",
        system: {
            awakened: { archetype: "magician", priority: "A" },
            magicianData: { magicianType: "fullmage", tradition: "shamanic", aspect: "", totem: "", spellModifiers: [] },
        },
        update: vi.fn().mockResolvedValue(undefined),
    };
    render(MagicApp, { props: { item: item as never } });
    await fireEvent.change(screen.getByLabelText("Combat: Dice"), { target: { value: "2" } });
    await waitFor(() => expect(item.update).toHaveBeenCalledWith(
        { "system.magicianData.spellModifiers": [{ category: "combat", dice: 2, targetNumber: 0 }] },
        { render: false },
    ));
    await fireEvent.change(screen.getByLabelText("Combat: TN"), { target: { value: "-1" } });
    await waitFor(() => expect(item.update).toHaveBeenLastCalledWith(
        { "system.magicianData.spellModifiers": [{ category: "combat", dice: 2, targetNumber: -1 }] },
        { render: false },
    ));
});
