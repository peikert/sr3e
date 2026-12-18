type MenuEntry = {
    label?: string;
    name?: string;
    icon: string;
    visible?: () => boolean;
    condition?: () => boolean;
    onClick?: (...args: unknown[]) => unknown;
    callback?: (...args: unknown[]) => unknown;
};

const isGM = () => !!(game as any).user?.isGM;
const viewedCombat = (tracker: any) => tracker?.viewed as any;

async function addSelectedTokens(tracker: any): Promise<void> {
    const tokens: any[] = (canvas as any)?.tokens?.controlled ?? [];
    if (!tokens.length) {
        ui.notifications.warn(game.i18n.localize("sr3e.combatTracker.noTokenSelected"));
        return;
    }

    let combat = viewedCombat(tracker);
    if (!combat) {
        combat = await (Combat as any).implementation.create({ scene: (canvas as any).scene?.id, active: true });
    }

    const data = tokens
        .filter(token => token.actor && !combat.combatants.some((c: any) => c.tokenId === token.id))
        .map(token => ({
            tokenId: token.id,
            sceneId: token.scene.id,
            actorId: token.document.actorId,
            hidden: token.document.hidden
        }));
    if (data.length) await combat.createEmbeddedDocuments("Combatant", data);
}

export function registerCombatTrackerMenuHook(): void {
    Hooks.on("getCombatContextOptions", (tracker: any, entries: MenuEntry[]) => {
        const loc = (key: string) => game.i18n.localize(`sr3e.combatTracker.${key}`);
        const hasUnrolled = (npcOnly: boolean) => () =>
            isGM() &&
            !!viewedCombat(tracker)?.combatants.some(
                (c: any) => c.initiative === null && (!npcOnly || c.isNPC)
            );

        entries.unshift(
            {
                label: loc("addSelectedToken"),
                icon: "fa-solid fa-user-plus",
                visible: isGM,
                onClick: () => addSelectedTokens(tracker)
            },
            {
                label: loc("rollAll"),
                icon: "fa-solid fa-dice",
                visible: hasUnrolled(false),
                onClick: () => viewedCombat(tracker)?.rollAll()
            },
            {
                label: loc("rollNPC"),
                icon: "fa-solid fa-dice-d6",
                visible: hasUnrolled(true),
                onClick: () => viewedCombat(tracker)?.rollNPC()
            }
        );
    });
}
