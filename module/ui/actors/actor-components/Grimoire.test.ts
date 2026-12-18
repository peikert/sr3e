// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { writable } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Grimoire from "./Grimoire.svelte";
import { currentMagicDefense, deactivateMagicDefense } from "../../../services/spells/magicDefenseManager";

vi.mock("../../../utilities/StoreManager.svelte", () => ({
   StoreManager: { Instance: {
      Subscribe: vi.fn(),
      Unsubscribe: vi.fn(),
      GetFlagStore: (_doc: unknown, key: string) => writable(key === "isEditMode"),
      GetSimpleStatROStore: () => writable(1),
      GetRWStore: (doc: { name?: string }, key: string) => writable(key === "name" ? doc.name : 0),
   } },
}));
vi.mock("../../../services/utilities", () => ({ localize: (key: string) => key }));
vi.mock("../../../services/magic/adeptPowerPoints", () => ({ getAdeptMagicItem: () => null }));
vi.mock("../../../sheets/actors/BuyPowerPointsDialogApp", () => ({ BuyPowerPointsDialogApp: class {} }));
vi.mock("../../../sheets/actors/SpendPowerPointsDialogApp", () => ({ SpendPowerPointsDialogApp: class {} }));
vi.mock("../../../sheets/actors/MagicDefenseDialogApp", () => ({ MagicDefenseDialogApp: class {} }));
vi.mock("../../../services/spells/magicDefenseManager", () => ({
   currentMagicDefense: vi.fn(() => ({ spellDefense: null, shielding: null, sorcerySpent: 0 })),
   deactivateMagicDefense: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../../../services/combat/procedures/composerService.svelte", () => ({ openComposer: vi.fn() }));
vi.mock("../../../services/combat/procedures/spellcastingSetup", () => ({ buildSpellcastingSetup: vi.fn(), canStartSpellcasting: vi.fn() }));
vi.mock("../../../services/combat/procedures/simpleSetups", () => ({ buildAttributeSetup: vi.fn() }));
vi.mock("../../../services/spells/spellFetish", () => ({ hasAttachedFetish: vi.fn(), canCastWithAttachedFetish: vi.fn() }));

let packs: Map<string, unknown>;

beforeEach(() => {
   vi.clearAllMocks();
   packs = new Map();
   vi.stubGlobal("Hooks", { on: vi.fn(() => 1), off: vi.fn() });
   vi.stubGlobal("game", {
      i18n: { localize: (key: string) => key },
      items: { contents: [] },
      packs,
   });
   vi.stubGlobal("CONFIG", { SR3E: {
      SPELL: { spell: "Spell", type: "Type", category: "Category", drainDamageLevel: "Drain" },
      FOCUS: { force: "Force" },
      ADEPT_POWER: { adeptpower: "Adept", isActive: "Active", rating: "Rating", powerPointCost: "Cost" },
   } });
   vi.stubGlobal("foundry", { applications: { api: { DialogV2: { confirm: vi.fn().mockResolvedValue(true) } } } });
   vi.stubGlobal("ui", { notifications: { error: vi.fn(), warn: vi.fn() } });
});

afterEach(() => {
   cleanup();
   vi.unstubAllGlobals();
});

describe("grimoire metamagic", () => {
   it("shows active defenses and deactivates them directly from the grimoire", async () => {
      vi.mocked(currentMagicDefense).mockReturnValue({
         spellDefense: { tokenUuids: ["Scene.s.Token.t"], sorcery: 2, spellPool: 1 },
         shielding: { tokenUuids: ["Scene.s.Token.u"], sorcery: 1, spellPool: 2 },
         sorcerySpent: 0,
      });
      const actor = {
         id: "mage",
         items: { contents: [] },
         testUserPermission: () => true,
      };
      render(Grimoire, { props: { actor: actor as never, items: [] } });
      expect(screen.getByText("Spruchabwehr aktiv · 2 Hexerei / 1 Zauberpool")).toBeTruthy();
      expect(screen.getByText("Abschirmung aktiv · 1 Hexerei / 2 Zauberpool")).toBeTruthy();
      await fireEvent.click(screen.getByRole("button", { name: "Spruchabwehr beenden" }));
      await waitFor(() => expect(deactivateMagicDefense).toHaveBeenCalledWith(actor, "spellDefense"));
      expect(screen.queryByText("Spruchabwehr aktiv · 2 Hexerei / 1 Zauberpool")).toBeNull();
      expect(screen.getByText("Abschirmung aktiv · 1 Hexerei / 2 Zauberpool")).toBeTruthy();
   });

   it("offers and adds techniques from the existing compendium type", async () => {
      const source = { _id: "shield", name: "Abschirmung", type: "metamagical_technique", system: { englishName: "Shielding", description: "Test" } };
      const pack = {
         documentName: "Item",
         collection: "sr3-compendium.items",
         metadata: { label: "Shadowrun Items" },
         getIndex: vi.fn().mockResolvedValue([{ _id: "shield", name: "Abschirmung", type: "metamagical_technique" }]),
         getDocument: vi.fn().mockResolvedValue({ toObject: () => structuredClone(source) }),
      };
      packs.set("sr3-compendium.items", pack);
      const actor = {
         items: { contents: [] },
         createEmbeddedDocuments: vi.fn().mockResolvedValue([{}]),
      };
      render(Grimoire, { props: { actor: actor as never, items: [] } });
      const select = screen.getByRole("combobox", { name: "sr3e.metamagic.catalog" });
      await waitFor(() => expect(within(select).getByRole("option", { name: "Abschirmung" })).toBeTruthy());
      await fireEvent.change(select, { target: { value: "sr3-compendium.items.shield" } });
      await fireEvent.click(within(select.parentElement!).getByRole("button", { name: "Add from catalog" }));
      await waitFor(() => expect(actor.createEmbeddedDocuments).toHaveBeenCalledOnce());
      expect(actor.createEmbeddedDocuments).toHaveBeenCalledWith("Item", [
         { name: "Abschirmung", type: "metamagical_technique", system: source.system, flags: { sr3e: { itemCatalog: { uuid: "sr3-compendium.items.shield" } } } },
      ]);
      expect(screen.queryByRole("button", { name: "sr3e.metamagic.create" })).toBeNull();
   });

   it("lists metamagics separately and offers edit and delete", async () => {
      const item = { id: "shield", name: "Shielding", type: "metamagical_technique", system: {}, sheet: { render: vi.fn() } };
      const actor = { items: { contents: [item] }, deleteEmbeddedDocuments: vi.fn() };
      render(Grimoire, { props: { actor: actor as never, items: [item] as never } });
      const row = screen.getByText("Shielding").closest("tr")!;
      expect(within(row).getAllByRole("cell")).toHaveLength(1);
      await fireEvent.click(within(row).getByRole("button", { name: "Edit" }));
      expect(item.sheet.render).toHaveBeenCalledWith(true);
      await fireEvent.click(within(row).getByRole("button", { name: "Delete" }));
      await waitFor(() => expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["shield"]));
   });
});
