type ProfileSchema = {
  names: ArrayField<SchemaField<{ alias: StringField }>>;
  metaType: StringField;
  realName: StringField;
  age: NumberField;
  weight: NumberField;
  height: NumberField;
  eyeColor: StringField;
  hairColor: StringField;
  streetReputation: NumberField;
  publicReputation: NumberField;
  strengthsWeaknesses: StringField;
  notes: StringField;
  connections: ArrayField<SchemaField<{
    name: StringField;
    category: StringField;
    connection: NumberField;
    loyalty: NumberField;
    notes: StringField;
    journalUuid: StringField;
  }>>;
};

export default class ProfileModel extends foundry.abstract.DataModel<
  ProfileSchema
> {
  static defineSchema(): ProfileSchema {
    return {
      names: new ArrayField(
        new SchemaField({
          alias: new StringField({
            required: false,
            initial: "",
          }),
        }),
        {
          required: true,
          initial: [],
        }
      ),
      metaType: new StringField({
        required: false,
        initial: "Human",
      }),
      realName: new StringField({
        required: false,
        initial: "",
      }),

      age: new NumberField({
        required: false,
        initial: 0,
        integer: true,
      }),
      weight: new NumberField({
        required: false,
        initial: 0,
        integer: true,
      }),

      height: new NumberField({
        required: false,
        initial: 0,
        integer: true,
      }),
      eyeColor: new StringField({ required: false, initial: "" }),
      hairColor: new StringField({ required: false, initial: "" }),
      streetReputation: new NumberField({
        required: false,
        initial: 0,
        integer: true,
      }),
      publicReputation: new NumberField({
        required: false,
        initial: 0,
        integer: true,
      }),
      strengthsWeaknesses: new StringField({
        required: false,
        initial: "",
      }),
      notes: new StringField({
        required: false,
        initial: "",
      }),
      connections: new ArrayField(new SchemaField({
        name: new StringField({ required: false, initial: "" }),
        category: new StringField({ required: false, initial: "" }),
        connection: new NumberField({ required: false, integer: true, min: 0, initial: 1 }),
        loyalty: new NumberField({ required: false, integer: true, min: 0, initial: 1 }),
        notes: new StringField({ required: false, initial: "" }),
        journalUuid: new StringField({ required: false, initial: "" }),
      }), {
        required: true,
        initial: [],
      }),

    };
  }
}
