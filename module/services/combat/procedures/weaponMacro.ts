import { localize } from "../../../services/utilities";

const HOTBAR_PAGE_SIZE = 10;
const HOTBAR_PAGE_COUNT = 5;

type MacroAPI = {
    rollWeapon: (actorUuid: string, itemUuid: string) => Promise<void>;
};

type HotbarUser = {
    hotbar: Record<number, string>;
    targets: User["targets"];
    assignHotbarMacro: (macro: Macro.Implementation, slot: number) => Promise<unknown>;
};

type SystemWithAPI = typeof game.system & {
    api?: Record<string, unknown>;
};

export async function createWeaponRollMacro(actor: Actor, item: Item): Promise<void> {
    const command = `game.system.api.rollWeapon(${JSON.stringify(actor.uuid)}, ${JSON.stringify(item.uuid)});`;
    const macroClass = Macro as typeof Macro & {
        create: (data: Macro.CreateData) => Promise<Macro.Implementation | null>;
    };
    const macro = await macroClass.create({
        name: item.name,
        type: "script",
        img: item.img,
        command,
    });
    if (!macro) throw new Error("SR3E | Could not create weapon roll macro.");

    const user = game.user as unknown as HotbarUser | null;
    if (!user) throw new Error("SR3E | Cannot assign a hotbar macro without an active user.");
    const slot = findFreeHotbarSlot(user.hotbar, ui.hotbar.page);
    if (slot === null) {
        ui.notifications.warn(localize(CONFIG.SR3E.WEAPON.rollMacroHotbarFull));
        return;
    }

    await user.assignHotbarMacro(macro, slot);
    const assignedPage = Math.ceil(slot / HOTBAR_PAGE_SIZE);
    if (assignedPage !== ui.hotbar.page) ui.hotbar.changePage(assignedPage);
    ui.notifications.info(localize(CONFIG.SR3E.WEAPON.rollMacroAdded));
}

export function findFreeHotbarSlot(
    hotbar: Record<number, string>,
    preferredPage: number
): number | null {
    const firstSlotOnPreferredPage = (preferredPage - 1) * HOTBAR_PAGE_SIZE + 1;
    for (let offset = 0; offset < HOTBAR_PAGE_SIZE; offset++) {
        const slot = firstSlotOnPreferredPage + offset;
        if (!hotbar[slot]) return slot;
    }

    for (let slot = 1; slot <= HOTBAR_PAGE_SIZE * HOTBAR_PAGE_COUNT; slot++) {
        if (!hotbar[slot]) return slot;
    }
    return null;
}

export function registerWeaponMacroAPI(): void {
    const system = game.system as SystemWithAPI;
    const api = system.api ?? {};
    Object.assign(api, { rollWeapon: rollWeaponMacro } satisfies MacroAPI);
    system.api = api;
}

async function rollWeaponMacro(actorUuid: string, itemUuid: string): Promise<void> {
    const actor = await fromUuid<Actor>(actorUuid);
    const item = await fromUuid<Item>(itemUuid);
    if (!actor || !item || item.type !== "weapon" || item.parent?.uuid !== actor.uuid) {
        ui.notifications.warn(localize(CONFIG.SR3E.WEAPON.rollMacroMissing));
        return;
    }

    const user = game.user as unknown as HotbarUser | null;
    if (!user) throw new Error("SR3E | Cannot roll a weapon without an active user.");
    const targetCount = user.targets.size;
    if (targetCount !== 1) {
        const confirmed = await (foundry.applications.api.DialogV2 as any).confirm({
            window: { title: "Continue attack?" },
            content: "<p>No valid target is selected. Continue anyway?</p>",
            yes: { label: "Continue" },
            defaultYes: false,
        });
        if (!confirmed) return;
    }

    const [{ buildWeaponAttack }, { openComposer }] = await Promise.all([
        import("./weaponAttack"),
        import("./composerService.svelte"),
    ]);
    const setup = buildWeaponAttack(actor as never, item as never);
    await actor.sheet?.render(true);
    openComposer(setup, actor);
}
