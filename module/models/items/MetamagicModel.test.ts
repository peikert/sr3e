import { afterEach, describe, expect, it, vi } from "vitest";

type FieldOptions = {
   required: boolean;
   blank?: boolean;
   initial: string;
   choices?: string[];
};

class TestStringField {
   constructor(readonly options: FieldOptions) {}

   validate(value: string | undefined): boolean {
      const actual = value ?? this.options.initial;
      return (actual !== "" || this.options.blank === true)
         && (!this.options.choices || this.options.choices.includes(actual));
   }
}

afterEach(() => vi.unstubAllGlobals());

describe("metamagic schema", () => {
   it("accepts legacy catalog items with missing optional text fields and rejects unknown techniques", async () => {
      vi.stubGlobal("foundry", { abstract: { TypeDataModel: class {} } });
      vi.stubGlobal("StringField", TestStringField);
      const { default: MetamagicModel } = await import("./MetamagicModel");
      const schema = MetamagicModel.defineSchema() as unknown as {
         technique: TestStringField;
         englishName: TestStringField;
         description: TestStringField;
         journalId: TestStringField;
      };
      const catalogItem = { englishName: "Shielding", description: "Test" };

      for (const [key, field] of Object.entries(schema)) {
         expect(field.validate(catalogItem[key as keyof typeof catalogItem])).toBe(true);
         expect(field.validate("")).toBe(true);
      }
      expect(schema.technique.validate("shielding")).toBe(true);
      expect(schema.technique.validate("unknown")).toBe(false);
   });
});
