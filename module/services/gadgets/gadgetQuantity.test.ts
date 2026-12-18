import { describe, expect, it } from "vitest";
import { gadgetQuantity, inventoryItemWeight } from "./gadgetQuantity";

describe("gadget quantities", () => {
    it("uses one for existing gadgets without a quantity", () => {
        const item = { type: "gadget", system: { portability: { weight: 2 } } };
        expect(gadgetQuantity(item)).toBe(1);
        expect(inventoryItemWeight(item)).toBe(2);
    });

    it("weighs a gadget stack but leaves other item types unchanged", () => {
        const system = { quantity: 3, portability: { weight: 2.5 } };
        expect(inventoryItemWeight({ type: "gadget", system })).toBe(7.5);
        expect(inventoryItemWeight({ type: "medical", system })).toBe(2.5);
    });
});
