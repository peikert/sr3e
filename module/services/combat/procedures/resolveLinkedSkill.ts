import { availableSorceryDice } from "../../spells/magicDefenseAccess";

export type SkillSubSchema = {
    value?: number;
    linkedAttribute?: string;
    skillGroup?: string;
    specializations?: Array<{ value?: number; name?: string }>;
};

export type SkillSystem = {
    skillType?: string;
    activeSkill?: SkillSubSchema;
    knowledgeSkill?: SkillSubSchema;
    languageSkill?: SkillSubSchema;
};

type Item = { id: string; name?: string; type: string; system: Record<string, unknown> };
type Actor = { items: { get?: (id: string) => Item | undefined; contents?: Item[] }; getFlag?: (scope: string, key: string) => unknown };

export type LinkedSkillResolution = {
    skillId: string;
    specIndex: number | null;
    skill: Item;
    dice: number;
    rawDice: number;
    linkedAttribute: string | null;
    specName: string | null;
    specHasOwnValue: boolean;
};

export function parseLinkedSkillId(id: string): { skillId: string; specIndex: number | null } {
    if (!id) return { skillId: "", specIndex: null };
    const sep = id.indexOf("::");
    if (sep === -1) return { skillId: id, specIndex: null };
    const specIndex = parseInt(id.slice(sep + 2), 10);
    return { skillId: id.slice(0, sep), specIndex: isNaN(specIndex) ? null : specIndex };
}

export function resolveSubSchema(system: SkillSystem): SkillSubSchema {
    const subKey = `${system.skillType ?? "active"}Skill` as keyof SkillSystem;
    return (system[subKey] as SkillSubSchema | undefined) ?? {};
}

export function resolveLinkedSkill(
    actor: Actor,
    linkedSkillId: string,
): LinkedSkillResolution | null {
    const { skillId, specIndex } = parseLinkedSkillId(linkedSkillId);
    if (!skillId) return null;

    const skill = actor.items.get?.(skillId) ?? actor.items.contents?.find(i => i.id === skillId);
    if (!skill) return null;

    const ss = resolveSubSchema(skill.system as SkillSystem);
    const baseRating = ss.value ?? 0;

    let dice = baseRating;
    let specName: string | null = null;
    let specHasOwnValue = false;

    if (specIndex !== null && ss.specializations?.[specIndex] !== undefined) {
        const spec = ss.specializations[specIndex];
        specHasOwnValue = spec.value !== undefined;
        dice = spec.value ?? baseRating;
        specName = spec.name ?? null;
    }

    return {
        skillId,
        specIndex,
        skill,
        dice: availableSorceryDice(actor, skill, dice),
        rawDice: dice,
        linkedAttribute: ss.linkedAttribute ?? null,
        specName,
        specHasOwnValue,
    };
}

export type DefaultingCandidate = {
    linkedSkillId: string; // skillId, or "skillId::specIndex" for a specialization
    label: string;
    rating: number;
};

function attributeCategory(attribute: string | undefined): string | undefined {
    if (["body", "quickness", "strength"].includes(attribute ?? "")) return "physical";
    if (["charisma", "intelligence", "willpower"].includes(attribute ?? "")) return "mental";
    if (["reaction", "magic", "essence"].includes(attribute ?? "")) return "special";
    return undefined;
}

export function listDefaultingCandidates(
    actor: Actor,
    linkedAttributeKey: string,
    excludeSkillId: string | null,
): DefaultingCandidate[] {
    const skills = actor.items.contents ?? [];
    const candidates: DefaultingCandidate[] = [];
    const source = skills.find(item => item.type === "skill" && item.id === excludeSkillId);
    const sourceSystem = source?.system as SkillSystem | undefined;
    const group = sourceSystem?.skillType === "active"
        ? (sourceSystem.activeSkill?.skillGroup ?? "").trim().normalize("NFKC").toLowerCase()
        : null;

    for (const item of skills) {
        if (item.type !== "skill" || item.id === excludeSkillId) continue;
        const system = item.system as SkillSystem;
        const ss = resolveSubSchema(system);
        if (group !== null) {
            const sourceCategory = attributeCategory(linkedAttributeKey);
            const candidateCategory = attributeCategory(ss.linkedAttribute);
            if (!group || system.skillType !== "active"
                || (ss.skillGroup ?? "").trim().normalize("NFKC").toLowerCase() !== group
                || (sourceCategory && candidateCategory && sourceCategory !== candidateCategory)) continue;
        } else if (ss.linkedAttribute !== linkedAttributeKey) continue;

        if ((ss.value ?? 0) > 0) {
            candidates.push({ linkedSkillId: item.id, label: item.name ?? "Skill", rating: ss.value ?? 0 });
        }
        (ss.specializations ?? []).forEach((spec, i) => {
            if ((spec.value ?? ss.value ?? 0) <= 0) return;
            candidates.push({
                linkedSkillId: `${item.id}::${i}`,
                label: `${item.name ?? "Skill"} — ${spec.name ?? "Specialization"}`,
                rating: spec.value ?? ss.value ?? 0,
            });
        });
    }

    return candidates;
}
