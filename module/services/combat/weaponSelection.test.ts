import { describe, expect, it, vi } from "vitest";
import { selectedWeapon, selectedWeaponId, setSelectedWeapon } from "./weaponSelection";

function createActor() {
    const storedFlags: Record<string, unknown> = {};
    const items = new Map<string, Item>();
    const actor = {
        id: "actor-1",
        items: { get: (id: string) => items.get(id) },
        getFlag: (_scope: string, key: string) => storedFlags[key],
        update: vi.fn(async (changes: Record<string, unknown>) => {
            const path = Object.keys(changes)[0];
            if (!path) return;
            const value = changes[path];
            const key = path.split(".").at(-1);
            if (key) storedFlags[key] = value;
        }),
    } as unknown as Actor;
    return { actor, items };
}

function makeItem(id: string, type = "weapon", actorId = "actor-1"): Item {
    return { id, type, parent: { id: actorId } } as unknown as Item;
}

describe("weapon selection", () => {
    it("keeps a single selected weapon per slot and toggles the slot off", async () => {
        const { actor } = createActor();
        const first = makeItem("first");
        const second = makeItem("second");

        await setSelectedWeapon(actor, first, "primaryWeaponId");
        await setSelectedWeapon(actor, second, "primaryWeaponId");

        expect(selectedWeaponId(actor, "primaryWeaponId")).toBe("second");
        expect(selectedWeaponId(actor, "secondaryWeaponId")).toBeNull();

        await setSelectedWeapon(actor, second, "primaryWeaponId");
        expect(selectedWeaponId(actor, "primaryWeaponId")).toBeNull();
    });

    it("resolves only owned weapons for an actor", async () => {
        const { actor, items } = createActor();
        const weapon = makeItem("weapon");
        items.set(weapon.id, weapon);
        await setSelectedWeapon(actor, weapon, "secondaryWeaponId");

        expect(selectedWeapon(actor, "secondaryWeaponId")).toBe(weapon);

        items.set("weapon", makeItem("weapon", "gadget"));
        expect(selectedWeapon(actor, "secondaryWeaponId")).toBeUndefined();
    });

    it("rejects non-weapons and weapons owned by another actor", async () => {
        const { actor } = createActor();

        await expect(setSelectedWeapon(actor, makeItem("gadget", "gadget"), "primaryWeaponId")).rejects.toThrow();
        await expect(setSelectedWeapon(actor, makeItem("other", "weapon", "actor-2"), "primaryWeaponId")).rejects.toThrow();
        expect(actor.update).not.toHaveBeenCalled();
    });
});
