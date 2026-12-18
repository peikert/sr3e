// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { get, writable, type Writable } from "svelte/store";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import LanguageSkillEditorApp from "./LanguageSkillEditorApp.svelte";

const stores = new Map<string, Map<string, Writable<any>>>();

function store<T>(doc: object, path: string, initial?: T): Writable<T> {
    const id = (doc as { id: string }).id;
    let entries = stores.get(id);
    if (!entries) {
        entries = new Map();
        stores.set(id, entries);
    }
    if (!entries.has(path)) {
        const value = path.split(".").reduce<any>((current, key) => current?.[key], (doc as { system: unknown }).system);
        entries.set(path, writable(value ?? initial));
    }
    return entries.get(path)!;
}

vi.mock("../../../utilities/StoreManager.svelte", () => ({
    StoreManager: { Instance: {
        Subscribe: vi.fn(),
        Unsubscribe: vi.fn(),
        GetRWStore: store,
        GetShallowStore: store,
        GetFlagStore: (doc: { flags: Record<string, boolean> }, path: string) => writable(doc.flags[path] ?? false),
    } },
}));
vi.mock("../../../services/utilities", () => ({ localize: (key: string) => key, openFilePicker: vi.fn() }));

beforeEach(() => {
    stores.clear();
    vi.stubGlobal("CONFIG", { SR3E: { SKILL: { readwrite: "Read/Write" }, MODAL: {} } });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

it("allows separately advancing read/write and keeps it when language advances", async () => {
    const actor = {
        id: "actor",
        system: { attributes: { intelligence: { value: 4 } }, karma: { goodKarma: 30 }, creation: { languagePoints: 0 } },
        flags: { isShoppingState: true },
    };
    const skill = {
        id: "language", name: "German", img: "skill.png",
        system: { skillType: "language", languageSkill: { value: 4, specializations: [], readwrite: { value: 2, purchasedValue: 0, creationPurchases: [] } } },
    };
    class TestApp { requestCommit?: () => void }
    const app = new TestApp();
    render(LanguageSkillEditorApp, { props: { actor: actor as never, skill: skill as never, app } });
    const row = screen.getByText("Read/Write").parentElement!;
    expect(within(row).getByText("2")).toBeTruthy();
    await fireEvent.click(screen.getByRole("button", { name: "Increase Read/Write" }));
    expect(within(row).getByText("3")).toBeTruthy();
    await fireEvent.click(screen.getByRole("button", { name: "Increase skill" }));
    await fireEvent.click(screen.getByRole("button", { name: "Increase skill" }));
    expect(within(row).getByText("3")).toBeTruthy();
    app.requestCommit?.();
    expect(get(store<number>(skill, "languageSkill.readwrite.purchasedValue"))).toBe(3);
    expect(get(store<number>(actor, "karma.goodKarma"))).toBe(10);
});

it.each(["karma", "creation"])("preserves %s changes when the editor closes", async (mode) => {
    const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    class Application {
        element = { style: {} };
        async close(): Promise<this> { return this; }
    }
    vi.stubGlobal("foundry", { applications: { api: { ApplicationV2: Application, DialogV2: { confirm } } } });
    vi.stubGlobal("game", { i18n: { format: (_key: string, data: { cost: string }) => data.cost } });
    vi.stubGlobal("ui", { windows: {} });
    const { SkillEditorApp } = await import("../../../sheets/items/SkillEditorApp");
    const actor = {
        id: "actor",
        system: { attributes: { intelligence: { value: 4 } }, karma: { goodKarma: 30 }, creation: { languagePoints: 10 } },
        flags: mode === "karma" ? { isShoppingState: true } : { isCharacterCreation: true },
    };
    const skill = {
        id: "language", name: "German", img: "skill.png",
        system: { skillType: "language", languageSkill: { value: 4, specializations: [], readwrite: { purchasedValue: 0, creationPurchases: [] } } },
    };
    const app = new SkillEditorApp(actor as never, skill as never);
    render(LanguageSkillEditorApp, { props: { actor: actor as never, skill: skill as never, app } });
    await fireEvent.click(screen.getByRole("button", { name: "Increase skill" }));

    await app.close();
    if (mode === "karma") {
        expect(confirm).toHaveBeenCalledOnce();
        expect(get(store<number>(actor, "karma.goodKarma"))).toBe(30);
        await app.close();
        expect(confirm).toHaveBeenCalledTimes(2);
        expect(get(store<number>(actor, "karma.goodKarma"))).toBe(22);
    } else {
        expect(confirm).not.toHaveBeenCalled();
        expect(get(store<number>(actor, "creation.languagePoints"))).toBe(8);
    }
    cleanup();
    expect(get(store<number>(skill, "languageSkill.value"))).toBe(5);
});
