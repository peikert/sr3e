export type WeaponSlot = "primaryWeaponId" | "secondaryWeaponId";

export function selectedWeaponId(actor: Actor, slot: WeaponSlot): string | null {
    const id = actor.getFlag("sr3e", slot);
    return typeof id === "string" ? id : null;
}

export function selectedWeapon(actor: Actor, slot: WeaponSlot): Item | undefined {
    const id = selectedWeaponId(actor, slot);
    const item = id ? actor.items.get(id) : undefined;
    return item?.type === "weapon" ? item : undefined;
}

export async function setSelectedWeapon(actor: Actor, item: Item, slot: WeaponSlot): Promise<void> {
    if (item.type !== "weapon" || item.parent?.id !== actor.id) {
        throw new Error("SR3E | Only a weapon owned by this actor can be selected.");
    }

    const currentId = selectedWeaponId(actor, slot);
    await actor.update({ [`flags.sr3e.${slot}`]: currentId === item.id ? null : item.id });
}
