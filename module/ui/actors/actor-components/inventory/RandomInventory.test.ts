// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import RandomInventory from "./RandomInventory.svelte";
import { loadLootProfiles } from "../../../../services/items/randomInventory";

vi.mock("../../../../services/items/itemCatalog", () => ({ getItemCatalogEntries: vi.fn(async () => []) }));
vi.mock("../../../../services/utilities", () => ({ localize: (key: string) => key }));
vi.mock("../../../../services/items/randomInventory", async (importOriginal) => ({
   ...await importOriginal<typeof import("../../../../services/items/randomInventory")>(),
   loadLootProfiles: vi.fn(async () => [{
      id: "profile", name: "Test", slots: [
         { id: "keys", chance: 1, choices: [
            { key: "keys", kind: "gadget", weight: 1, name: "Keys", aliases: [] },
            { key: "keycard", kind: "gadget", weight: 1, name: "Keycard", aliases: [] },
         ] },
         { id: "money", chance: 1, choices: [{ key: "creditstick", kind: "credit", weight: 1, name: "Credstick", aliases: [], min: 10, max: 10 }] },
      ],
   }]),
}));

afterEach(() => {
   cleanup();
   vi.unstubAllGlobals();
   vi.clearAllMocks();
});

describe("random inventory preview", () => {
   it("edits and removes results before creating embedded items", async () => {
      vi.stubGlobal("game", { user: { isGM: true } });
      vi.stubGlobal("ui", { notifications: { error: vi.fn() } });
      const createEmbeddedDocuments = vi.fn(async (_type: string, items: unknown[]) => items);
      const actor = { type: "character", isOwner: true, items: { contents: [] }, createEmbeddedDocuments };
      render(RandomInventory, { props: { actor: actor as never } });
      await fireEvent.click(screen.getByText("sr3e.inventory.lootTitle"));
      await waitFor(() => expect(screen.getByText("Test")).toBeTruthy());
      await fireEvent.click(screen.getByText("sr3e.inventory.lootGenerate"));
      expect(createEmbeddedDocuments).not.toHaveBeenCalled();
      await fireEvent.input(screen.getAllByLabelText("sr3e.inventory.lootName")[0]!, { target: { value: "Office keys" } });
      await fireEvent.click(screen.getAllByText("sr3e.inventory.lootRemove")[1]!);
      await fireEvent.click(screen.getByText("sr3e.inventory.lootAdd"));
      await waitFor(() => expect(createEmbeddedDocuments).toHaveBeenCalledOnce());
      expect(createEmbeddedDocuments).toHaveBeenCalledWith("Item", [
         expect.objectContaining({ name: "Office keys", type: "gadget" }),
      ]);
   });

   it("reports unavailable profiles and allows retry", async () => {
      vi.stubGlobal("game", { user: { isGM: true } });
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(loadLootProfiles).mockRejectedValueOnce(new Error("missing pack"));
      const actor = { type: "character", isOwner: true, items: { contents: [] } };
      render(RandomInventory, { props: { actor: actor as never } });
      await fireEvent.click(screen.getByText("sr3e.inventory.lootTitle"));
      await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("sr3e.inventory.lootProfileError"));
      await fireEvent.click(screen.getByText("sr3e.inventory.lootReload"));
      await waitFor(() => expect(screen.getByText("Test")).toBeTruthy());
      vi.restoreAllMocks();
   });

   it("adds multiple choices from one slot and a custom item without overwriting the preview", async () => {
      vi.stubGlobal("game", { user: { isGM: true } });
      vi.stubGlobal("ui", { notifications: { error: vi.fn() } });
      const createEmbeddedDocuments = vi.fn(async (_type: string, items: unknown[]) => items);
      const actor = { type: "character", isOwner: true, items: { contents: [] }, createEmbeddedDocuments };
      render(RandomInventory, { props: { actor: actor as never } });
      await fireEvent.click(screen.getByText("sr3e.inventory.lootTitle"));
      await waitFor(() => expect(screen.getByText("Test")).toBeTruthy());
      const choose = screen.getByLabelText("sr3e.inventory.lootChooseItem");
      await fireEvent.change(choose, { target: { value: "0:0" } });
      await fireEvent.click(screen.getAllByText("sr3e.inventory.lootAddPreview")[0]!);
      await fireEvent.change(choose, { target: { value: "0:1" } });
      await fireEvent.click(screen.getAllByText("sr3e.inventory.lootAddPreview")[0]!);
      await fireEvent.change(choose, { target: { value: "1:0" } });
      await fireEvent.click(screen.getAllByText("sr3e.inventory.lootAddPreview")[0]!);
      await fireEvent.input(screen.getByLabelText("sr3e.inventory.lootCustomItem"), { target: { value: "  Ticket  " } });
      await fireEvent.click(screen.getAllByText("sr3e.inventory.lootAddPreview")[1]!);
      expect(screen.getAllByLabelText("sr3e.inventory.lootName")).toHaveLength(4);
      expect(screen.getAllByText("sr3e.inventory.lootReroll")).toHaveLength(3);
      await fireEvent.click(screen.getByText("sr3e.inventory.lootAdd"));
      await waitFor(() => expect(createEmbeddedDocuments).toHaveBeenCalledOnce());
      expect(createEmbeddedDocuments).toHaveBeenCalledWith("Item", [
         expect.objectContaining({ name: "Keys", type: "gadget" }),
         expect.objectContaining({ name: "Keycard", type: "gadget" }),
         expect.objectContaining({ name: "Credstick", type: "transaction", system: expect.objectContaining({ amount: 10 }) }),
         expect.objectContaining({ name: "Ticket", type: "gadget", flags: { sr3e: { isEquipped: true } } }),
      ]);
   });

   it("rejects manual items already present in the preview or on the actor", async () => {
      vi.stubGlobal("game", { user: { isGM: true } });
      const actor = { type: "character", isOwner: true, items: { contents: [{ name: "Keys", getFlag: () => undefined }] } };
      render(RandomInventory, { props: { actor: actor as never } });
      await fireEvent.click(screen.getByText("sr3e.inventory.lootTitle"));
      await waitFor(() => expect(screen.getByText("Test")).toBeTruthy());
      await fireEvent.change(screen.getByLabelText("sr3e.inventory.lootChooseItem"), { target: { value: "0:0" } });
      await fireEvent.click(screen.getAllByText("sr3e.inventory.lootAddPreview")[0]!);
      expect(screen.getByRole("alert").textContent).toBe("sr3e.inventory.lootDuplicate");
      await fireEvent.input(screen.getByLabelText("sr3e.inventory.lootCustomItem"), { target: { value: "Ticket" } });
      await fireEvent.click(screen.getAllByText("sr3e.inventory.lootAddPreview")[1]!);
      await fireEvent.input(screen.getByLabelText("sr3e.inventory.lootCustomItem"), { target: { value: " ticket " } });
      await fireEvent.click(screen.getAllByText("sr3e.inventory.lootAddPreview")[1]!);
      expect(screen.getByRole("alert").textContent).toBe("sr3e.inventory.lootDuplicate");
      expect(screen.getAllByLabelText("sr3e.inventory.lootName")).toHaveLength(1);
   });

   it("warns that a chest's generated credit sticks cannot be looted", async () => {
      vi.stubGlobal("game", { user: { isGM: true } });
      vi.stubGlobal("ui", { notifications: { error: vi.fn() } });
      const createEmbeddedDocuments = vi.fn(async (_type: string, items: unknown[]) => items);
      const actor = { type: "character", isOwner: true, items: { contents: [] }, createEmbeddedDocuments };
      render(RandomInventory, { props: { actor: actor as never, chest: true } });
      await fireEvent.click(screen.getByText("sr3e.inventory.lootTitle"));
      await waitFor(() => expect(screen.getByText("Test")).toBeTruthy());
      await fireEvent.change(screen.getByLabelText("sr3e.inventory.lootChooseItem"), { target: { value: "1:0" } });
      await fireEvent.click(screen.getAllByText("sr3e.inventory.lootAddPreview")[0]!);
      expect(screen.getByText("sr3e.loot.chestCreditNote")).toBeTruthy();
      await fireEvent.click(screen.getByText("sr3e.inventory.lootAdd"));
      await waitFor(() => expect(createEmbeddedDocuments).toHaveBeenCalledWith("Item", [
         expect.objectContaining({ type: "transaction", system: expect.objectContaining({ isCreditStick: true, amount: 10 }) }),
      ]));
   });
});
