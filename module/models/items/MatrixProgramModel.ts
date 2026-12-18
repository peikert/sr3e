import CommodityModel from "./item-components/Commodity";
import PortabilityModel from "./item-components/Portability";
import ModifiableNumberModel from "./item-components/ModifiableNumber";
import { MATRIX_UTILITY_TYPES } from "../../services/matrix/deckOperations";

type MatrixProgramSchema = {
  tnModifier: EmbeddedDataField<typeof ModifiableNumberModel>;
  rating: NumberField;
  isSleaze: BooleanField;
  utilityType: StringField;
  size: NumberField;
  deckId: StringField;
  loaded: BooleanField;
  journalId: StringField;
  portability: EmbeddedDataField<typeof PortabilityModel>;
  commodity: EmbeddedDataField<typeof CommodityModel>;
};

export default class MatrixProgramModel extends foundry.abstract.TypeDataModel<
  MatrixProgramSchema,
  BaseItem
> {
  static defineSchema(): MatrixProgramSchema {
    return {
      tnModifier: new EmbeddedDataField(ModifiableNumberModel),
      rating: new NumberField({ required: true, integer: true, min: 0, initial: 0 }),
      isSleaze: new BooleanField({ required: true, initial: false }),
      utilityType: new StringField({ required: true, blank: true, initial: "", choices: ["", ...MATRIX_UTILITY_TYPES] }),
      size: new NumberField({ required: true, integer: true, min: 0, initial: 0 }),
      deckId: new StringField({ required: true, initial: "" }),
      loaded: new BooleanField({ required: true, initial: false }),
      journalId: new StringField({ required: true, initial: "" }),
      portability: new EmbeddedDataField(PortabilityModel),
      commodity: new EmbeddedDataField(CommodityModel),
    };
  }
}
