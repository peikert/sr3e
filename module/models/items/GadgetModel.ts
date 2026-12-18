import CommodityModel from "./item-components/Commodity";
import PortabilityModel from "./item-components/Portability";

export default class GadgetModel extends foundry.abstract.TypeDataModel<GadgetSchema, BaseItem> {
  static defineSchema(): GadgetSchema {
    return {
      type: new StringField({
        required: true,
        initial: "",
      }),
      category: new StringField({
        required: true,
        initial: "",
      }),
      quantity: new NumberField({ required: true, initial: 1, integer: true, min: 1 }),
      portability: new EmbeddedDataField(PortabilityModel),
      commodity: new EmbeddedDataField(CommodityModel),
    };
  }
}

type GadgetSchema = {
  type: StringField;
  category: StringField;
  quantity: NumberField;
  portability: EmbeddedDataField<typeof PortabilityModel>;
  commodity: EmbeddedDataField<typeof CommodityModel>;
};
