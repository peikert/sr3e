import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerGarageTokenDropHook } from "./garageTokenDrop";

type Hook = (canvas: any, data: Record<string, unknown>, event: DragEvent) => boolean | undefined;
let hook: Hook;
const warn = vi.fn();
const error = vi.fn();
const getActor = vi.fn();
const dropActor = vi.fn();

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("Hooks", { on: (_name: string, callback: Hook) => { hook = callback; } });
    vi.stubGlobal("ui", { notifications: { warn, error } });
    vi.stubGlobal("game", { i18n: { localize: (key: string) => key }, actors: { get: getActor } });
    registerGarageTokenDropHook();
});

function setup(tokens: { actorId: string | null }[] = []) {
    return {
        scene: { id: crypto.randomUUID(), tokens: { contents: tokens } },
        tokens: { _onDropActorData: dropActor },
    };
}

function payload(uuid = "Actor.vehicle") {
    return { type: "Actor", uuid, sr3eGarageVehicle: true, x: 100, y: 200 };
}

describe("garage vehicle canvas drop", () => {
    it("delegates a new vehicle to Foundry and ignores unrelated drops", async () => {
        const canvas = setup([{ actorId: "other" }]);
        const event = {} as DragEvent;
        const data = payload();
        expect(hook(canvas, { type: "Actor", uuid: data.uuid }, event)).toBeUndefined();
        expect(hook(canvas, data, event)).toBe(false);
        await vi.waitFor(() => expect(dropActor).toHaveBeenCalledWith(event, data));
    });

    it("rejects an existing unlinked or linked token", async () => {
        const canvas = setup([{ actorId: "other" }, { actorId: "vehicle" }]);
        expect(hook(canvas, payload(), {} as DragEvent)).toBe(false);
        await vi.waitFor(() => expect(warn).toHaveBeenCalledWith("sr3e.inventory.garagealreadyonscene"));
        expect(dropActor).not.toHaveBeenCalled();
    });

    it("recognizes an imported compendium vehicle", async () => {
        getActor.mockReturnValue({ _stats: { compendiumSource: "Compendium.vehicles.Actor.vehicle" } });
        const canvas = setup([{ actorId: "imported" }]);
        hook(canvas, payload("Compendium.vehicles.Actor.vehicle"), {} as DragEvent);
        await vi.waitFor(() => expect(warn).toHaveBeenCalled());
        expect(dropActor).not.toHaveBeenCalled();
    });

    it("serializes repeated drops and rechecks the scene after creation", async () => {
        const canvas = setup();
        dropActor.mockImplementationOnce(async () => { canvas.scene.tokens.contents.push({ actorId: "vehicle" }); });
        hook(canvas, payload(), {} as DragEvent);
        hook(canvas, payload(), {} as DragEvent);
        await vi.waitFor(() => expect(warn).toHaveBeenCalled());
        expect(dropActor).toHaveBeenCalledTimes(1);
    });

    it("reports placement failures", async () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
        dropActor.mockRejectedValueOnce(new Error("failure"));
        hook(setup(), payload(), {} as DragEvent);
        await vi.waitFor(() => expect(error).toHaveBeenCalledWith("sr3e.inventory.garageplacementfailed"));
        consoleError.mockRestore();
    });

    it("does not place a queued vehicle after the scene changes", async () => {
        const canvas = setup();
        hook(canvas, payload(), {} as DragEvent);
        canvas.scene = setup().scene;
        await vi.waitFor(() => expect(warn).toHaveBeenCalledWith("sr3e.inventory.garagescenechanged"));
        expect(dropActor).not.toHaveBeenCalled();
    });
});
