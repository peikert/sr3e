import type { Modifier } from "./modifierList";
import { sumMods } from "./modifierList";
import { resolveSubSchema, type SkillSystem } from "./procedures/resolveLinkedSkill";
import { availableSorceryDice } from "../spells/magicDefenseAccess";

export type DefaultingMode = "attribute" | "skill" | "specialization" | "none";

export type DefaultingResult = {
    mode: DefaultingMode;
    dice: number;
    mods: Modifier[];
};

type ActorSystem = {
    attributes?: Record<string, { value?: number; mod?: number; total?: number }>;
};

export function defaultingAttributeRating(actor: { system: Record<string, unknown> }, key: string): number | null {
    const attrs = (actor.system as ActorSystem).attributes ?? {};
    const attr = attrs[key];
    if (typeof attr?.total === "number" && Number.isFinite(attr.total)) return attr.total;
    if (typeof attr?.value !== "number" || !Number.isFinite(attr.value)) return null;
    if (attr.mod !== undefined && (typeof attr.mod !== "number" || !Number.isFinite(attr.mod))) return null;
    return attr.value + (attr.mod ?? 0);
}

export function computeDefaulting(
    skill: { system: Record<string, unknown>; type?: string; name?: string } | null,
    specIndex: number | null,
    linkedAttributeKey: string | null,
    caller: { system: Record<string, unknown>; getFlag?: (scope: string, key: string) => unknown },
    baseTN: number,
    nonDefaultingMods: Modifier[],
    openTest = false,
): DefaultingResult {
    const none: DefaultingResult = { mode: "none", dice: 0, mods: [] };

    const preTN = baseTN + sumMods(nonDefaultingMods);
    if (!openTest && preTN >= 8) return none;

    if (skill === null) {
        if (linkedAttributeKey === null) return none;
        const dice = defaultingAttributeRating(caller, linkedAttributeKey);
        if (dice === null) return none;
        return {
            mode: "attribute",
            dice,
            mods: [
                { name: "defaulting-attribute", value: 4, forbidPool: true },
            ],
        };
    }

    // Skill ratings live nested under activeSkill/knowledgeSkill/languageSkill
    // depending on skillType, not as a flat .value on the item's system —
    // resolveSubSchema is the one place that navigates this correctly.
    const ss = resolveSubSchema(skill.system as SkillSystem);

    if (specIndex !== null && ss.specializations?.[specIndex] !== undefined) {
        const baseRating = ss.value ?? 0;
        const specRating = ss.specializations[specIndex].value ?? 0;
        const cap = Math.floor(baseRating / 2);
        return {
            mode: "specialization",
            dice: availableSorceryDice(caller, { type: skill.type ?? "", name: skill.name }, specRating),
            mods: [
                { name: "defaulting-spec", value: 3, poolCap: cap },
            ],
        };
    }

    const rating = ss.value ?? 0;
    const cap = Math.floor(rating / 2);
    return {
        mode: "skill",
        dice: availableSorceryDice(caller, { type: skill.type ?? "", name: skill.name }, rating),
        mods: [
            { name: "defaulting-skill", value: 2, poolCap: cap },
        ],
    };

}
