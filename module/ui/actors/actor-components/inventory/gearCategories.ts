import { localize } from "../../../../services/utilities";
import { gadgetTargetLabel } from "../../../../services/gadgets/gadgetTargets";
import { FIRE_MODE_ABBREVIATIONS } from "../../../../../lang/config/WeaponConfig";
import { gadgetQuantity, inventoryItemWeight } from "../../../../services/gadgets/gadgetQuantity";

export type GearColumn = {
    label: () => string;
    value: (item: Item) => string;
    action?: "reload" | "quantity";
};

export type GearCategory = {
    key: string;
    label: () => string;
    itemTypes: string[];
    columns: GearColumn[];
    emptyText: string;
};

const FIREARM_MODES = new Set(["manual", "semiauto", "burst", "fullauto", "energy"]);

const MODE_ABBREVIATIONS: Record<string, string> = {
    ...FIRE_MODE_ABBREVIATIONS,
    blade: "Blade",
    blunt: "Blunt",
    explosive: "Expl",
};

const DAMAGE_CODES: Record<string, string> = {
    l: "L", m: "M", s: "S", d: "D",
    lStun: "L(S)", mStun: "M(S)", sStun: "S(S)", dStun: "D(S)",
};

const sysOf = (item: Item) => item.system as Record<string, any>;
const loc = (map: Record<string, string> | undefined, key: string | undefined): string =>
    key ? localize(map?.[key] ?? key) : "—";

const costColumn: GearColumn = {
    label: () => "¥",
    value: (item) => String((sysOf(item).commodity?.cost ?? 0) * gadgetQuantity(item)),
};

const weightColumn: GearColumn = {
    label: () => `${localize(CONFIG.SR3E.PORTABILITY.weight)} (${localize(CONFIG.SR3E.PORTABILITY.weightunit)})`,
    value: (item) => String(inventoryItemWeight(item)),
};

function roundsText(item: Item, actor: Actor | null | undefined): string {
    const sys = sysOf(item);
    if (item.type === "ammunition") {
        const max = Number(sys.maxCapacity ?? 0);
        return max > 0 ? `${sys.rounds ?? 0}/${max}` : String(sys.rounds ?? 0);
    }
    if (!FIREARM_MODES.has(sys.mode ?? "")) return "—";
    const ammo = sys.ammoId ? (actor ?? (item as any).parent)?.items?.get(sys.ammoId) : null;
    if (!ammo) return "—";
    const max = Number(ammo.system?.maxCapacity ?? 0);
    return max > 0 ? `${ammo.system?.rounds ?? 0}/${max}` : String(ammo.system?.rounds ?? 0);
}

export const GEAR_CATEGORIES: GearCategory[] = [
    {
        key: "weapon",
        label: () => localize(CONFIG.SR3E.WEAPON.weapon),
        itemTypes: ["weapon"],
        emptyText: "No weapons yet.",
        columns: [
            {
                label: () => localize(CONFIG.SR3E.WEAPON.mode),
                value: (i) => {
                    const sys = sysOf(i);
                    const modes: string[] = Array.isArray(sys.fireModes) && sys.fireModes.length > 0 ? sys.fireModes : [sys.mode];
                    return modes.filter(Boolean).map((m) => MODE_ABBREVIATIONS[m] ?? m).join("/") || "—";
                },
            },
            {
                label: () => localize(CONFIG.SR3E.WEAPON.damage),
                value: (i) => {
                    const sys = sysOf(i);
                    const dmg = Number(sys.damage?.value ?? 0) + Number(sys.damage?.mod ?? 0);
                    const code = DAMAGE_CODES[sys.damageType] ?? "";
                    return `${dmg}${code}`;
                },
            },
            {
                label: () => "RC",
                value: (i) => {
                    const rc = sysOf(i).recoilComp;
                    return String(Number(rc?.value ?? 0) + Number(rc?.mod ?? 0));
                },
            },
            {
                label: () => localize(CONFIG.SR3E.WEAPON.ammunitionClass),
                value: (i) => loc(CONFIG.SR3E.AMMO_CLASSES, sysOf(i).ammunitionClass),
            },
            {
                label: () => localize(CONFIG.SR3E.AMMUNITION.rounds),
                value: (i) => roundsText(i, null),
                action: "reload",
            },
            weightColumn,
            costColumn,
        ],
    },
    {
        key: "ammunition",
        label: () => localize(CONFIG.SR3E.AMMUNITION.ammunition),
        itemTypes: ["ammunition"],
        emptyText: "No ammunition yet.",
        columns: [
            {
                label: () => localize(CONFIG.SR3E.AMMUNITION.class),
                value: (i) => loc(CONFIG.SR3E.AMMO_CLASSES, sysOf(i).ammunitionClass),
            },
            { label: () => localize(CONFIG.SR3E.AMMUNITION.type), value: (i) => loc(CONFIG.SR3E.AMMO_TYPES, sysOf(i).type) },
            { label: () => localize(CONFIG.SR3E.AMMUNITION.rounds), value: (i) => roundsText(i, null) },
            weightColumn,
            costColumn,
        ],
    },
    {
        key: "wearable",
        label: () => localize(CONFIG.SR3E.WEARABLE.wearable),
        itemTypes: ["wearable"],
        emptyText: "No wearables yet.",
        columns: [
            { label: () => localize(CONFIG.SR3E.WEARABLE.ballistic), value: (i) => String(sysOf(i).ballistic ?? 0) },
            { label: () => localize(CONFIG.SR3E.WEARABLE.impact), value: (i) => String(sysOf(i).impact ?? 0) },
            weightColumn,
            costColumn,
        ],
    },
    {
        key: "gadget",
        label: () => localize(CONFIG.SR3E.ITEM_TYPES.gadget),
        itemTypes: ["gadget", "medical"],
        emptyText: "No gadgets yet.",
        columns: [
            {
                label: () => localize(CONFIG.SR3E.GADGET.type),
                value: (i) => (i.type === "medical" ? localize(CONFIG.SR3E.MEDICAL.medical) : gadgetTargetLabel(sysOf(i).type)),
            },
            {
                label: () => localize(CONFIG.SR3E.GADGET.quantity),
                value: (i) => i.type === "gadget" ? String(gadgetQuantity(i)) : "—",
                action: "quantity",
            },
            weightColumn,
            costColumn,
        ],
    },
    {
        key: "focus",
        label: () => localize(CONFIG.SR3E.ITEM_TYPES.focus),
        itemTypes: ["focus"],
        emptyText: "No foci yet.",
        columns: [
            { label: () => localize(CONFIG.SR3E.FOCUS.type), value: (i) => loc(CONFIG.SR3E.FOCUS_TYPES, sysOf(i).focusType) },
            { label: () => localize(CONFIG.SR3E.FOCUS.force), value: (i) => String(sysOf(i).force ?? 0) },
            weightColumn,
            costColumn,
        ],
    },
    {
        key: "tech",
        label: () => localize(CONFIG.SR3E.ITEM_TYPES.vehiclecontrolrig),
        itemTypes: ["vehiclecontrolrig"],
        emptyText: "No control rigs yet.",
        columns: [weightColumn, costColumn],
    },
];

export const GEAR_ITEM_TYPES = GEAR_CATEGORIES.flatMap((c) => c.itemTypes);
