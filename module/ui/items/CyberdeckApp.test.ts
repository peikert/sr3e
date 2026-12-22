// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CyberdeckApp from "./CyberdeckApp.svelte";

const mocks = vi.hoisted(() => ({ pickImagePath: vi.fn(), placeFreeMatrixPersona: vi.fn() }));
vi.mock("../../documents/SR3EItem", () => ({ default: class {} }));
vi.mock("../../services/utilities", () => ({
    localize: (key: string) => key,
    pickImagePath: mocks.pickImagePath,
}));
vi.mock("../../services/matrix/matrixScene", () => ({ placeFreeMatrixPersona: mocks.placeFreeMatrixPersona }));
vi.mock("../common-components/Image.svelte", async () => ({ default: (await import("../common-components/ItemSheetComponent.svelte")).default }));
vi.mock("../common-components/Commodity.svelte", async () => ({ default: (await import("../common-components/ItemSheetComponent.svelte")).default }));
vi.mock("../common-components/Portability.svelte", async () => ({ default: (await import("../common-components/ItemSheetComponent.svelte")).default }));
vi.mock("../common-components/JournalViewer.svelte", async () => ({ default: (await import("../common-components/ItemSheetComponent.svelte")).default }));

let itemUpdated: (item: unknown) => void;
class TestActor {
    items = [];
    uuid = "Actor.character";
}
class TestDeck {
    id = "deck";
    name = "Deck";
    img = "deck.webp";
    system = { personaImage: "", personaName: "", persona: {}, stats: {}, memory: {} };
    constructor(public parent: TestActor) {}
    update = vi.fn(async (changes: Record<string, string>) => {
        this.system.personaImage = changes["system.personaImage"] ?? "";
        this.system.personaName = changes["system.personaName"] ?? this.system.personaName;
        itemUpdated(this);
    });
}

beforeEach(() => {
    vi.stubGlobal("Actor", TestActor);
    vi.stubGlobal("CONFIG", { SR3E: { CYBERDECK: {} } });
    vi.stubGlobal("Hooks", {
        on: (name: string, callback: (item: unknown) => void) => {
            if (name === "updateItem") itemUpdated = callback;
            return 1;
        },
        off: vi.fn(),
    });
    vi.stubGlobal("ui", { notifications: { error: vi.fn() } });
    mocks.pickImagePath.mockReset();
    mocks.placeFreeMatrixPersona.mockReset();
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("Cyberdeck persona", () => {
    it("saves the persona name", async () => {
        const item = new TestDeck(new TestActor());
        render(CyberdeckApp, { props: { item: item as never } });

        const personaName = screen.getAllByRole("textbox").find((input) =>
            (input as HTMLInputElement).value === ""
        );
        expect(personaName).toBeTruthy();
        await fireEvent.change(personaName!, { target: { value: "Ghost" } });

        expect(item.update).toHaveBeenCalledWith(
            expect.objectContaining({ "system.personaName": "Ghost" }),
            { render: false }
        );
    });

    it("saves and displays the persona image and creates a token for the owning character", async () => {
        const actor = new TestActor();
        const item = new TestDeck(actor);
        mocks.pickImagePath.mockResolvedValue("persona.webp");
        mocks.placeFreeMatrixPersona.mockResolvedValue(undefined);
        render(CyberdeckApp, { props: { item: item as never } });

        expect(screen.getByText("sr3e.cyberdeck.personaImageDefault")).toBeTruthy();
        await fireEvent.click(screen.getByRole("button", { name: "sr3e.cyberdeck.personaImageChoose" }));
        await waitFor(() => expect(item.update).toHaveBeenCalledWith({ "system.personaImage": "persona.webp" }));
        expect((await screen.findByAltText("sr3e.cyberdeck.personaImage") as HTMLImageElement).getAttribute("src")).toBe("persona.webp");
        await fireEvent.click(screen.getByRole("button", { name: "sr3e.cyberdeck.personaTokenCreate" }));
        expect(mocks.placeFreeMatrixPersona).toHaveBeenCalledWith(actor, item);
    });

    it("reports token creation errors", async () => {
        const error = vi.spyOn(console, "error").mockImplementation(() => {});
        mocks.placeFreeMatrixPersona.mockRejectedValue(new Error("Missing permission"));
        render(CyberdeckApp, { props: { item: new TestDeck(new TestActor()) as never } });

        await fireEvent.click(screen.getByRole("button", { name: "sr3e.cyberdeck.personaTokenCreate" }));
        await waitFor(() => expect(ui.notifications.error).toHaveBeenCalledWith("Missing permission"));
        error.mockRestore();
    });
});
