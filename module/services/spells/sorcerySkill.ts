type SkillLike = {
    id?: string;
    name?: string;
    type: string;
    system?: Record<string, any>;
};

const SORCERY_NAMES = new Set(["sorcery", "hexerei"]);
const SPELLCASTING_SPECIALIZATIONS = new Set(["spruchzauberei", "spellcasting"]);
const SPELL_DEFENSE_SPECIALIZATIONS = new Set(["spruchabwehr", "spell defense", "spell defence"]);

export function isSorcerySkill(item: { type: string; name?: string }): boolean {
    return item.type === "skill" && SORCERY_NAMES.has(String(item.name ?? "").trim().toLowerCase());
}

export function resolveSorcerySkill(items: readonly SkillLike[]): { id: string; dice: number } | null {
    const skill = items.find(item =>
        item.type === "skill" &&
        String(item.name ?? "").trim().toLowerCase() === "hexerei" &&
        hasSpellcastingSpecialization(item)
    ) ?? items.find(item =>
        isSorcerySkill(item)
    );
    if (!skill) return null;

    const sub = skill.system?.[`${skill.system?.skillType ?? "active"}Skill`] ?? {};
    const specialization = sub.specializations?.find((spec: { name?: string }) =>
        SPELLCASTING_SPECIALIZATIONS.has(String(spec.name ?? "").trim().toLowerCase())
    );
    return { id: skill.id ?? "", dice: Number(specialization?.value ?? sub.value ?? 0) };
}

export function resolveSorceryDefenseDice(items: readonly SkillLike[]): number {
    const skill = items.find(isSorcerySkill);
    if (!skill) return 0;
    const sub = skill.system?.[`${skill.system?.skillType ?? "active"}Skill`] ?? {};
    const specialization = sub.specializations?.find((spec: { name?: string }) =>
        SPELL_DEFENSE_SPECIALIZATIONS.has(String(spec.name ?? "").trim().toLowerCase())
    );
    return Math.max(Number(sub.value ?? 0), Number(specialization?.value ?? 0));
}

export function resolveSorceryRating(items: readonly SkillLike[]): number {
    const skill = items.find(isSorcerySkill);
    if (!skill) return 0;
    const sub = skill.system?.[`${skill.system?.skillType ?? "active"}Skill`] ?? {};
    return Number(sub.value ?? 0);
}

function hasSpellcastingSpecialization(item: SkillLike): boolean {
    const sub = item.system?.[`${item.system?.skillType ?? "active"}Skill`] ?? {};
    return sub.specializations?.some((spec: { name?: string }) =>
        SPELLCASTING_SPECIALIZATIONS.has(String(spec.name ?? "").trim().toLowerCase())
    ) ?? false;
}
