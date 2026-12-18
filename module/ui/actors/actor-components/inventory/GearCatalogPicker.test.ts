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
   getItemCatalogEntries: async () => [{
      uuid: "Item.gadget", name: "Gadget", type: "gadget", sourceKey: "world",
      sourceLabel: "World", resolve: resolveItem,
   }],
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
      placeholder: "Choose",
   } });
   await waitFor(() => expect(screen.getByRole("option", { name: "Gadget" })).toBeTruthy());
   await fireEvent.change(screen.getByRole("combobox"), { target: { value: "Item.gadget" } });
   await fireEvent.click(screen.getByRole("button", { name: "Add" }));
   await waitFor(() => expect(initiatePurchase).toHaveBeenCalledWith(undefined, actor, purchased, 10));
   expect(clone).toHaveBeenCalledWith({ "system.quantity": 1 }, { keepId: true });
});
