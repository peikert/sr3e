import BioIndexStat from "./BioIndexStat";

export default class EssenceStat extends foundry.abstract.DataModel<
  EssenceStatSchema
> {
  static override migrateData(source: Record<string, unknown>): Record<string, unknown> {
    if (typeof source.bioIndex === "number") {
      source.bioIndex = { value: source.bioIndex, mod: 0 };
    }
    return super.migrateData(source);
  }

  static defineSchema(): EssenceStatSchema {
    return {
      // Essence is expressed to one decimal place per the book (e.g. 5.9,
      // 4.5) — unlike every other SimpleStat-backed attribute, it must not
      // be coerced to an integer.
      value: new NumberField({
        required: true,
        initial: 6,
        min: 0,
      }),
      mod: new NumberField({
        required: true,
        initial: 0,
      }),
      bioIndex: new EmbeddedDataField(BioIndexStat),
    };
  }
}

type EssenceStatSchema = {
  value: NumberField;
  mod: NumberField;
  bioIndex: EmbeddedDataField<typeof BioIndexStat>;
};
