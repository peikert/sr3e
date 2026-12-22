import { describe, expect, it, vi } from "vitest";
import { composerActorKey, openComposer, registerComposer } from "./composerService.svelte";
import type { ProcedureSetup } from "./simpleSetups";

describe("roll composer routing", () => {
    it("opens the configured window with the original actor and setup", () => {
        const open = vi.fn();
        const actor = { id: "actor", uuid: "Actor.actor" };
        const setup = { kind: "skill" } as ProcedureSetup;
        registerComposer(open);

        openComposer(setup, actor);

        expect(open).toHaveBeenCalledWith(setup, actor);
    });

    it("distinguishes unlinked token actors with the same base id", () => {
        expect(composerActorKey({ id: "actor", uuid: "Scene.scene.Token.one.Actor.actor" }))
            .not.toBe(composerActorKey({ id: "actor", uuid: "Scene.scene.Token.two.Actor.actor" }));
    });

    it("rejects a missing actor instead of routing to another character", () => {
        expect(() => openComposer({} as ProcedureSetup, null)).toThrow(/without an actor/);
    });
});
