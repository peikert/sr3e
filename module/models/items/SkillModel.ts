import SkillSpecializationModel from "./item-components/SkillSpecialization";
import { prepareLanguageReadWrite } from "../../services/skills/languageReadWrite";

export default class SkillModel extends foundry.abstract.TypeDataModel<SkillSchema, BaseItem> {
  prepareDerivedData(this: foundry.abstract.TypeDataModel.PrepareDerivedDataThis<SkillModel>): void {
    super.prepareDerivedData();
    if (this.skillType === "language") {
      prepareLanguageReadWrite(this.languageSkill.value, this.languageSkill.readwrite);
    }
  }

  static defineSchema(): SkillSchema {
    const specializations = () =>
      new ArrayField(new EmbeddedDataField(SkillSpecializationModel), {
        initial: [],
      });

    return {
      skillType: new StringField({
        required: true,
        initial: "active",
      }),
      description: new StringField({
        required: true,
        initial: "",
      }),
      specializationOptions: new ArrayField(new StringField(), {
        initial: [],
      }),
      activeSkill: new SchemaField({
        value: new NumberField({
          required: true,
          initial: 0,
          integer: true,
        }),
        linkedAttribute: new StringField({
          required: true,
          initial: "",
        }),
        associatedDicePool: new StringField({
          required: true,
          initial: "",
        }),
        skillGroup: new StringField({
          required: true,
          initial: "",
        }),
        specializations: specializations(),
      }),
      knowledgeSkill: new SchemaField({
        value: new NumberField({
          required: true,
          initial: 0,
          integer: true,
        }),
        linkedAttribute: new StringField({
          required: true,
          initial: "intelligence",
        }),
        specializations: specializations(),
      }),
      languageSkill: new SchemaField({
        value: new NumberField({
          required: true,
          initial: 0,
          integer: true,
        }),
        linkedAttribute: new StringField({
          required: true,
          initial: "intelligence",
        }),
        specializations: specializations(),
        readwrite: new SchemaField({
          value: new NumberField({
            required: true,
            initial: 0,
            integer: true,
          }),
          purchasedValue: new NumberField({
            required: true,
            nullable: true,
            initial: null,
            integer: true,
            min: 0,
          }),
          creationPurchases: new ArrayField(new SchemaField({
            previous: new NumberField({ required: true, initial: 0, integer: true, min: 0 }),
            rating: new NumberField({ required: true, initial: 0, integer: true, min: 0 }),
            cost: new NumberField({ required: true, initial: 0, integer: true, min: 0 }),
          }), { initial: [] }),
        }),
        journalId: new StringField({
          required: true,
          initial: "",
        }),
      }),
    };
  }
}

type SkillSpecializationsField = ArrayField<EmbeddedDataField<typeof SkillSpecializationModel>>;

type ActiveSkillSchema = {
  value: NumberField;
  linkedAttribute: StringField;
  associatedDicePool: StringField;
  skillGroup: StringField;
  specializations: SkillSpecializationsField;
};

type KnowledgeSkillSchema = {
  value: NumberField;
  linkedAttribute: StringField;
  specializations: SkillSpecializationsField;
};

type LanguageSkillSchema = {
  value: NumberField;
  linkedAttribute: StringField;
  specializations: SkillSpecializationsField;
  readwrite: SchemaField<{
    value: NumberField;
    purchasedValue: NumberField;
    creationPurchases: ArrayField<SchemaField<{ previous: NumberField; rating: NumberField; cost: NumberField }>>;
  }>;
  journalId: StringField;
};

type SkillSchema = {
  skillType: StringField;
  description: StringField;
  specializationOptions: ArrayField<StringField>;
  activeSkill: SchemaField<ActiveSkillSchema>;
  knowledgeSkill: SchemaField<KnowledgeSkillSchema>;
  languageSkill: SchemaField<LanguageSkillSchema>;
};
