// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MetamagicApp from "./MetamagicApp.svelte";

vi.mock("../../services/utilities", () => ({ openFilePicker: vi.fn() }));
vi.mock("../../sheets/JournalSearchApp", () => ({ default: class {} }));
vi.mock("../../documents/SR3EItem", () => ({ default: class {} }));

beforeEach(() => {
   vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });
   vi.stubGlobal("ui", { notifications: { error: vi.fn() } });
});

afterEach(() => {
   cleanup();
   vi.unstubAllGlobals();
});

it("saves the name and the explicit shielding technique", async () => {
   const item = { name: "Technique", img: "image.png", system: { technique: "other", journalId: "" }, update: vi.fn().mockResolvedValue(undefined) };
   render(MetamagicApp, { props: { item: item as never } });

   await fireEvent.change(screen.getByRole("textbox", { name: "sr3e.metamagic.name" }), { target: { value: "Abschirmung" } });
   await waitFor(() => expect(item.update).toHaveBeenCalledWith({ name: "Abschirmung" }));
   await fireEvent.change(screen.getByRole("combobox"), { target: { value: "shielding" } });
   await waitFor(() => expect(item.update).toHaveBeenCalledWith({ "system.technique": "shielding" }));
});

it("displays legacy catalog descriptions and identifies shielding", async () => {
   const item = { type: "metamagical_technique", name: "Abschirmung", img: "image.png", system: { technique: "", englishName: "Shielding", description: "Test", journalId: "" }, update: vi.fn().mockResolvedValue(undefined) };
   render(MetamagicApp, { props: { item: item as never } });

   expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("shielding");
   expect((screen.getByRole("textbox", { name: "sr3e.metamagic.description" }) as HTMLTextAreaElement).value).toBe("Test");
   await fireEvent.change(screen.getByRole("combobox"), { target: { value: "other" } });
   await waitFor(() => expect(item.update).toHaveBeenCalledWith({ "system.technique": "other" }));
});
