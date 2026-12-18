// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { writable } from "svelte/store";
import { afterEach, expect, it, vi } from "vitest";
import GearRow from "./GearRow.svelte";
import { GEAR_CATEGORIES } from "./gearCategories";

vi.mock("../../../../utilities/StoreManager.svelte", () => ({
   StoreManager: { Instance: {
      Subscribe: vi.fn(), Unsubscribe: vi.fn(),
      GetRWStore: (item: any, path: string) => writable(path === "name" ? item.name : ""),
      GetFlagStore: () => writable(false),
   } },
}));
vi.mock("../../../../services/utilities", () => ({ localize: (key: string) => key }));
vi.mock("../../../../services/combat/procedures/ammoService", () => ({ reloadWeapon: vi.fn() }));
vi.mock("../../../../services/combat/procedures/weaponAttack", () => ({ buildWeaponAttack: vi.fn() }));
vi.mock("../../../../services/combat/weaponSelection", () => ({ setSelectedWeapon: vi.fn(), selectedWeaponId: vi.fn() }));
vi.mock("../../../../services/combat/procedures/composerService.svelte", () => ({ openComposer: vi.fn() }));
vi.mock("../../../../services/combat/procedures/weaponMacro", () => ({ createWeaponRollMacro: vi.fn() }));

afterEach(() => {
   cleanup();
   vi.unstubAllGlobals();
});

it("updates the gadget quantity and displays the total weight and price", async () => {
   const listeners: Record<string, (item: unknown) => void> = {};
   vi.stubGlobal("Hooks", {
      on: (name: string, handler: (item: unknown) => void) => { listeners[name] = handler; return 1; },
      off: vi.fn(),
   });
   vi.stubGlobal("CONFIG", { SR3E: {
      GADGET: { quantity: "Quantity" },
      INVENTORY: { equipped: "Equipped" },
   } });
   const actor = { id: "actor" };
   class Gadget {
      id = "gadget";
      name = "Rope";
      type = "gadget";
      parent = actor;
      system = { type: "", quantity: 1, commodity: { cost: 50 }, portability: { weight: 2 } };
      update = vi.fn(async (changes: Record<string, number>) => {
         this.system.quantity = changes["system.quantity"]!;
         listeners.updateItem?.(this);
      });
   }
   const item = new Gadget();
   const columns = GEAR_CATEGORIES.find((category) => category.key === "gadget")!.columns;
   render(GearRow, { props: { actor: actor as never, item: item as never, columns, attributeColumnCount: columns.length } });
   const input = screen.getByRole("spinbutton", { name: "Quantity" }) as HTMLInputElement;
   await fireEvent.change(input, { target: { value: "3" } });
   await waitFor(() => expect(item.update).toHaveBeenCalledWith({ "system.quantity": 3 }));
   await waitFor(() => expect(screen.getByText("150")).toBeTruthy());
   expect(screen.getByText("6")).toBeTruthy();
   await fireEvent.change(input, { target: { value: "0" } });
   expect(input.value).toBe("3");
   expect(item.update).toHaveBeenCalledTimes(1);
});
