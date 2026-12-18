import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllGlobals());

it("defines a category field that defaults to an empty string", async () => {
  class TestField {
    constructor(readonly options: unknown) {}
  }
  vi.stubGlobal("foundry", { abstract: { DataModel: class {}, TypeDataModel: class {} } });
  vi.stubGlobal("StringField", TestField);
  vi.stubGlobal("NumberField", TestField);
  vi.stubGlobal("EmbeddedDataField", TestField);

  const { default: GadgetModel } = await import("./GadgetModel");
  const schema = GadgetModel.defineSchema();
  expect(schema.category).toBeInstanceOf(TestField);
  expect(schema.category.options).toMatchObject({ required: true, initial: "" });
});
