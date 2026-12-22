// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";

const children = vi.hoisted(() => ({ gear: vi.fn(), random: vi.fn() }));
vi.mock("./actor-components/inventory/GearTables.svelte", () => ({ default: children.gear }));
vi.mock("./actor-components/inventory/RandomInventory.svelte", () => ({ default: children.random }));
vi.mock("../../services/utilities", () => ({ localize: (key: string) => key }));
import LootChestSheetApp from "./LootChestSheetApp.svelte";

afterEach(() => {
   cleanup();
   vi.unstubAllGlobals();
   vi.clearAllMocks();
});

it("offers the generator and free catalog and keeps generated credit sticks visible", async () => {
   const callbacks = new Map<string, (item: unknown) => void>();
   vi.stubGlobal("Hooks", {
      on: (name: string, callback: (item: unknown) => void) => { callbacks.set(name, callback); return name; },
      off: vi.fn(),
   });
   vi.stubGlobal("game", { user: { isGM: true } });
   vi.stubGlobal("CONFIG", { SR3E: { TRANSACTION: { creditstick: "creditstick" } } });
   class Chest {
      id = "chest";
      items = { contents: [] as unknown[] };
   }
   const actor = new Chest();
   const openSheet = vi.fn();
   render(LootChestSheetApp, { props: { actor: actor as never } });

   expect(children.random.mock.calls[0]?.[1]).toMatchObject({ actor, chest: true });
   expect(children.gear.mock.calls[0]?.[1]).toMatchObject({ actor, freeItems: true });
   expect(screen.queryByText("creditstick")).toBeNull();

   const item = { id: "stick", type: "transaction", name: "Credstick", system: { isCreditStick: true, amount: 50 }, parent: actor, sheet: { render: openSheet } };
   actor.items.contents.push(item);
   callbacks.get("createItem")!(item);
   const button = await screen.findByRole("button", { name: /Credstick.*50/ });
   expect(screen.getByText("sr3e.loot.chestCreditNote")).toBeTruthy();
   await fireEvent.click(button);
   expect(openSheet).toHaveBeenCalledWith(true);
   actor.items.contents.length = 0;
   callbacks.get("deleteItem")!(item);
   await vi.waitFor(() => expect(screen.queryByText("creditstick")).toBeNull());
});
