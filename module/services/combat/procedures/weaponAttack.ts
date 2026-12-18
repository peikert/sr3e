import { classifyWeapon } from "../orchestration/weaponClassifier";
import { buildFirearmSetup } from "./firearmSetup";
import { buildMeleeSetup } from "./meleeSetup";
import { localize } from "../../../services/utilities";
import type { ProcedureSetup } from "./simpleSetups";

const FIREARM_MODES = ["manual", "semiauto", "burst", "fullauto", "energy"];

type AnyActor = { id: string; system: Record<string, unknown>; items: { get: (id: string) => { system: Record<string, unknown> } | undefined } };
type AnyItem = { system: Record<string, unknown> };
type WeaponAttackOptions = { attackerToken?: { x?: number; y?: number } | null };

export function buildWeaponAttack(actor: AnyActor, item: AnyItem, options: WeaponAttackOptions = {}): ProcedureSetup {
    const ammoAvailable = resolveAmmoCount(actor, item);
    const cls = classifyWeapon(item, ammoAvailable);

    if (cls.isFirearm) {
        const attackerToken = options.attackerToken ?? resolveAttackerToken();
        const targetToken = resolveTargetToken();
        const setup = buildFirearmSetup(actor as never, item as never, {
            declaredRounds: cls.declaredRounds,
            ammoAvailable,
            attackerToken,
            targetToken,
        });
        const sys = item.system as { fireModes?: unknown };
        const modes = Array.isArray(sys.fireModes)
            ? (sys.fireModes as string[]).filter(m => FIREARM_MODES.includes(m))
            : [];
        if (cls.mode && !modes.includes(cls.mode)) modes.push(cls.mode);
        const updatable = item as unknown as { update?: (d: Record<string, unknown>) => Promise<unknown> };
        if (modes.length > 1 && updatable.update) {
            setup.fireModeControl = {
                value: cls.mode,
                options: modes.map(value => ({
                    value,
                    label: localize((CONFIG.SR3E.WEAPON_MODES as Record<string, string>)[value] ?? value),
                })),
                onChange: async (mode: string) => {
                    await updatable.update!({ "system.mode": mode });
                    return buildWeaponAttack(actor, item);
                },
            };
        }
        return setup;
    }

    if (cls.isMelee) {
        return buildMeleeSetup(actor as never, item as never);
    }

    const weaponName = (item as unknown as { name?: string }).name ?? "weapon";
    if (typeof ui !== "undefined") {
        ui.notifications?.warn(`Weapon "${weaponName}" has no fire mode set. Configure it in the weapon sheet.`);
    }
    return buildMeleeSetup(actor as never, item as never);
}

function resolveAmmoCount(actor: AnyActor, item: AnyItem): number | null {
    const ws = item.system as { ammoId?: string };
    if (!ws.ammoId) return null;
    const ammo = actor.items.get(ws.ammoId);
    return (ammo?.system as { rounds?: number } | undefined)?.rounds ?? null;
}

function resolveAttackerToken(): { x?: number; y?: number } | null {
    if (typeof canvas === "undefined") return null;
    return (canvas as any).tokens?.controlled?.[0]?.document ?? null;
}

function resolveTargetToken(): { x?: number; y?: number } | null {
    if (typeof game === "undefined") return null;
    const targets = (game.user as any)?.targets;
    if (!targets || targets.size === 0) return null;
    return [...targets][0]?.document ?? null;
}
