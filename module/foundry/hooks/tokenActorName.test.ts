import { describe, expect, it, vi } from "vitest";
import { refreshTokenNameplate, updateActorDisplayName } from "./tokenActorName";

describe("token name updates", () => {
    it("persists both the synthetic actor name and token name without changing the base actor", async () => {
        const baseActor = { name: "Gang" };
        const saved = { actorName: "Gang (2)", tokenName: "Gang (2)" };
        const updateActor = vi.fn(async ({ name }: { name: string }) => { saved.actorName = name; });
        const updateToken = vi.fn(async ({ name }: { name: string }) => { saved.tokenName = name; });
        const actor = {
            isToken: true,
            token: { update: updateToken },
            update: updateActor,
        } as unknown as Actor;

        await updateActorDisplayName(actor, "New name");

        expect(updateToken).toHaveBeenCalledWith({ name: "New name" });
        expect(updateActor).toHaveBeenCalledWith({ name: "New name" }, { render: false });
        expect(saved).toEqual({ actorName: "New name", tokenName: "New name" });
        expect(baseActor.name).toBe("Gang");
    });

    it("updates a regular actor's name", async () => {
        const update = vi.fn(async () => undefined);
        const actor = { update } as unknown as Actor;

        await updateActorDisplayName(actor, "New name");

        expect(update).toHaveBeenCalledWith({ name: "New name" }, { render: false });
    });

    it("refreshes the token on the canvas after a token name change", () => {
        const refresh = vi.fn();
        const tokens = { get: vi.fn(() => ({ refresh })) };

        refreshTokenNameplate(
            { id: "token-1" },
            { name: "New name" },
            tokens,
        );

        expect(tokens.get).toHaveBeenCalledWith("token-1");
        expect(refresh).toHaveBeenCalledOnce();
    });

    it("does not refresh the canvas token for non-name changes", () => {
        const get = vi.fn(() => ({ refresh: vi.fn() }));
        const tokens = { get };

        refreshTokenNameplate({ id: "token-1" }, { "system.health": {} }, tokens);

        expect(get).not.toHaveBeenCalled();
    });
});
