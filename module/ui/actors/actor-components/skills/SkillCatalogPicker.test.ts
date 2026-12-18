// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/svelte";
import { writable } from "svelte/store";
import { afterEach, expect, it, vi } from "vitest";
import SkillCatalogPicker from "./SkillCatalogPicker.svelte";

vi.mock("../../../../utilities/StoreManager.svelte", () => ({
   StoreManager: { Instance: {
      Subscribe: vi.fn(),
      Unsubscribe: vi.fn(),
      GetFlagStore: () => writable(true),
   } },
}));

vi.mock("../../../../services/skills/skillCatalog", () => ({
   listSkillCatalogEntries: () => [
      { id: "german", uuid: "Item.german", name: "Deutsch", system: { skillType: "language" } },
      { id: "german-rw", uuid: "Item.german-rw", name: "Deutsch L/S", system: { skillType: "language" } },
      { id: "english-rw", uuid: "Item.english-rw", name: "English l / s  ", system: { skillType: "language" } },
      { id: "sign", uuid: "Item.sign", name: "Zeichensprache", system: { skillType: "language" } },
      { id: "active", uuid: "Item.active", name: "Skill L/S", system: { skillType: "active" } },
   ],
   skillCatalogUuid: () => null,
}));

afterEach(cleanup);

it("hides separate L/S entries only when choosing a language", () => {
   const actor = { items: { contents: [] } };
   const view = render(SkillCatalogPicker, { props: { actor: actor as never, category: "language" } });
   let select = screen.getByRole("combobox", { name: "Select a skill from the global catalog" });
   expect(within(select).getByRole("option", { name: "Deutsch" })).toBeTruthy();
   expect(within(select).getByRole("option", { name: "Zeichensprache" })).toBeTruthy();
   expect(within(select).queryByRole("option", { name: "Deutsch L/S" })).toBeNull();
   expect(within(select).queryByRole("option", { name: /English l/ })).toBeNull();

   view.unmount();
   render(SkillCatalogPicker, { props: { actor: actor as never, category: "active" } });
   select = screen.getByRole("combobox", { name: "Select a skill from the global catalog" });
   expect(within(select).getByRole("option", { name: "Skill L/S" })).toBeTruthy();
});
