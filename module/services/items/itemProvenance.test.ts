import { describe, expect, it } from "vitest";
import { findActorItemDuplicate, itemLibraryFolderName, itemProvenance, normalizedItemName } from "./itemProvenance";

describe("itemProvenance", () => {
    it("keeps free entries distinct from validated entries", () => {
        expect(itemProvenance({
            flags: { sr3e: { provenance: { kind: "free", validation: "unverified" } } },
        })).toEqual({ kind: "free", validation: "unverified" });
    });

    it("recognizes compendium-origin items by their stable source UUID", () => {
        expect(itemProvenance({
            flags: { core: { sourceId: "Compendium.sr3e.items.ABC123" } },
        })).toEqual({
            kind: "compendium",
            validation: "unverified",
            sourceUuid: "Compendium.sr3e.items.ABC123",
        });
    });

    it("recognizes explicitly validated compendium-origin items", () => {
        expect(itemProvenance({
            flags: {
                core: { sourceId: "Compendium.sr3e.items.ABC123" },
                sr3e: { provenance: { validation: "validated" } },
            },
        })).toEqual({
            kind: "compendium",
            validation: "validated",
            sourceUuid: "Compendium.sr3e.items.ABC123",
        });
    });

    it("does not infer validation for existing items without provenance", () => {
        expect(itemProvenance({})).toEqual({ kind: "existing", validation: "unknown" });
    });
});

describe("normalizedItemName", () => {
    it("normalizes case, compatibility characters, spaces, and punctuation for duplicate warnings", () => {
        expect(normalizedItemName("  Ares Predator-II ")).toBe(
            normalizedItemName("ares predator ii"),
        );
    });

    describe("itemLibraryFolderName", () => {
        it("stores skill categories in their own folders", () => {
            expect(itemLibraryFolderName({ type: "skill", system: { skillType: "active" } })).toBe("skill");
            expect(itemLibraryFolderName({ type: "skill", system: { skillType: "knowledge" } })).toBe("knowledge");
            expect(itemLibraryFolderName({ type: "skill", system: { skillType: "language" } })).toBe("language");
        });

        it("uses the item type for non-skill folders", () => {
            expect(itemLibraryFolderName({ type: "spell" })).toBe("spell");
        });
    });

    describe("findActorItemDuplicate", () => {
        const items = [
            { id: "skill-one", type: "skill", name: "Pistolen" },
            { id: "weapon-one", type: "weapon", name: "Ares Predator-II" },
        ];

        it("finds same-type actor items despite differences in case and punctuation", () => {
            expect(findActorItemDuplicate(items, "weapon", "ares predator ii")?.id).toBe("weapon-one");
        });

        it("does not match an item of a different type", () => {
            expect(findActorItemDuplicate(items, "gadget", "Pistolen")).toBeUndefined();
        });

        it("does not match blank names", () => {
            expect(findActorItemDuplicate(items, "skill", " -- ")).toBeUndefined();
        });
    });
});
