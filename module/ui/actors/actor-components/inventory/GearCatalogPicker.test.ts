// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import GearCatalogPicker from "./GearCatalogPicker.svelte";
import { initiatePurchase } from "../../../../services/economy/purchaseOfferFlow";

const { resolveItem, clone } = vi.hoisted(() => {
   const clone = vi.fn();
   return { clone, resolveItem: vi.fn() };
});

vi.mock("../../../../utilities/StoreManager.svelte", () => ({
   StoreManager: { Instance: { Subscribe: vi.fn(), Unsubscribe: vi.fn() } },
}));
vi.mock("../../../../services/items/itemCatalog", () => ({
   getItemCatalogEntries: async () => [
      { uuid: "Item.gadget", name: "Gadget", type: "gadget", sourceKey: "world", sourceLabel: "World", resolve: resolveItem },
      { uuid: "Item.weapon", name: "Weapon", type: "weapon", sourceKey: "world", sourceLabel: "World", resolve: resolveItem },
   ],
}));
vi.mock("../../../../services/economy/purchaseOfferFlow", () => ({ initiatePurchase: vi.fn() }));

afterEach(() => {
   cleanup();
   vi.clearAllMocks();
});

it("adds exactly one gadget from a catalog entry without modifying the source", async () => {
   const purchased = { type: "gadget", system: { quantity: 1, commodity: { cost: 10, streetIndex: 1 } } };
   clone.mockReturnValue(purchased);
   resolveItem.mockResolvedValue({ type: "gadget", clone });
   const actor = { name: "Runner" };
   render(GearCatalogPicker, { props: {
      actor: actor as never, categories: [{ key: "gadget", label: () => "Gadgets", itemTypes: ["gadget"] }],
      placeholder: "Choose", allLabel: "All", categoryLabel: "Category",
   } });
   await waitFor(() => expect(screen.getByRole("option", { name: "Gadget" })).toBeTruthy());
   await fireEvent.change(screen.getByRole("combobox", { name: "Choose" }), { target: { value: "Item.gadget" } });
   await fireEvent.click(screen.getByRole("button", { name: "Add" }));
   await waitFor(() => expect(initiatePurchase).toHaveBeenCalledWith(undefined, actor, purchased, 10));
   expect(clone).toHaveBeenCalledWith({ "system.quantity": 1 }, { keepId: true });
});

it("adds priced gear directly when the chest allows free items", async () => {
   const copied = { _id: "original", folder: "folder", ownership: { default: 3 }, name: "Gadget", type: "gadget" };
   clone.mockReturnValue({ type: "gadget", system: { commodity: { cost: 10, streetIndex: 1 } }, toObject: () => ({ ...copied }) });
   resolveItem.mockResolvedValue({ type: "gadget", clone });
   const createEmbeddedDocuments = vi.fn(async () => [{}]);
   const actor = { name: "Chest", createEmbeddedDocuments };
   render(GearCatalogPicker, { props: {
      actor: actor as never, categories: [{ key: "gadget", label: () => "Gadgets", itemTypes: ["gadget"] }],
      placeholder: "Choose", allLabel: "All", categoryLabel: "Category", freeItems: true,
   } });
   await waitFor(() => expect(screen.getByRole("option", { name: "Gadget" })).toBeTruthy());
   await fireEvent.change(screen.getByRole("combobox", { name: "Choose" }), { target: { value: "Item.gadget" } });
   await fireEvent.click(screen.getByRole("button", { name: "Add" }));
   await waitFor(() => expect(createEmbeddedDocuments).toHaveBeenCalledOnce());
   expect(createEmbeddedDocuments).toHaveBeenCalledWith("Item", [{
      name: "Gadget", type: "gadget", flags: { sr3e: { itemCatalog: { uuid: "Item.gadget" } } },
   }]);
   expect(initiatePurchase).not.toHaveBeenCalled();
});

it("filters by category and adds an item on double-click", async () => {
   const source = { name: "Weapon", type: "weapon", toObject: () => ({ name: "Weapon", type: "weapon" }) };
   resolveItem.mockResolvedValue(source);
   const createEmbeddedDocuments = vi.fn(async () => [{}]);
   const actor = { name: "Runner", createEmbeddedDocuments };
   render(GearCatalogPicker, { props: {
      actor: actor as never,
      categories: [
         { key: "gadget", label: () => "Gadgets", itemTypes: ["gadget"] },
         { key: "weapon", label: () => "Weapons", itemTypes: ["weapon"] },
      ],
      placeholder: "Choose", allLabel: "All", categoryLabel: "Category",
   } });

   await waitFor(() => expect(screen.getByRole("option", { name: "Weapon" })).toBeTruthy());
   const categorySelect = screen.getByRole("combobox", { name: "Category" });
   const itemSelect = screen.getByRole("combobox", { name: "Choose" });
   await fireEvent.change(categorySelect, { target: { value: "weapon" } });
   expect(screen.queryByRole("option", { name: "Gadget" })).toBeNull();
   await fireEvent.change(itemSelect, { target: { value: "Item.weapon" } });
   await fireEvent.doubleClick(itemSelect);

   await waitFor(() => expect(createEmbeddedDocuments).toHaveBeenCalledWith("Item", [{
      name: "Weapon", type: "weapon", flags: { sr3e: { itemCatalog: { uuid: "Item.weapon" } } },
   }]));
});
