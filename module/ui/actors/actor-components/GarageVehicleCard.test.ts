// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GarageVehicleCard from "./GarageVehicleCard.svelte";

vi.mock("../../../services/utilities", () => ({ localize: (key: string) => key }));
vi.mock("../../../documents/SR3EItem", () => ({ default: class {} }));

const renderSheet = vi.fn();

beforeEach(() => {
    vi.stubGlobal("fromUuid", vi.fn(async () => ({ name: "Roadmaster", img: "vehicle.png", sheet: { render: renderSheet } })));
    vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });
    vi.stubGlobal("CONFIG", { SR3E: { INVENTORY: { garageseated: "Seated" } } });
});

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
});

describe("garage vehicle card", () => {
    it("opens on double-click and supplies an actor drag payload", async () => {
        render(GarageVehicleCard, { props: {
            actor: {} as never,
            entry: { uuid: "Actor.vehicle", seated: false, vcrId: "", jackedIn: false },
            onUnlink: vi.fn(),
            onSeat: vi.fn(),
        } });
        const title = await screen.findByText("Roadmaster");
        const card = title.closest(".garage-vehicle-card")!;
        await fireEvent.dblClick(title);
        expect(renderSheet).toHaveBeenCalledWith(true);
        const setData = vi.fn((_format: string, _value: string) => {});
        await fireEvent.dragStart(card, { dataTransfer: { setData } });
        expect(JSON.parse(setData.mock.calls[0]![1])).toEqual({
            type: "Actor", uuid: "Actor.vehicle", sr3eGarageVehicle: true,
        });
        await fireEvent.dblClick(screen.getByRole("button", { name: "Unlink" }));
        expect(renderSheet).toHaveBeenCalledTimes(1);
    });
});
