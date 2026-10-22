import { describe, expect, it } from "vitest";
import { parseSkillsTsv, skillsToTsv } from "./skillCatalogTsv";

describe("skill catalog TSV", () => {
    it("round-trips rows", () => {
        const rows = [{
            name: "Firearms",
            type: "active" as const,
            attribute: "quickness",
            dicePool: "combat",
            description: "Line one\nLine two",
            specializations: ["Pistols", "Rifles"],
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
});
