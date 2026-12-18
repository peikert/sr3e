import { localize } from "../../services/utilities";
import { buildWeaponAttack } from "../../services/combat/procedures/weaponAttack";
import { availableUnarmedDamage, buildUnarmedAttack, findUnarmedSkillId } from "../../services/combat/procedures/unarmedAttack";
import { openComposer } from "../../services/combat/procedures/composerService.svelte";
import { selectedWeapon, type WeaponSlot } from "../../services/combat/weaponSelection";

const FIREARM_MODES = new Set(["manual", "semiauto", "burst", "fullauto", "energy"]);
type TokenAttackUser = { targets: Set<Token> };
const WEAPON_SLOTS: { slot: WeaponSlot; label: () => string }[] = [
    { slot: "primaryWeaponId", label: () => localize(CONFIG.SR3E.INVENTORY.primaryweapon) },
    { slot: "secondaryWeaponId", label: () => localize(CONFIG.SR3E.INVENTORY.secondaryweapon) },
];

export function registerTokenWeaponActions(): void {
    Hooks.on<(app: TokenHUD, html: JQuery | HTMLElement) => void>("renderTokenHUD", (app, html) => {
        const token = app.object as Token | undefined;
        const actor = token?.actor;
        if (actor?.type !== "character") return;

        const root = html instanceof HTMLElement ? html : html[0];
        if (!root) return;
        root.querySelectorAll(".sr3e-token-weapon-action").forEach(button => button.remove());
        const controls = root.querySelector<HTMLElement>(".col.right") ?? root;

        for (const { slot, label } of WEAPON_SLOTS) {
            const weapon = selectedWeapon(actor, slot);
            if (!weapon) continue;

            const button = document.createElement("button");
            button.type = "button";
            button.className = "control-icon sr3e-token-weapon-action";
            button.title = `${label()}: ${weapon.name}`;
            button.setAttribute("aria-label", button.title);

            const system = weapon.system as { linkedSkillId?: string; mode?: string; ammoId?: string };
            const ammo = system.ammoId ? actor.items.get(system.ammoId) : undefined;
            const hasAmmo = !FIREARM_MODES.has(system.mode ?? "") || Number(ammo?.system.rounds ?? 0) > 0;
            button.disabled = !system.linkedSkillId || !hasAmmo;

            const icon = document.createElement("i");
            icon.className = slot === "primaryWeaponId" ? "fa-solid fa-crosshairs" : "fa-solid fa-bullseye";
            icon.setAttribute("aria-hidden", "true");
            button.append(icon);

            button.addEventListener("click", async (event) => {
                event.stopPropagation();
                if (button.disabled) return;

                const user = game.user as TokenAttackUser | null;
                if (!user) throw new Error("SR3E | Cannot attack without an active user.");
                const targetCount = user.targets.size;
                if (targetCount !== 1) {
                    const confirmed = await foundry.applications.api.DialogV2.confirm({
                        window: { title: "Continue attack?" },
                        content: "<p>No valid target is selected. Continue anyway?</p>",
                        yes: { label: "Continue" },
                        defaultYes: false,
                    });
                    if (!confirmed) return;
                }

                openComposer(buildWeaponAttack(actor as never, weapon as never, { attackerToken: token?.document }), actor);
            });

            controls.append(button);
        }

        const skillId = findUnarmedSkillId(actor as never);
        const unarmed = availableUnarmedDamage(actor as never);
        const unarmedModes: { mode: "stun" | "killing"; title: string; icon: string }[] = [
            { mode: "stun", title: localize(CONFIG.SR3E.ITEM_EFFECTS.unarmedStun), icon: "fa-hand-fist" },
        ];
        if (unarmed.killing) {
            unarmedModes.push({ mode: "killing", title: localize(CONFIG.SR3E.ITEM_EFFECTS.unarmedKilling), icon: "fa-hand-back-fist" });
        }
        for (const { mode, title, icon } of unarmedModes) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "control-icon sr3e-token-weapon-action";
            button.title = title;
            button.setAttribute("aria-label", title);
            button.disabled = !skillId;
            const iconEl = document.createElement("i");
            iconEl.className = `fa-solid ${icon}`;
            iconEl.setAttribute("aria-hidden", "true");
            button.append(iconEl);
            button.addEventListener("click", (event) => {
                event.stopPropagation();
                if (button.disabled) return;
                openComposer(buildUnarmedAttack(actor as never, mode), actor);
            });
            controls.append(button);
        }
    });
}
