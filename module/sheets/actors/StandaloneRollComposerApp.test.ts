// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProcedureSetup } from "../../services/combat/procedures/simpleSetups";

const mounts = vi.hoisted(() => vi.fn());
vi.mock("svelte", () => ({ mount: mounts }));
vi.mock("../../ui/combat/RollComposerComponent.svelte", () => ({ default: {} }));
vi.mock("../../foundry/applications/SvelteDialogApp", () => ({
    SvelteDialogApp: class {
        rendered = false;
        options: unknown;
        bringToTop = vi.fn();
        constructor(options: unknown) { this.options = options; }
        async render() {
            await Promise.resolve();
            this.rendered = true;
            (this as unknown as { mountSvelteApp(target: HTMLElement): unknown }).mountSvelteApp(document.createElement("div"));
            return this;
        }
        async close() { this.rendered = false; return this; }
    },
}));

import { StandaloneRollComposerApp } from "./StandaloneRollComposerApp";

const actor = (uuid: string, name = "Runner") => ({ id: "shared-id", uuid, name } as Actor);
const setup = (kind: string) => ({ kind } as ProcedureSetup);

beforeEach(() => {
    StandaloneRollComposerApp.apps.clear();
    mounts.mockReset();
    mounts.mockImplementation(() => ({ open: vi.fn() }));
    vi.stubGlobal("foundry", { utils: { randomID: () => "unique" } });
    vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});

afterEach(() => vi.unstubAllGlobals());

describe("standalone roll composer", () => {
    it("opens and reuses a movable window for the actor, keeping the latest setup", async () => {
        const runner = actor("Actor.runner");
        const first = setup("skill");
        const second = setup("attribute");
        const app = StandaloneRollComposerApp.open(runner, first);
        expect(StandaloneRollComposerApp.open(runner, second)).toBe(app);
        await vi.waitFor(() => expect(mounts).toHaveBeenCalledOnce());

        const component = mounts.mock.results[0]!.value;
        expect(component.open).toHaveBeenCalledOnce();
        expect(component.open).toHaveBeenCalledWith(second);
        expect(mounts.mock.calls[0]![1].props).toMatchObject({ actor: runner, actorId: runner.uuid });
        expect(app.options).toMatchObject({ window: { title: "sr3e.common.rollComposer — Runner" } });

        StandaloneRollComposerApp.open(runner, first);
        expect(component.open).toHaveBeenLastCalledWith(first);
        expect(app.bringToTop).toHaveBeenCalledOnce();
        expect(mounts).toHaveBeenCalledOnce();
    });

    it("keeps unlinked token actors separate and allows reopening after close", async () => {
        const first = actor("Scene.s.Token.one.Actor.shared-id");
        const second = actor("Scene.s.Token.two.Actor.shared-id");
        const firstApp = StandaloneRollComposerApp.open(first, setup("skill"));
        const secondApp = StandaloneRollComposerApp.open(second, setup("skill"));
        expect(firstApp).not.toBe(secondApp);
        await vi.waitFor(() => expect(mounts).toHaveBeenCalledTimes(2));

        const oldProps = mounts.mock.calls[0]![1].props;
        await firstApp.close();
        const replacement = StandaloneRollComposerApp.open(first, setup("attribute"));
        expect(replacement).not.toBe(firstApp);
        expect(oldProps.shouldClearState()).toBe(false);
        expect(StandaloneRollComposerApp.apps.get(second.uuid)).toBe(secondApp);
    });
});
