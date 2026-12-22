// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const awaken = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../../services/magic/awakenActor", () => ({ awakenActor: awaken }));
vi.mock("../../../services/utilities", () => ({ localize: (value: string) => value }));
vi.mock("../../../utilities/StoreManager.svelte", async () => {
    const { writable } = await import("svelte/store");
    return { StoreManager: { Instance: {
        Subscribe: vi.fn(), Unsubscribe: vi.fn(),
        GetFlagStore: (actor: { edit: boolean }) => writable(actor.edit),
    } } };
});

import MagicSelection from "./MagicSelection.svelte";

let callbacks: Map<number, { event: string; callback: (item: unknown) => void }>;
let nextHook: number;
function emit(event: string, item: unknown) {
    for (const hook of callbacks.values()) if (hook.event === event) hook.callback(item);
}

function template(id: string, name: string, archetype: string) {
    const system = {
        awakened: { archetype, priority: "A" },
        magicianData: { magicianType: "fullmage", tradition: "hermetic", aspect: "", drainResistanceAttribute: "willpower", canAstrallyProject: true, totem: "", spellModifiers: [], spellPoints: 25 },
        adeptData: { powerPoints: 6 },
    };
    return { id, name, type: "magic", img: "", system, toObject: () => ({ name, type: "magic", system: structuredClone(system) }) };
}

function character() {
    const items: any[] = [];
    const actor = {
        edit: true, items,
        createEmbeddedDocuments: vi.fn(async (_type: string, [data]: any[]) => {
            const flags: Record<string, unknown> = {};
            const item = {
                ...data, id: "embedded", parent: actor, sheet: { render: vi.fn() },
                getFlag: (_scope: string, key: string) => flags[key],
                setFlag: async (_scope: string, key: string, value: unknown) => { flags[key] = value; emit("updateItem", item); },
                update: vi.fn(async (changes: Record<string, unknown>) => {
                    for (const [path, value] of Object.entries(changes)) {
                        const keys = path.split(".");
                        if (keys[0] === "flags") { flags[keys[2]!] = value; continue; }
                        let target: any = item;
                        for (const key of keys.slice(0, -1)) target = target[key];
                        target[keys[keys.length - 1]!] = value;
                    }
                    emit("updateItem", item);
                }),
            };
            items.push(item);
            emit("createItem", item);
            return [item];
        }),
        deleteEmbeddedDocuments: vi.fn(async () => {
            const item = items.shift();
            emit("deleteItem", item);
        }),
        update: vi.fn(async () => {}),
    };
    Object.setPrototypeOf(actor, class ActorDocument {}.prototype);
    return actor;
}

beforeEach(() => {
    callbacks = new Map();
    nextHook = 0;
    vi.stubGlobal("Hooks", {
        on: (event: string, callback: (item: unknown) => void) => {
            callbacks.set(++nextHook, { event, callback });
            return nextHook;
        },
        off: (_event: string, id: number) => callbacks.delete(id),
    });
    vi.stubGlobal("CONFIG", { SR3E: { MAGIC: {
        selection: "Magic", unawakened: "Unawakened", editMagic: "Edit magic",
        removeConfirm: "Remove?", saveError: "Error",
    } } });
    vi.stubGlobal("game", { items: [template("mage", "Mage", "magician"), template("adept", "Adept", "adept")] });
    vi.stubGlobal("ui", { notifications: { error: vi.fn() } });
    vi.stubGlobal("foundry", { applications: { api: { DialogV2: { confirm: vi.fn(async () => false) } } } });
    awaken.mockClear();
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("magic selection", () => {
    it("starts unawakened, creates an embedded copy, and preserves individual values on a switch", async () => {
        const actor = character();
        render(MagicSelection, { props: { actor: actor as never } });
        const select = screen.getByLabelText("Magic") as HTMLSelectElement;
        expect(select.value).toBe("");
        await fireEvent.change(select, { target: { value: "mage" } });
        await waitFor(() => expect(awaken).toHaveBeenCalledOnce());
        await screen.findByLabelText("Edit magic");
        const item = actor.items[0];
        item.system.magicianData.totem = "Bear";
        item.system.magicianData.spellModifiers = [{ category: "combat", dice: 2, targetNumber: -1 }];
        item.system.adeptData.powerPoints = 3;
        await waitFor(() => expect(select.disabled).toBe(false));
        await fireEvent.change(select, { target: { value: "adept" } });
        await waitFor(() => expect(item.name).toBe("Adept"));
        expect(actor.items).toHaveLength(1);
        expect(item.system.awakened.archetype).toBe("adept");
        expect(item.system.magicianData.totem).toBe("Bear");
        expect(item.system.magicianData.spellModifiers[0].dice).toBe(2);
        expect(item.system.adeptData.powerPoints).toBe(3);
    });

    it("does not remove an existing ability when confirmation is declined", async () => {
        const actor = character();
        render(MagicSelection, { props: { actor: actor as never } });
        const select = screen.getByLabelText("Magic") as HTMLSelectElement;
        await fireEvent.change(select, { target: { value: "mage" } });
        await screen.findByLabelText("Edit magic");
        await waitFor(() => expect(select.disabled).toBe(false));
        await fireEvent.change(select, { target: { value: "" } });
        await waitFor(() => expect(select.value).toBe("mage"));
        expect(actor.deleteEmbeddedDocuments).not.toHaveBeenCalled();
    });

    it("removes the embedded item and clears Magic after confirmation", async () => {
        const actor = character();
        render(MagicSelection, { props: { actor: actor as never } });
        const select = screen.getByLabelText("Magic") as HTMLSelectElement;
        await fireEvent.change(select, { target: { value: "mage" } });
        await screen.findByLabelText("Edit magic");
        vi.mocked(foundry.applications.api.DialogV2.confirm).mockResolvedValueOnce(true);
        await fireEvent.change(select, { target: { value: "" } });
        await waitFor(() => expect(actor.update).toHaveBeenCalledWith({
            "system.attributes.magic.value": 0, "flags.sr3e.hasAwakened": false,
        }));
        expect(actor.items).toHaveLength(0);
    });

    it("shows an existing ability without a selector outside edit mode", async () => {
        const actor = character();
        await actor.createEmbeddedDocuments("Item", [template("mage", "Mage", "magician").toObject()]);
        actor.edit = false;
        render(MagicSelection, { props: { actor: actor as never } });
        expect(screen.getByText("Mage")).toBeTruthy();
        expect(screen.queryByRole("combobox")).toBeNull();
    });
});
