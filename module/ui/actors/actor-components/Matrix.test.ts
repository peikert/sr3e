// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Matrix from "./Matrix.svelte";

const mocks = vi.hoisted(() => ({
    openConsole: vi.fn(),
    openComposer: vi.fn(),
    buildSetup: vi.fn(() => ({})),
    toggleModifier: vi.fn(),
    composer: { isOpen: true, programModifiers: [] },
}));

vi.mock("../../../services/utilities", () => ({ localize: (key: string) => key }));
vi.mock("../../../documents/SR3EItem", () => ({ default: class {} }));
vi.mock("../../../sheets/CyberdeckConsoleApp", () => ({ CyberdeckConsoleApp: { open: mocks.openConsole } }));
vi.mock("../../../services/combat/procedures/composerService.svelte", () => ({
    getComposerState: () => mocks.composer,
    toggleComposerProgramModifier: mocks.toggleModifier,
    openComposer: mocks.openComposer,
}));
vi.mock("../../../services/combat/procedures/simpleSetups", () => ({
    buildCyberdeckStatSetup: mocks.buildSetup,
}));

let callbacks: Map<number, (item: any) => void>;

beforeEach(() => {
    callbacks = new Map();
    let nextId = 0;
    vi.stubGlobal("Hooks", {
        on: (_name: string, callback: (item: any) => void) => {
            const id = ++nextId;
            callbacks.set(id, callback);
            return id;
        },
        off: (_name: string, id: number) => callbacks.delete(id),
    });
    vi.stubGlobal("CONFIG", { SR3E: {
        CYBERDECK: Object.fromEntries([
            "cyberdeck", "mpcp", "detectionFactor", "activeMemory", "storageMemory", "bod",
            "evasion", "sensor", "masking", "hardening", "ioSpeed", "responseIncrease",
        ].map((key) => [key, key])),
        MATRIX_PROGRAM: { matrixprogram: "program", tnModifier: "modifier", size: "size" },
        INVENTORY: { matrixempty: "empty", matrixopensheet: "edit deck", garagejackedin: "jacked in" },
        MODAL: { deletecyberdecktitle: "delete deck", deletematrixprogramtitle: "delete program" },
    } });
});

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
});

function makeDeck(id: string, jackedIn = false) {
    return new class {
        id = id;
        name = `Deck ${id}`;
        sheet = { render: vi.fn() };
        system = {
            jackedIn, mpcp: 6,
            persona: { bod: 1, evasion: 2, sensor: 3, masking: 6 },
            memory: { active: { max: 120 }, storage: { max: 500 } },
            stats: { hardening: 4, ioSpeed: 30, responseIncrease: 1 },
        };
    }();
}

