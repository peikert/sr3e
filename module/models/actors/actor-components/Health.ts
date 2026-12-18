import SimpleStat from "./SimpleStat";

type HealthSchema = {
  stun: EmbeddedDataField<typeof SimpleStat>;
  physical: EmbeddedDataField<typeof SimpleStat>;
  overflow: EmbeddedDataField<typeof SimpleStat>;
  penalty: EmbeddedDataField<typeof SimpleStat>;
  isAlive: BooleanField;
};

export default class HealthModel extends foundry.abstract.DataModel<
  HealthSchema
> {
  get stunBar(): { value: number; max: number } {
    const { stun } = this.toObject();
    return { value: Math.max(0, 10 - stun.value), max: 10 };
  }

  get physicalBar(): { value: number; max: number } {
    const { physical } = this.toObject();
    return { value: Math.max(0, 10 - physical.value), max: 10 };
  }

  static defineSchema(): HealthSchema {
    return {
      stun: new EmbeddedDataField(SimpleStat),
      physical: new EmbeddedDataField(SimpleStat),
      overflow: new EmbeddedDataField(SimpleStat),
      penalty: new EmbeddedDataField(SimpleStat),
      isAlive: new BooleanField({
        required: true,
        initial: true,
      }),
    };
  }
}
