import { beforeEach, describe, expect, it, vi } from "vitest";
import { get, writable, type Writable } from "svelte/store";
import { languageReadWriteRating, prepareLanguageReadWrite } from "./languageReadWrite";
import { SkillSpendingService } from "../character-creation/SkillSpendingService";
import { KarmaSpendingService } from "../karma/KarmaSpendingService";

const stores = new WeakMap<object, Map<string, Writable<any>>>();

function store<T>(document: object, path: string, initial?: T): Writable<T> {
    let entries = stores.get(document);
    if (!entries) {
        entries = new Map();
        stores.set(document, entries);
    }
    if (!entries.has(path)) {
        const value = path.split(".").reduce<any>((current, key) => current?.[key], (document as { system: unknown }).system);
        entries.set(path, writable(value ?? initial));
    }
    return entries.get(path)!;
}

vi.mock("../../utilities/StoreManager.svelte", () => ({
    StoreManager: { Instance: {
        GetRWStore: store,
        GetShallowStore: store,
    } },
}));

let actor: Actor;
let skill: Item;

beforeEach(() => {
    actor = {
        system: { creation: { languagePoints: 10 }, karma: { goodKarma: 30 } },
        deleteEmbeddedDocuments: vi.fn().mockResolvedValue([]),
    } as unknown as Actor;
    skill = {
        id: "language",
        system: {
            skillType: "language",
            languageSkill: { value: 4, specializations: [], readwrite: { value: 2, purchasedValue: 0, creationPurchases: [] } },
        },
    } as unknown as Item;
});

describe("language read/write", () => {
    it("uses the higher of the rounded-down language half and the independently purchased rating", () => {
        expect(languageReadWriteRating(1, 0)).toBe(0);
        expect(languageReadWriteRating(5, 0)).toBe(2);
        expect(languageReadWriteRating(4, 3)).toBe(3);
        expect(languageReadWriteRating(6, 3)).toBe(3);
        expect(languageReadWriteRating(8, 3)).toBe(4);
    });

    it("prepares the public rating and preserves legacy read/write values", () => {
        const fresh = { value: 0, purchasedValue: null as number | null };
        prepareLanguageReadWrite(5, fresh);
        expect(fresh).toEqual({ value: 2, purchasedValue: 0 });
        const legacy = { value: 4, purchasedValue: null as number | null };
        prepareLanguageReadWrite(6, legacy);
        expect(legacy).toEqual({ value: 4, purchasedValue: 4 });
        prepareLanguageReadWrite(10, legacy);
        expect(legacy).toEqual({ value: 5, purchasedValue: 4 });
        prepareLanguageReadWrite(4, legacy);
        expect(legacy).toEqual({ value: 4, purchasedValue: 4 });
    });

    it("charges creation points, restores cancelled changes, and refunds purchases on deletion even when the language catches up", async () => {
        const service = SkillSpendingService.Instance();
        service.startSession(actor, skill, "language");
        service.increaseReadWrite(actor, skill, 4);
        expect(get(store<number>(skill, "languageSkill.readwrite.purchasedValue"))).toBe(3);
        expect(get(store<number>(actor, "creation.languagePoints"))).toBe(9);
        service.cancelSession(actor, skill, "language");
        expect(get(store<number>(skill, "languageSkill.readwrite.purchasedValue"))).toBe(0);
        expect(get(store<number>(actor, "creation.languagePoints"))).toBe(10);

        service.increaseReadWrite(actor, skill, 4);
        service.decreaseReadWrite(actor, skill);
        expect(get(store<number>(actor, "creation.languagePoints"))).toBe(10);
        expect(get(store<number>(skill, "languageSkill.readwrite.purchasedValue"))).toBe(0);
        service.increaseReadWrite(actor, skill, 4);
        store<number>(skill, "languageSkill.value").set(6);
        expect(service.canDecreaseReadWrite(skill)).toBe(false);
        await service.deleteWithRefund(actor, skill, "language", 4);
        expect(get(store<number>(actor, "creation.languagePoints"))).toBe(18);
        expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["language"]);
    });

    it("charges karma for the actual read/write rating, supports undo and restores cancelled sessions", () => {
        const service = KarmaSpendingService.Instance();
        service.startSkillSession(actor, skill);
        service.stageReadWriteIncrement(actor, skill, 4);
        expect(get(store<number>(skill, "languageSkill.readwrite.purchasedValue"))).toBe(3);
        service.stageSkillIncrement(actor, skill, 4, false);
        service.stageSkillIncrement(actor, skill, 4, false);
        expect(languageReadWriteRating(6, get(store<number>(skill, "languageSkill.readwrite.purchasedValue")))).toBe(3);
        expect(service.canStageReadWriteDecrement(actor, skill)).toBe(false);
        service.stageReadWriteIncrement(actor, skill, 4);
        expect(get(store<number>(skill, "languageSkill.readwrite.purchasedValue"))).toBe(4);
        service.stageReadWriteDecrement(actor, skill);
        expect(get(store<number>(skill, "languageSkill.readwrite.purchasedValue"))).toBe(3);
        service.cancelSkillSession(actor, skill);
        expect(get(store<number>(skill, "languageSkill.value"))).toBe(4);
        expect(get(store<number>(skill, "languageSkill.readwrite.purchasedValue"))).toBe(0);
        expect(get(store<number>(actor, "karma.goodKarma"))).toBe(30);
    });

    it("debits karma on commit and prevents purchases without sufficient karma", () => {
        const service = KarmaSpendingService.Instance();
        store<number>(actor, "karma.goodKarma").set(3);
        service.startSkillSession(actor, skill);
        expect(service.canStageReadWriteIncrement(actor, skill, 4)).toBe(true);
        service.stageReadWriteIncrement(actor, skill, 4);
        expect(service.canStageReadWriteIncrement(actor, skill, 4)).toBe(false);
        service.commitSkillSession(actor, skill.id!);
        expect(get(store<number>(actor, "karma.goodKarma"))).toBe(0);
        expect(get(store<number>(skill, "languageSkill.readwrite.purchasedValue"))).toBe(3);
    });
});
