// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import MagicDefenseDialog from "./MagicDefenseDialog.svelte";
import { currentMagicDefense, selectableDefenseTokens } from "../../services/spells/magicDefenseManager";

vi.mock("../../services/spells/magicDefenseManager", () => ({
    currentMagicDefense: vi.fn(() => ({ spellDefense: null, shielding: null, sorcerySpent: 0 })),
    magicDefenseResources: () => ({ sorcery: 8, sorceryRating: 3, spellPoolAvailable: 6, initiationGrade: 2, hasShielding: true }),
    selectableDefenseTokens: vi.fn(() => [
        { uuid: "one", name: "One" }, { uuid: "two", name: "Two" }, { uuid: "three", name: "Three" },
    ]),
}));

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
});

it("configures shared dice for two protections and rejects overlapping targets", async () => {
    vi.stubGlobal("canvas", { scene: {} });
    vi.mocked(currentMagicDefense).mockReturnValue({ spellDefense: null, shielding: null, sorcerySpent: 0 });
    vi.mocked(selectableDefenseTokens).mockReturnValue([
        { uuid: "one", name: "One" }, { uuid: "two", name: "Two" }, { uuid: "three", name: "Three" },
    ]);
    const onconfirm = vi.fn();
    render(MagicDefenseDialog, { props: { actor: {} as never, onconfirm, oncancel: vi.fn() } });
    await fireEvent.click(screen.getByRole("checkbox", { name: "Spruchabwehr" }));
    await fireEvent.click(screen.getByRole("checkbox", { name: "Abschirmung" }));
    const groups = screen.getAllByRole("group");
    const spell = within(groups[0]!);
    const shielding = within(groups[1]!);
    await fireEvent.input(spell.getByLabelText("Hexereiwürfel"), { target: { value: "3" } });
    await fireEvent.input(spell.getByLabelText("Zauberpoolwürfel"), { target: { value: "2" } });
    await fireEvent.click(spell.getByRole("checkbox", { name: "One" }));
    await fireEvent.click(spell.getByRole("checkbox", { name: "Two" }));
    await fireEvent.input(shielding.getByLabelText("Hexereiwürfel"), { target: { value: "1" } });
    await fireEvent.click(shielding.getByRole("checkbox", { name: "One" }));
    expect((screen.getByRole("button", { name: "Speichern" }) as HTMLButtonElement).disabled).toBe(true);
    await fireEvent.click(shielding.getByRole("checkbox", { name: "One" }));
    await fireEvent.click(shielding.getByRole("checkbox", { name: "Three" }));
    expect((screen.getByRole("button", { name: "Speichern" }) as HTMLButtonElement).disabled).toBe(false);
    await fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    expect(onconfirm).toHaveBeenCalledWith({
        spellDefense: { tokenUuids: ["one", "two"], sorcery: 3, spellPool: 2, sorceryUsed: 0, spellPoolUsed: 0 },
        shielding: { tokenUuids: ["three"], sorcery: 1, spellPool: 0 },
        sorcerySpent: 0,
    });
});

it("preserves an existing unseen target anonymously and allows removing it", async () => {
        vi.stubGlobal("canvas", { scene: {} });
        vi.mocked(currentMagicDefense).mockReturnValue({
            spellDefense: { tokenUuids: ["hidden"], sorcery: 1, spellPool: 0 }, shielding: null, sorcerySpent: 0,
        });
        vi.mocked(selectableDefenseTokens).mockReturnValue([]);
        const onconfirm = vi.fn();
        render(MagicDefenseDialog, { props: { actor: {} as never, onconfirm, oncancel: vi.fn() } });
        expect(screen.getByText("Nicht sichtbares ausgewähltes Ziel")).toBeTruthy();
        await fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
        expect(onconfirm.mock.calls[0]?.[0].spellDefense.tokenUuids).toEqual(["hidden"]);
        await fireEvent.click(screen.getByRole("button", { name: "Entfernen" }));
        expect((screen.getByRole("button", { name: "Speichern" }) as HTMLButtonElement).disabled).toBe(true);
        await fireEvent.click(screen.getByRole("checkbox", { name: "Spruchabwehr" }));
        await fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
        expect(onconfirm.mock.calls[1]?.[0].spellDefense).toBeNull();
});

it("does not save a new target that leaves sight while the dialog is open", async () => {
        vi.stubGlobal("canvas", { scene: {} });
        const listeners = new Map<string, () => void>();
        vi.stubGlobal("Hooks", { on: (name: string, callback: () => void) => { listeners.set(name, callback); return 1; }, off: vi.fn() });
        vi.mocked(currentMagicDefense).mockReturnValue({ spellDefense: null, shielding: null, sorcerySpent: 0 });
        vi.mocked(selectableDefenseTokens).mockReturnValue([{ uuid: "one", name: "One" }]);
        const onconfirm = vi.fn();
        render(MagicDefenseDialog, { props: { actor: {} as never, onconfirm, oncancel: vi.fn() } });
        await fireEvent.click(screen.getByRole("checkbox", { name: "Spruchabwehr" }));
        await fireEvent.click(screen.getByRole("checkbox", { name: "One" }));
        vi.mocked(selectableDefenseTokens).mockReturnValue([]);
        listeners.get("visibilityRefresh")!();
        await screen.findByText("Nicht sichtbares ausgewähltes Ziel");
        expect(screen.queryByRole("checkbox", { name: "One" })).toBeNull();
        expect((screen.getByRole("button", { name: "Speichern" }) as HTMLButtonElement).disabled).toBe(true);
        expect(onconfirm).not.toHaveBeenCalled();
});

it("explains why saving is blocked when no targets or caster plane are selected", async () => {
    vi.stubGlobal("canvas", { scene: {} });
    vi.mocked(currentMagicDefense).mockReturnValue({ spellDefense: null, shielding: null, sorcerySpent: 0 });
    vi.mocked(selectableDefenseTokens).mockReturnValue([]);
    render(MagicDefenseDialog, { props: { actor: {} as never, onconfirm: vi.fn(), oncancel: vi.fn() } });
    await fireEvent.click(screen.getByRole("checkbox", { name: "Spruchabwehr" }));
    expect(screen.getByText("Keine aktuell sichtbaren, nicht feindlichen Charakter-Tokens in dieser Szene.")).toBeTruthy();
    expect(screen.getByText("Wähle mindestens ein Ziel für die Spruchabwehr.")).toBeTruthy();
    expect(screen.getByText(/Vor der Konfiguration reservierbar: Hexerei 8 · Zauberpool 6/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Speichern" }) as HTMLButtonElement).disabled).toBe(true);
});
