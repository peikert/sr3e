export default class MetamagicModel extends foundry.abstract.TypeDataModel<MetamagicSchema, BaseItem> {
   static defineSchema(): MetamagicSchema {
      return {
         technique: new StringField({ required: true, blank: true, initial: "", choices: ["", "other", "shielding"] }),
         englishName: new StringField({ required: true, blank: true, initial: "" }),
         description: new StringField({ required: true, blank: true, initial: "" }),
         journalId: new StringField({ required: true, blank: true, initial: "" }),
      };
   }
}

type MetamagicSchema = {
   technique: StringField;
   englishName: StringField;
   description: StringField;
   journalId: StringField;
};
