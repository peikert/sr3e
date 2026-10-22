import { describe, expect, it } from "vitest";
import { getDisabledDicePools, isDicePoolAllowed, isDicePoolKey } from "./dicePoolPermissions";

describe("dice pool permissions", () => {
    it("allows every pool when no restrictions have been saved", () => {
        expect(isDicePoolAllowed(undefined, "combat")).toBe(true);
        expect(isDicePoolAllowed([], "task")).toBe(true);
    });

    it("rejects only pools explicitly listed as disabled", () => {
        expect(isDicePoolAllowed(["combat", "unknown"], "combat")).toBe(false);
        expect(isDicePoolAllowed(["combat"], "task")).toBe(true);
        expect(getDisabledDicePools(["combat", "unknown", "combat"])).toEqual(["combat"]);
    });

    it("treats malformed permission data as unrestricted", () => {
        expect(getDisabledDicePools("combat")).toEqual([]);
        expect(isDicePoolAllowed({ combat: false }, "combat")).toBe(true);
    });

    it("recognizes supported actor dice pool keys", () => {
        expect(isDicePoolKey("combat")).toBe(true);
        expect(isDicePoolKey("focus")).toBe(false);
    });
});
