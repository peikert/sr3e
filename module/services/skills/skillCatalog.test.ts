import { afterEach, describe, expect, it, vi } from "vitest";
import {
    buildSkillCatalogSource,
    deleteSkillCatalogEntry,
    findMatchingCatalogSkill,
    hasSkillCatalogNameConflict,
    isSkillCatalogEntry,
    skillCatalogUuid,
    synchronizeCatalogSkill,
} from "./skillCatalog";

afterEach(() => vi.unstubAllGlobals());

function definition(overrides: Record<string, unknown> = {}) {
    return {
        type: "skill",
        name: "Etiquette",
        uuid: "Item.catalog",
        system: {
            skillType: "active",
            description: "Social protocol",
            specializationOptions: ["Corporate", "Street"],
            activeSkill: {
                value: 0,
                linkedAttribute: "charisma",
                associatedDicePool: "social",
                specializations: [],
            },
            ...overrides,
        },
        flags: { sr3e: { skillCatalog: { definition: true } } },
    };
}

describe("skill catalog matching", () => {
    it("reuses matching global definitions despite character-specific ratings", () => {
        const catalogEntry = definition();
        const actorSkill = definition({
            activeSkill: {
                value: 5,
                linkedAttribute: "charisma",
                associatedDicePool: "social",
                specializations: [{ name: "Corporate", value: 7 }],
            },
        });

        expect(findMatchingCatalogSkill([catalogEntry], actorSkill)).toBe(catalogEntry);
    });

    it("does not merge definitions with conflicting attributes", () => {
        const catalogEntry = definition();
        const actorSkill = definition({
            activeSkill: {
                value: 2,
                linkedAttribute: "intelligence",
                associatedDicePool: "social",
                specializations: [],
            },
        });

        expect(findMatchingCatalogSkill([catalogEntry], actorSkill)).toBeUndefined();
    });

    it("blocks duplicate names within a skill type, ignoring case and punctuation", () => {
        const entries = [definition()];

        expect(hasSkillCatalogNameConflict(entries, "ETIQUETTE", "active")).toBe(true);
        expect(hasSkillCatalogNameConflict(entries, "Etiquette!", "active")).toBe(true);
        expect(hasSkillCatalogNameConflict(entries, "Etiquette", "knowledge")).toBe(false);
        expect(hasSkillCatalogNameConflict(entries, "Etiquette", "active", "Item.catalog")).toBe(false);
        expect(hasSkillCatalogNameConflict(entries, "Etiquette", "active", undefined)).toBe(true);
    });

    it("recognizes catalog definitions but not actor-owned copies", () => {
        const catalogEntry = definition();
        const actorCopy = { ...catalogEntry, parent: { id: "actor" } };

        expect(isSkillCatalogEntry(catalogEntry)).toBe(true);
        expect(isSkillCatalogEntry(actorCopy)).toBe(false);
    });

    it("reads catalog links from actor item flags", () => {
        expect(skillCatalogUuid({
            flags: { sr3e: { skillCatalog: { uuid: "Item.catalog-id" } } },
        })).toBe("Item.catalog-id");
        expect(skillCatalogUuid({ flags: {} })).toBeNull();
    });

    it("synchronizes the group to linked actor skills without changing their ratings", async () => {
        const catalog = definition({
            activeSkill: { linkedAttribute: "charisma", associatedDicePool: "social", skillGroup: "group020" },
        });
        const update = vi.fn(async (_changes: Record<string, unknown>) => {});
        const actorSkill = {
            ...definition(),
            parent: { id: "actor" },
            flags: { sr3e: { skillCatalog: { uuid: "Item.catalog" } } },
            update,
        };
        vi.stubGlobal("game", { actors: { contents: [{ items: { contents: [actorSkill] } }] } });

        await synchronizeCatalogSkill(catalog as never);

        expect(update).toHaveBeenCalledWith(expect.objectContaining({ "system.activeSkill.skillGroup": "group020" }));
        expect(update.mock.calls[0]?.[0]).not.toHaveProperty("system.activeSkill.value");
    });

    it("deletes linked skills from every actor before deleting the catalog entry", async () => {
        const events: string[] = [];
        const firstSkill = {
            id: "skill-one",
            type: "skill",
            flags: { sr3e: { skillCatalog: { uuid: "Item.catalog" } } },
        };
        const secondSkill = {
            id: "skill-two",
            type: "skill",
            flags: { sr3e: { skillCatalog: { uuid: "Item.catalog" } } },
        };
        const unrelatedSkill = {
            id: "skill-other",
            type: "skill",
            flags: { sr3e: { skillCatalog: { uuid: "Item.other" } } },
        };
        const firstActor = {
            items: { contents: [firstSkill] },
            deleteEmbeddedDocuments: vi.fn(async () => { events.push("first actor"); }),
        };
        const secondActor = {
            items: { contents: [secondSkill, unrelatedSkill] },
            deleteEmbeddedDocuments: vi.fn(async () => { events.push("second actor"); }),
        };
        const catalog = {
            uuid: "Item.catalog",
            delete: vi.fn(async () => { events.push("catalog"); }),
        };
        vi.stubGlobal("game", {
            user: { isGM: true },
            actors: { contents: [firstActor, secondActor] },
        });

        await deleteSkillCatalogEntry(catalog as unknown as Item);

        expect(firstActor.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["skill-one"]);
        expect(secondActor.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["skill-two"]);
        expect(catalog.delete).toHaveBeenCalledOnce();
        expect(events).toEqual(["first actor", "second actor", "catalog"]);
    });

    it("resets personal ratings on the catalog copy without mutating the actor skill", () => {
        const source = {
            _id: "actor-item",
            folder: "actor-folder",
            system: {
                skillType: "language",
                languageSkill: {
                    value: 4,
                    specializations: [{ name: "Business", value: 5 }],
                    readwrite: { value: 3 },
                },
            },
            flags: { core: { sourceId: "source" } },
        };
        const catalogCopy = buildSkillCatalogSource({
            toObject: () => structuredClone(source),
        });

        expect(catalogCopy.system.languageSkill).toEqual({
            value: 0,
            specializations: [],
            readwrite: { value: 0, purchasedValue: null, creationPurchases: [] },
        });
        expect(catalogCopy.flags).toEqual({
            sr3e: { skillCatalog: { definition: true } },
        });
        expect(source.system.languageSkill.value).toBe(4);
        expect(source.system.languageSkill.readwrite.value).toBe(3);
    });
});
