import { serializeByKey } from "../writeQueue";

type GarageDrop = { type: "Actor"; uuid: string; sr3eGarageVehicle: true; x: number; y: number };
type DropCanvas = {
    scene: { id: string; tokens: { contents: { actorId: string | null; actor?: { uuid: string } | null }[] } } | null;
    tokens: { _onDropActorData: (event: DragEvent, data: GarageDrop) => Promise<unknown> };
};

export function registerGarageTokenDropHook(): void {
    Hooks.on("dropCanvasData", (dropCanvas: DropCanvas, data: Record<string, unknown>, event: DragEvent) => {
        if (data.type !== "Actor" || data.sr3eGarageVehicle !== true || typeof data.uuid !== "string") return;
        const scene = dropCanvas.scene;
        if (!scene) {
            ui.notifications?.warn(game.i18n.localize("sr3e.inventory.garagescenechanged"));
            return false;
        }
        const drop = data as GarageDrop;

        void serializeByKey(`garage-token:${scene.id}:${drop.uuid}`, async () => {
            if (dropCanvas.scene !== scene) {
                ui.notifications?.warn(game.i18n.localize("sr3e.inventory.garagescenechanged"));
                return;
            }
            const exists = scene.tokens.contents.some((token) => {
                const actor = token.actorId ? game.actors?.get(token.actorId) : null;
                return token.actor?.uuid === drop.uuid || `Actor.${token.actorId}` === drop.uuid
                    || actor?._stats?.compendiumSource === drop.uuid;
            });
            if (exists) {
                ui.notifications?.warn(game.i18n.localize("sr3e.inventory.garagealreadyonscene"));
                return;
            }
            await dropCanvas.tokens._onDropActorData(event, drop);
        }).catch((error: unknown) => {
            console.error("SR3E | Garage vehicle placement failed", error);
            ui.notifications?.error(game.i18n.localize("sr3e.inventory.garageplacementfailed"));
        });
        return false;
    });
}
