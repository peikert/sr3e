import { afterEach, describe, expect, it, vi } from "vitest";
import { exportSkillCatalogMarkdown, importSkillRows, parseSkillMarkdown, parseSkillsTsv, skillsToTsv } from "./skillCatalogTsv";

afterEach(() => vi.unstubAllGlobals());

describe("skill catalog TSV", () => {
    it("round-trips rows", () => {
        const rows = [{
            name: "Firearms",
            type: "active" as const,
            attribute: "quickness",
            dicePool: "combat",
            description: "Line one\nLine two",
            specializations: ["Pistols", "Rifles"],
            skillGroup: "group009",
        }];
        expect(parseSkillsTsv(skillsToTsv(rows))).toEqual({ rows, errors: [] });
    });

    it("reports invalid and duplicate rows but keeps valid ones", () => {
        const text = [
            "name\ttype\tattribute\tdicePool\tdescription\tspecializations",
            "Stealth\tactive\tquickness\t\t\t",
            "stealth\tactive\tquickness\t\t\t",
            "Bad\tweird\t\t\t\t",
            "Odd\tactive\tluck\t\t\t",
        ].join("\n");
        const result = parseSkillsTsv(text);
        expect(result.rows.map((row) => row.name)).toEqual(["Stealth"]);
        expect(result.errors).toHaveLength(3);
    });

    it("requires name and type columns", () => {
        expect(parseSkillsTsv("foo\tbar\n1\t2").errors[0]).toMatch(/Missing required/);
    });

    it("imports the Obsidian table and combines duplicate specializations", () => {
        const result = parseSkillMarkdown([
            "| Name | Attribute | Type | Dice Pool | Specialization | SkillGroup |",
            "| --- | --- | --- | --- | --- | --- |",
            "| Pistolen | quickness | active | Combat | Schwer, Leicht | group009 |",
            "| Paranormale Wesen | intelligence | knowledge | | Urban | |",
            "| Paranormale Wesen | intelligence | knowledge | | Critter | |",
        ].join("\n"));
        expect(result.errors).toEqual([]);
        expect(result.rows[0]).toMatchObject({
            name: "Pistolen", dicePool: "combat", skillGroup: "group009",
            specializations: ["Schwer", "Leicht"], mergeSpecializations: true,
        });
        expect(result.rows[0]).not.toHaveProperty("description");
        expect(result.rows[1]?.specializations).toEqual(["Urban", "Critter"]);
    });

    it("reports conflicting duplicate definitions rather than silently merging them", () => {
        const result = parseSkillMarkdown([
            "| Name | Attribute | Type | Dice Pool | Specialization | SkillGroup |",
            "| --- | --- | --- | --- | --- | --- |",
            "| Pistolen | quickness | active | Combat | | one |",
            "| Pistolen | quickness | active | Combat | | two |",
        ].join("\n"));
        expect(result.errors).toHaveLength(1);
        expect(result.errors[0]).toContain("conflicting duplicate");
    });

    it("keeps the group unspecified when importing a legacy TSV", () => {
        const result = parseSkillsTsv("name\ttype\nStealth\tactive");
        expect(result.rows[0]).not.toHaveProperty("skillGroup");
    });

    it("updates group and adds specializations without overwriting an absent description", async () => {
        const update = vi.fn(async (_changes: Record<string, unknown>) => {});
        vi.stubGlobal("game", { items: { contents: [{
            type: "skill", name: "Pistolen",
            flags: { sr3e: { skillCatalog: { definition: true } } },
            system: {
                skillType: "active", description: "Existing description",
                specializationOptions: ["Existing"],
                activeSkill: { linkedAttribute: "quickness", associatedDicePool: "combat", skillGroup: "" },
            },
            update,
        }] } });
        const { rows } = parseSkillMarkdown([
            "| Name | Attribute | Type | Dice Pool | Specialization | SkillGroup |",
            "| --- | --- | --- | --- | --- | --- |",
            "| Pistolen | quickness | active | Combat | Heavy, Light | group009 |",
        ].join("\n"));
        expect((await importSkillRows(rows)).updated).toBe(1);
        expect(update).toHaveBeenCalledWith({
            "system.activeSkill.skillGroup": "group009",
            "system.specializationOptions": ["Existing", "Heavy", "Light"],
        });
        const exported = exportSkillCatalogMarkdown();
        const roundTrip = parseSkillMarkdown(exported);
        expect(roundTrip.rows[0]).toMatchObject({ description: "Existing description", specializations: ["Existing"] });
    });
});
