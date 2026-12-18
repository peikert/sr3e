type CreatureSchema = {
  category: StringField;
  kind: StringField;
  variant: StringField;
  awakening: StringField;
  nature: StringField;
  state: StringField;
  force: NumberField;
};

export default class CreatureModel extends foundry.abstract.DataModel<CreatureSchema> {
  static defineSchema(): CreatureSchema {
    return {
      category: new StringField({ required: true, initial: "metahuman", choices: ["metahuman", "critter", "spirit"] }),
      kind: new StringField({ required: true, blank: true, initial: "" }),
      variant: new StringField({ required: true, blank: true, initial: "" }),
      awakening: new StringField({ required: true, initial: "auto", choices: ["auto", "awakened", "mundane"] }),
      nature: new StringField({ required: true, initial: "unspecified", choices: ["unspecified", "physical", "dual", "astral"] }),
      state: new StringField({ required: true, initial: "unspecified", choices: ["unspecified", "physical", "perceiving", "projecting", "astral", "materialized"] }),
      force: new NumberField({ required: true, initial: 0, integer: true, min: 0 }),
    };
  }
}
