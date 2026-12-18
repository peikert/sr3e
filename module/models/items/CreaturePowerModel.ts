type CreaturePowerSchema = {
   description: StringField;
};

export default class CreaturePowerModel extends foundry.abstract.TypeDataModel<CreaturePowerSchema, BaseItem> {
   static defineSchema(): CreaturePowerSchema {
      return {
         description: new StringField({ required: true, blank: true, initial: "" }),
      };
   }
}
