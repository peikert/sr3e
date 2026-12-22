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
    "SkillGroup",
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
    description?: string;
    specializations: string[];
    skillGroup?: string;
    mergeSpecializations?: boolean;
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
            row.description ?? "",
            row.specializations.join(SPECIALIZATION_SEPARATOR),
            row.skillGroup ?? "",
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
            skillGroup: type === "active" ? sub.skillGroup ?? "" : "",
        };
    }).sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
    return skillsToTsv(rows);
}

export function exportSkillCatalogMarkdown(): string {
    const { rows } = parseSkillsTsv(exportSkillCatalogTsv());
    const includeDescription = rows.some(row => row.description);
    const header = ["Name", "Attribute", "Type", "Dice Pool", "Specialization", "SkillGroup"];
    if (includeDescription) header.push("Description");
    const escape = (value: string) => value.replace(/\|/g, "\\|").replace(/\r?\n/g, "\\n");
    const table = [
        `| ${header.join(" | ")} |`,
        `| ${header.map(() => "---").join(" | ")} |`,
        ...rows.map(row => {
            const values = [row.name, row.attribute, row.type, row.dicePool, row.specializations.join(", "), row.skillGroup ?? ""];
            if (includeDescription) values.push(row.description ?? "");
            return `| ${values.map(escape).join(" | ")} |`;
        }),
    ];
    return `${table.join("\n")}\n`;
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
            if (row.description !== undefined && (system.description ?? "") !== row.description) changes["system.description"] = row.description;
            const specializations = row.mergeSpecializations
                ? [...new Set([...(system.specializationOptions ?? []), ...row.specializations])]
                : row.specializations;
            if (JSON.stringify(system.specializationOptions ?? []) !== JSON.stringify(specializations)) {
                changes["system.specializationOptions"] = specializations;
            }
            if (row.attribute && (sub.linkedAttribute ?? "") !== row.attribute) {
                changes[`system.${row.type}Skill.linkedAttribute`] = row.attribute;
            }
            if (row.type === "active" && (sub.associatedDicePool ?? "") !== row.dicePool) {
                changes["system.activeSkill.associatedDicePool"] = row.dicePool;
            }
            if (row.type === "active" && row.skillGroup !== undefined && (sub.skillGroup ?? "") !== row.skillGroup) {
                changes["system.activeSkill.skillGroup"] = row.skillGroup;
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

export function parseSkillsTsv(text: string, mergeDuplicates = false): SkillTsvParseResult {
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim() !== "");
    const errors: string[] = [];
    const rows: SkillTsvRow[] = [];
    if (lines.length === 0) return { rows, errors: ["The file is empty."] };

    const header = (lines[0] ?? "").split("\t").map((cell) => cell.trim());
    const indexOf = (column: string): number => header.findIndex((value) => value.toLowerCase() === column.toLowerCase());
    const missing = ["name", "type"].filter((column) => indexOf(column) === -1);
    if (missing.length > 0) {
        return { rows, errors: [`Missing required column(s): ${missing.join(", ")}.`] };
    }

    const seen = new Map<string, SkillTsvRow>();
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
        const previous = seen.get(key);
        if (previous && !mergeDuplicates) {
            return void errors.push(`Line ${lineNumber} (${name}): duplicate of an earlier line.`);
        }

        const specializations = cell("specializations")
            .split(SPECIALIZATION_SEPARATOR)
            .map((entry) => entry.trim())
            .filter(Boolean);

        const row: SkillTsvRow = {
            name,
            type,
            attribute,
            dicePool: type === "active" ? dicePool : "",
            description: cell("description"),
            specializations: [...new Set(specializations)],
            ...(indexOf("SkillGroup") !== -1 ? { skillGroup: type === "active" ? cell("SkillGroup") : "" } : {}),
        };
        if (previous) {
            if (previous.attribute !== row.attribute || previous.dicePool !== row.dicePool || previous.skillGroup !== row.skillGroup) {
                return void errors.push(`Line ${lineNumber} (${name}): conflicting duplicate.`);
            }
            previous.specializations = [...new Set([...previous.specializations, ...row.specializations])];
        } else {
            seen.set(key, row);
            rows.push(row);
        }
    });

    return { rows, errors };
}

export function parseSkillMarkdown(text: string): SkillTsvParseResult {
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
    const headerIndex = lines.findIndex((line, index) =>
        line.trim().startsWith("|")
        && /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(lines[index + 1] ?? "")
        && line.toLowerCase().includes("name")
        && line.toLowerCase().includes("type"));
    if (headerIndex < 0) return { rows: [], errors: ["No skill table found."] };
    const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, "|"));
    const header = cells(lines[headerIndex] ?? "").map(cell => cell.toLowerCase().replace(/\s+/g, ""));
    const columns = ["name", "type", "attribute", "dicepool", "specialization", "skillgroup", "description"];
    const indexes = columns.map(column => header.indexOf(column));
    if ((indexes[0] ?? -1) < 0 || (indexes[1] ?? -1) < 0) return { rows: [], errors: ["Missing required columns: Name and Type."] };
    const tsv = ["name\ttype\tattribute\tdicePool\tspecializations\tSkillGroup\tdescription"];
    for (const line of lines.slice(headerIndex + 2)) {
        if (!line.trim().startsWith("|")) break;
        const fields = cells(line);
        if (fields.every(field => !field)) continue;
        tsv.push(indexes.map((index, i) => {
            const value = index < 0 ? "" : fields[index] ?? "";
            return (i === 4 ? value.split(",").map(entry => entry.trim()).filter(Boolean).join("|") : value).replace(/\t/g, " ");
        }).join("\t"));
    }
    const result = parseSkillsTsv(tsv.join("\n"), true);
    for (const row of result.rows) {
        if ((indexes[6] ?? -1) < 0) delete row.description;
        row.mergeSpecializations = true;
        if ((indexes[5] ?? -1) < 0) delete row.skillGroup;
    }
    return result;
}
