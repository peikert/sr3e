type BioIndexStatSchema = {
  value: NumberField;
  mod: NumberField;
};

export default class BioIndexStat extends foundry.abstract.DataModel<BioIndexStatSchema> {
  static defineSchema(): BioIndexStatSchema {
    return {
      value: new NumberField({
        required: true,
        initial: 9,
        min: 0,
      }),
      mod: new NumberField({
        required: true,
        initial: 0,
      }),
    };
  }
}
