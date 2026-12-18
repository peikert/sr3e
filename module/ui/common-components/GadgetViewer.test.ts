// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import GadgetViewer from "./GadgetViewer.svelte";

vi.mock("../../foundry/applications/GadgetEditorSheet", () => ({ default: class {} }));
vi.mock("../../services/utilities", () => ({ localize: (key: string) => key }));

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

it("attaches one gadget from a stack and keeps distinct attachments separate", async () => {
    class ActorStub {
        deleteEmbeddedDocuments = vi.fn();
    }
    class ItemStub {
        type = "gadget";
        id = "gadget";
        uuid = "Actor.runner.Item.gadget";
        name = "Mod";
        img = "mod.png";
        parent = new ActorStub();
        system = { type: "weapon", quantity: 3, commodity: { cost: 10 }, portability: { weight: 2 } };
        effects = { contents: [] };
        update = vi.fn(async (changes: Record<string, number>) => { this.system.quantity = changes["system.quantity"]!; });
    }
    const gadget = new ItemStub();
    let id = 0;
    vi.stubGlobal("Actor", ActorStub);
    vi.stubGlobal("Item", ItemStub);
    vi.stubGlobal("fromUuid", vi.fn(async () => gadget));
    vi.stubGlobal("foundry", { utils: { randomID: () => `id${++id}` } });
    vi.stubGlobal("Hooks", { on: vi.fn(), off: vi.fn(), callAll: vi.fn() });
    vi.stubGlobal("CONFIG", { SR3E: { EFFECTS: { name: "name", enabled: "enabled", actions: "actions" } } });
    const createEmbeddedDocuments = vi.fn(async (_type: string, effects: unknown[]) => effects);
    const target = { type: "weapon", effects: { contents: [] }, createEmbeddedDocuments };
    render(GadgetViewer, { props: { document: target as never } });

    const drop = () => fireEvent.drop(screen.getByRole("region"), {
        dataTransfer: { getData: () => JSON.stringify({ uuid: gadget.uuid }) },
    });
    await drop();
    await waitFor(() => expect(gadget.update).toHaveBeenCalledWith({ "system.quantity": 2 }));
    await drop();
    await waitFor(() => expect(gadget.update).toHaveBeenCalledWith({ "system.quantity": 1 }));
    const first = createEmbeddedDocuments.mock.calls[0]![1][0] as any;
    const second = createEmbeddedDocuments.mock.calls[1]![1][0] as any;
    expect(first.flags.sr3e.gadget.origin).not.toBe(second.flags.sr3e.gadget.origin);
    expect(first.flags.sr3e.gadget.portability.weight).toBe(2);
    expect(gadget.parent.deleteEmbeddedDocuments).not.toHaveBeenCalled();
    await drop();
    await waitFor(() => expect(gadget.parent.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["gadget"]));
});
