// @vitest-environment jsdom

import { fireEvent, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProcedureSetup } from "../../services/combat/procedures/simpleSetups";

const execute = vi.hoisted(() => vi.fn().mockResolvedValue({ succeeded: true }));
let resizeCallback: () => void;
const disconnect = vi.fn();
vi.mock("../../services/combat/orchestration/executeProcedure", () => ({ executeProcedure: execute }));
vi.mock("../../utilities/StoreManager.svelte", async () => {
    const { writable } = await import("svelte/store");
    return {
        StoreManager: { Instance: {
            Subscribe: vi.fn(),
            Unsubscribe: vi.fn(),
            GetRWStore: () => writable(0),
            GetFlagStore: () => writable(undefined),
        } },
    };
});

beforeEach(() => {
    class ApplicationV2 {
        rendered = false;
        minimized = false;
        position = { height: "auto" };
        setPosition = vi.fn();
        element = document.createElement("section");
        constructor(public options: object) {}
        async render() {
            document.body.append(this.element);
            (this as unknown as { _replaceHTML(result: unknown, content: HTMLElement, options: object): void })
                ._replaceHTML("", this.element, {});
            this.rendered = true;
            return this;
        }
        async close() {
            await (this as unknown as { _tearDown(options: object): Promise<void> })._tearDown({});
            this.element.remove();
            this.rendered = false;
            return this;
        }
        async _tearDown() {}
        bringToTop() {}
    }
    vi.stubGlobal("foundry", { applications: { api: { ApplicationV2 } }, utils: { randomID: () => "test" } });
    vi.stubGlobal("ResizeObserver", class {
        constructor(callback: () => void) { resizeCallback = callback; }
        observe() {}
        disconnect() { disconnect(); }
    });
    vi.stubGlobal("Hooks", { on: vi.fn(), off: vi.fn() });
    vi.stubGlobal("CONFIG", { SR3E: { DICE_POOLS: {}, COMMON: { baseDice: "Base dice" } } });
    vi.stubGlobal("game", { i18n: { localize: (key: string) => key }, user: { targets: new Set() } });
});

afterEach(() => { document.body.replaceChildren(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("standalone roll composer integration", () => {
    it("mounts the real roll controls outside the sheet and executes for the selected actor", async () => {
        const { StandaloneRollComposerApp } = await import("./StandaloneRollComposerApp");
        const actor = {
            id: "runner", uuid: "Actor.runner", name: "Runner",
            system: { karma: { karmaPool: { value: 0 } } },
            sheet: { render: vi.fn() },
        };
        const setup: ProcedureSetup = {
            kind: "skill", title: "Stealth",
            rollState: { dice: 4, poolDice: 0, karmaDice: 0, targetNumber: 4, modifiers: [] },
            lockPriority: "advanced", selfPublish: true, defenseHint: null,
            exportFn: vi.fn(), commitFn: vi.fn(),
        };

        const app = StandaloneRollComposerApp.open(actor as never, setup);
        await screen.findByText("Stealth");
        expect(app.element.querySelector(".roll-composer-panel")).not.toBeNull();
        expect(actor.sheet.render).not.toHaveBeenCalled();

        resizeCallback();
        expect(app.setPosition).toHaveBeenCalledWith({});
        vi.mocked(app.setPosition).mockClear();
        app.position.height = 400;
        resizeCallback();
        expect(app.setPosition).not.toHaveBeenCalled();

        await fireEvent.click(screen.getByRole("button", { name: "Roll" }));
        await waitFor(() => expect(execute).toHaveBeenCalledWith(
            setup, actor, expect.objectContaining({ rollState: expect.objectContaining({ dice: 4 }) }),
        ));
        expect(app.element.isConnected).toBe(false);
        expect(disconnect).toHaveBeenCalledOnce();
    });
});
