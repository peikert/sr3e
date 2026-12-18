// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import MechanicalApp from "./MechanicalApp.svelte";

vi.mock("../../services/utilities", () => ({
    localize: (key: string) => key,
    openFilePicker: vi.fn(),
}));
vi.mock("../../documents/SR3EItem", () => ({ default: class {} }));
vi.mock("./mechanical/MechanicalRegister.svelte", async () => {
    const component = await import("../common-components/Image.svelte");
    return { default: component.default };
});

const callbacks = new Map<number, { event: string; callback: (...args: any[]) => void }>();
let nextId = 0;

beforeEach(() => {
    callbacks.clear();
    nextId = 0;
    vi.stubGlobal("Hooks", {
        on: (event: string, callback: (...args: any[]) => void) => {
            const id = ++nextId;
            callbacks.set(id, { event, callback });
            return id;
        },
        off: (_event: string, id: number) => callbacks.delete(id),
    });
    vi.stubGlobal("foundry", {
        utils: { getProperty: (object: any, path: string) => path.split(".").reduce((value, key) => value?.[key], object) },
    });
    const labels = new Proxy({}, { get: (_target, key) => String(key) });
    vi.stubGlobal("CONFIG", { SR3E: {
        MECHANICAL: labels,
        PROFILE: labels,
        COMMODITY: labels,
        MECHANICAL_CATEGORIES: {},
        VEHICLE_TYPES: {},
        POWER_SOURCES: {},
        LANDING_TAKEOFF: {},
        LEGAL_STATUSES: {},
        LEGAL_PERMITS: {},
        LEGAL_PRIORITIES: {},
    } });
    vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

it("updates the condition stage when damage is cleared or changed externally", async () => {
    const actor = {
        id: "vehicle",
        uuid: "Actor.vehicle",
        documentName: "Actor",
        name: "Vehicle",
        img: "",
        system: { condition: { value: 1 }, category: "car", vehicleType: "ground" },
        update: vi.fn(async (changes: Record<string, number>) => {
            if (changes["system.condition.value"] !== undefined) {
                actor.system.condition.value = changes["system.condition.value"];
            }
            for (const { event, callback } of callbacks.values()) {
                if (event === "updateActor") callback(actor, changes);
            }
        }),
    };

    const { container } = render(MechanicalApp, { props: { actor: actor as never } });
    await fireEvent.contextMenu(screen.getByRole("button", { name: "imageHint" }));
    expect(screen.getByRole("menuitem", { name: "profileImage" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "tokenImage" })).toBeTruthy();
    await fireEvent.keyDown(window, { key: "Escape" });
    const boxes = container.querySelectorAll<HTMLInputElement>(".vehicle-condition-monitor input");
    expect(screen.getByText("conditionLight")).toBeTruthy();
    expect(boxes[0]!.checked).toBe(true);

    await fireEvent.click(boxes[0]!);
    expect(actor.update).toHaveBeenCalledWith({ "system.condition.value": 0 }, { render: false });
    expect(screen.queryByText("conditionLight")).toBeNull();
    expect(boxes[0]!.checked).toBe(false);

    actor.system.condition.value = 3;
    for (const { event, callback } of callbacks.values()) {
        if (event === "updateActor") callback(actor, { system: { condition: { value: 3 } } });
    }
    await tick();
    expect(screen.getByText("conditionModerate")).toBeTruthy();
    expect(boxes[2]!.checked).toBe(true);

    await fireEvent.click(boxes[2]!);
    expect(actor.update).toHaveBeenLastCalledWith({ "system.condition.value": 2 }, { render: false });
    expect(screen.getByText("conditionLight")).toBeTruthy();
    expect(screen.queryByText("conditionModerate")).toBeNull();
    expect(screen.getByRole("heading", { name: "condition" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "condition" })).toBeNull();
});