describe("Matrix dossier tables", () => {
    it("renders decks before programs, updates changed values, and retains actions", async () => {
        const deck = makeDeck("one");
        const program = new class {
            id = "p";
            type = "matrixprogram";
            name = "Utility";
            system = { tnModifier: { value: 3 }, size: 25, deckId: "one", loaded: true, isSleaze: true, rating: 4 };
            sheet = { render: vi.fn() };
            parent = { id: "actor" };
        }();
        const actor = { id: "actor", items: [deck, program], updateEmbeddedDocuments: vi.fn(), deleteEmbeddedDocuments: vi.fn() };
        render(Matrix, { props: { actor: actor as never, cyberdecks: [deck] as never, programs: [program] as never } });

        const tables = screen.getAllByRole("table");
        expect(within(tables[0]).getByText("Deck one")).toBeTruthy();
        expect(within(tables[0]).getByText("5")).toBeTruthy();
        expect(within(tables[0]).getByText("120 Mp")).toBeTruthy();
        expect(within(tables[0]).getByText("500 Mp")).toBeTruthy();
        expect(within(tables[1]).getByText("Utility")).toBeTruthy();
        expect(within(tables[1]).getByText("25 Mp")).toBeTruthy();
        await fireEvent.click(within(tables[1]).getByRole("button", { name: "-3" }));
        expect(mocks.toggleModifier).toHaveBeenCalledWith("actor", { id: "program-p", name: "Utility", value: -3 });
        expect((within(tables[0]).getByRole("button", { name: "bod: 1" }) as HTMLButtonElement).disabled).toBe(true);
        await fireEvent.click(within(tables[0]).getByRole("button", { name: "Actions" }));
        await fireEvent.click(screen.getByRole("menuitem", { name: "sr3e.deckConsole.open" }));
        expect(mocks.openConsole).toHaveBeenCalledWith(actor, deck);
        await fireEvent.click(within(tables[0]).getByRole("button", { name: "Actions" }));
        await fireEvent.click(screen.getByRole("menuitem", { name: "edit deck" }));
        expect(deck.sheet.render).toHaveBeenCalledWith(true);
        await fireEvent.click(within(tables[0]).getByRole("button", { name: "Actions" }));
        const jackIn = screen.getByRole("menuitemcheckbox", { name: "jacked in" });
        expect(jackIn.getAttribute("aria-checked")).toBe("false");
        await fireEvent.click(jackIn);
        expect(actor.updateEmbeddedDocuments).toHaveBeenCalledWith("Item", [{ _id: "one", "system.jackedIn": true }], { render: false });

        deck.system.memory.storage.max = 700;
        program.system.size = 50;
        callbacks.forEach((callback) => { callback(deck); callback(program); });
        await tick();
        expect(within(tables[0]).getByText("700 Mp")).toBeTruthy();
        expect(within(tables[1]).getByText("50 Mp")).toBeTruthy();
        program.system.loaded = false;
        callbacks.forEach((callback) => callback(program));
        await tick();
        expect(within(tables[0]!).getAllByRole("cell")[1]!.textContent).toBe("3");
        program.system.loaded = true;
        program.system.rating = 7;
        callbacks.forEach((callback) => callback(program));
        await tick();
        expect(within(tables[0]!).getAllByRole("cell")[1]!.textContent).toBe("7");
    });

    it("retains the active deck's roll and unjack controls", async () => {
        const deck = makeDeck("active", true);
        const actor = { id: "actor", updateEmbeddedDocuments: vi.fn() };
        render(Matrix, { props: { actor: actor as never, cyberdecks: [deck, makeDeck("other")] as never, programs: [] } });

        expect(screen.queryByText("Deck other")).toBeNull();
        for (const [key, value] of [["bod", 1], ["evasion", 2], ["sensor", 3], ["masking", 6]] as const) {
            await fireEvent.click(screen.getByRole("button", { name: `${key}: ${value}` }));
            expect(mocks.buildSetup).toHaveBeenCalledWith(deck, key, key);
        }
        expect(mocks.openComposer).toHaveBeenCalledTimes(4);
        expect(mocks.openComposer).toHaveBeenCalledWith({}, actor);
        await fireEvent.click(screen.getByRole("button", { name: "Actions" }));
        const jackIn = screen.getByRole("menuitemcheckbox", { name: "jacked in" });
        expect(jackIn.getAttribute("aria-checked")).toBe("true");
        await fireEvent.click(jackIn);
        expect(actor.updateEmbeddedDocuments).toHaveBeenCalledWith("Item", [
            { _id: "active", "system.jackedIn": false },
            { _id: "other", "system.jackedIn": false },
        ], { render: false });
    });

    it("closes the actions menu and confirms deck deletion", async () => {
        const deck = makeDeck("one");
        const actor = { id: "actor", deleteEmbeddedDocuments: vi.fn() };
        const confirm = vi.fn().mockResolvedValue(true);
        vi.stubGlobal("foundry", { applications: { api: { DialogV2: { confirm } } } });
        render(Matrix, { props: { actor: actor as never, cyberdecks: [deck] as never, programs: [] } });

        await fireEvent.click(screen.getByRole("button", { name: "Actions" }));
        await fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
        expect(confirm).toHaveBeenCalledOnce();
        expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["one"]);
        expect(screen.queryByRole("menu")).toBeNull();
    });
});
