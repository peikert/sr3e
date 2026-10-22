import {
    createSkillCatalogEntry,
    listSkillCatalogEntries,
    type SkillCategory,
} from "./skillCatalog";

export const SKILL_TSV_COLUMNS = [
    "name",
    "type",
    "attribute",
    "dicePool",
    "description",
    "specializations",
] as const;

export const SKILL_TSV_ATTRIBUTES = [
    "body", "quickness", "strength", "charisma", "intelligence", "willpower", "reaction", "magic",
];
export const SKILL_TSV_DICE_POOLS = [
    "", "astral", "astralCombat", "combat", "hacking", "control", "spell", "athletics", "social", "task",
];

const SKILL_TSV_TYPES: SkillCategory[] = ["active", "knowledge", "language"];
const SPECIALIZATION_SEPARATOR = "|";

export type SkillTsvRow = {
    name: string;
    type: SkillCategory;
    attribute: string;
    dicePool: string;
    description: string;
    specializations: string[];
};

export type SkillTsvParseResult = {
    rows: SkillTsvRow[];
    errors: string[];
};

function escapeCell(value: string): string {
    return value.replace(/\t/g, " ").replace(/\r?\n/g, "\\n");
}

function unescapeCell(value: string): string {
    return value.replace(/\\n/g, "\n");
}

export function skillsToTsv(rows: SkillTsvRow[]): string {
    const lines = [SKILL_TSV_COLUMNS.join("\t")];
    for (const row of rows) {
        lines.push([
            row.name,
            row.type,
            row.attribute,
            row.dicePool,
            row.description,
            row.specializations.join(SPECIALIZATION_SEPARATOR),
        ].map(escapeCell).join("\t"));
    }
    return `${lines.join("\n")}\n`;
}

export type SkillTsvImportSummary = { created: number; updated: number; unchanged: number; failed: string[] };

function normalizeName(name: string): string {
    return name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function exportSkillCatalogTsv(): string {
    const rows = listSkillCatalogEntries().map((item): SkillTsvRow => {
        const system = item.system as Record<string, any>;
        const type = system.skillType as SkillCategory;
        const sub = system[`${type}Skill`] ?? {};
        return {
            name: item.name ?? "",
            type,
            attribute: sub.linkedAttribute ?? "",
            dicePool: type === "active" ? sub.associatedDicePool ?? "" : "",
            description: system.description ?? "",
            specializations: [...(system.specializationOptions ?? [])],
        };
    }).sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
    return skillsToTsv(rows);
}

export async function importSkillRows(rows: SkillTsvRow[]): Promise<SkillTsvImportSummary> {
    const summary: SkillTsvImportSummary = { created: 0, updated: 0, unchanged: 0, failed: [] };
    for (const row of rows) {
        try {
            const existing = listSkillCatalogEntries().find((item) =>
                (item.system as Record<string, any>).skillType === row.type
                && normalizeName(item.name ?? "") === normalizeName(row.name));
            const entry = existing ?? await createSkillCatalogEntry(row.name, row.type);
            const system = entry.system as Record<string, any>;
            const sub = system[`${row.type}Skill`] ?? {};
            const changes: Record<string, unknown> = {};
            if ((system.description ?? "") !== row.description) changes["system.description"] = row.description;
            if (JSON.stringify(system.specializationOptions ?? []) !== JSON.stringify(row.specializations)) {
                changes["system.specializationOptions"] = row.specializations;
            }
            if (row.attribute && (sub.linkedAttribute ?? "") !== row.attribute) {
                changes[`system.${row.type}Skill.linkedAttribute`] = row.attribute;
            }
            if (row.type === "active" && (sub.associatedDicePool ?? "") !== row.dicePool) {
                changes["system.activeSkill.associatedDicePool"] = row.dicePool;
            }
            if (Object.keys(changes).length > 0) await entry.update(changes);
            if (!existing) summary.created++;
            else if (Object.keys(changes).length > 0) summary.updated++;
            else summary.unchanged++;
        } catch (error) {
            summary.failed.push(`${row.name}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    return summary;
}

export function parseSkillsTsv(text: string): SkillTsvParseResult {
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim() !== "");
    const errors: string[] = [];
    const rows: SkillTsvRow[] = [];
    if (lines.length === 0) return { rows, errors: ["The file is empty."] };

    const header = (lines[0] ?? "").split("\t").map((cell) => cell.trim());
    const indexOf = (column: string): number => header.indexOf(column);
    const missing = ["name", "type"].filter((column) => indexOf(column) === -1);
    if (missing.length > 0) {
        return { rows, errors: [`Missing required column(s): ${missing.join(", ")}.`] };
    }

    const seen = new Set<string>();
    lines.slice(1).forEach((line, lineIndex) => {
        const lineNumber = lineIndex + 2;
        const cells = line.split("\t");
        const cell = (column: string): string => unescapeCell((cells[indexOf(column)] ?? "").trim());

        const name = cell("name");
        const type = cell("type").toLowerCase() as SkillCategory;
        const attribute = cell("attribute").toLowerCase() || (type === "active" ? "" : "intelligence");
        const rawDicePool = cell("dicePool");
        const dicePool = SKILL_TSV_DICE_POOLS.find((pool) => pool.toLowerCase() === rawDicePool.toLowerCase()) ?? rawDicePool;

        if (!name) return void errors.push(`Line ${lineNumber}: name is missing.`);
        if (!SKILL_TSV_TYPES.includes(type)) {
            return void errors.push(`Line ${lineNumber} (${name}): type must be active, knowledge or language.`);
        }
        if (attribute && !SKILL_TSV_ATTRIBUTES.includes(attribute)) {
            return void errors.push(`Line ${lineNumber} (${name}): unknown attribute "${attribute}".`);
        }
        if (!SKILL_TSV_DICE_POOLS.includes(dicePool)) {
            return void errors.push(`Line ${lineNumber} (${name}): unknown dice pool "${dicePool}".`);
        }

        const key = `${type}:${name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")}`;
        if (seen.has(key)) {
            return void errors.push(`Line ${lineNumber} (${name}): duplicate of an earlier line.`);
        }
        seen.add(key);

        const specializations = cell("specializations")
            .split(SPECIALIZATION_SEPARATOR)
            .map((entry) => entry.trim())
            .filter(Boolean);

        rows.push({
            name,
            type,
            attribute,
            dicePool: type === "active" ? dicePool : "",
            description: cell("description"),
            specializations: [...new Set(specializations)],
        });
    });

    return { rows, errors };
}
