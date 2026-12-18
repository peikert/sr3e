import { describe, expect, it } from "vitest";
import {
    DEFAULT_TOKEN_NAME_SIZE,
    MAX_TOKEN_NAME_SIZE,
    MIN_TOKEN_NAME_SIZE,
    applyTokenNameSizeToToken,
    normalizeTokenNameSize,
} from "./tokenNameSizeRuntime";

describe("tokenNameSizeRuntime", () => {
    it("defaults invalid values to the standard token name size", () => {
        expect(normalizeTokenNameSize(undefined)).toBe(DEFAULT_TOKEN_NAME_SIZE);
        expect(normalizeTokenNameSize(null)).toBe(DEFAULT_TOKEN_NAME_SIZE);
        expect(normalizeTokenNameSize("")).toBe(DEFAULT_TOKEN_NAME_SIZE);
        expect(normalizeTokenNameSize("bad")).toBe(DEFAULT_TOKEN_NAME_SIZE);
    });

    it("rounds and clamps values to the configured range", () => {
        expect(normalizeTokenNameSize(7)).toBe(MIN_TOKEN_NAME_SIZE);
        expect(normalizeTokenNameSize(20.6)).toBe(21);
        expect(normalizeTokenNameSize(50)).toBe(MAX_TOKEN_NAME_SIZE);
    });

    it("updates the nameplate font size for a token", () => {
        const token = { nameplate: { style: { fontSize: DEFAULT_TOKEN_NAME_SIZE } } };
        applyTokenNameSizeToToken(token, 30);
        expect(token.nameplate.style.fontSize).toBe(30);
    });
});
