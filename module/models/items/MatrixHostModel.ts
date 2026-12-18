// The complete host definition (ratings, IC, triggers, network) lives in `host`
// and is validated by the Matrix services (see matrixStorage.isMatrixHostData).
type MatrixHostSchema = {
  host: any;
};

export default class MatrixHostModel extends foundry.abstract.TypeDataModel<
  MatrixHostSchema,
  BaseItem
> {
  static defineSchema(): MatrixHostSchema {
    return {
      host: new (foundry.data.fields as any).ObjectField({ required: true, initial: {} }),
    };
  }
}
