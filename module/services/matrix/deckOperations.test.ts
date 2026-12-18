import { describe, expect, it } from "vitest";
import de from "../../../lang/de.json";
import en from "../../../lang/en.json";
import { MATRIX_OPERATIONS, MATRIX_OPERATION_TARGETS, matrixOperationsForTarget } from "./deckOperations";

describe("matrix operations", () => {
    it("provides unique, localized names for every operation and rule label", () => {
        expect(new Set(MATRIX_OPERATIONS.map((entry) => entry.id)).size).toBe(MATRIX_OPERATIONS.length);
        for (const language of [de, en]) {
            const labels = language.sr3e.deckConsole;
            for (const entry of MATRIX_OPERATIONS) {
                expect(labels.operations).toHaveProperty(entry.id);
                expect(labels.subsystems).toHaveProperty(entry.subsystem);
                expect(labels.utilities).toHaveProperty(entry.utility);
                expect(labels.actions).toHaveProperty(entry.action);
            }
            for (const target of MATRIX_OPERATION_TARGETS) expect(labels.targets).toHaveProperty(target);
        }
    });

    it("distinguishes no-test and special-test operations", () => {
        expect(MATRIX_OPERATIONS.find((entry) => entry.id === "swapMemory")).toMatchObject({
            subsystem: "none", utility: "none", action: "simple",
        });
        expect(MATRIX_OPERATIONS.find((entry) => entry.id === "tapCall")?.subsystem).toBe("special");
        expect(MATRIX_OPERATIONS.find((entry) => entry.id === "analyzeSubsystem")?.subsystem).toBe("special");
    });

    it("uses the Index subsystem to search for connected hosts and grids", () => {
        expect(MATRIX_OPERATIONS.find((entry) => entry.id === "locateHost")).toMatchObject({
            subsystem: "index", utility: "browse",
        });
        expect(MATRIX_OPERATIONS.find((entry) => entry.id === "locateGrid")).toMatchObject({
            subsystem: "index", utility: "browse",
        });
    });

    it("filters contextual actions by host, file, and device target", () => {
        expect(matrixOperationsForTarget("host").map(({ id }) => id)).toEqual([
            "logoff", "analyzeHost", "searchResource", "locateHost", "logonHost", "null", "analyzeSecurity",
        ]);
        expect(matrixOperationsForTarget("file").map(({ id }) => id)).toEqual([
            "editFile", "decryptFile", "locateFile", "download", "upload",
        ]);
        expect(matrixOperationsForTarget("device").map(({ id }) => id)).toEqual([
            "editPeripheral", "decryptPeripheral", "locatePeripheral", "controlPeripheral", "monitorPeripheral", "logonDevice",
        ]);
    });

    it("keeps the rule table's corresponding-subsystem target explicit", () => {
        expect(MATRIX_OPERATIONS.find((entry) => entry.id === "analyzeSubsystem")).toMatchObject({
            target: "subsystem", subsystem: "special", utility: "analysis", action: "simple",
        });
        expect(MATRIX_OPERATIONS.filter((entry) => entry.source === "navigation").map(({ id }) => id))
            .toEqual(["locateHost", "locateGrid"]);
    });
});
