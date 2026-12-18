import { afterEach, describe, expect, it, vi } from "vitest";
import type { MagicDefenseState } from "./magicDefense";
import {
    registerMagicDefenseStatusEffects,
    sceneDefenseTokens,
    selectableDefenseTokens,
    hasShieldingMetamagic,
    magicDefenseResources,
    saveMagicDefense,
    deactivateMagicDefense,
    removeDefenseForDeletedToken,
    registerMagicDefenseHooks,
    SPELL_DEFENSE_STATUS,
    SHIELDING_STATUS,
} from "./magicDefenseManager";

afterEach(() => vi.unstubAllGlobals());

const actor = (overrides: Record<string, unknown> = {}) => ({
    id: "mage",
    name: "Mage",
    system: {
        attributes: {
            initiationGrade: { value: 2, total: 2 },
        },
        dicePools: {
            spell: { value: 6, mod: 0, total: 6, spent: 1 },
        },
    },
    items: [{
        type: "skill",
        name: "Hexerei",
        system: { skillType: "active", activeSkill: { value: 6, specializations: [{ name: "Spruchzauberei", value: 8 }] } },
    }],
    getFlag: () => undefined,
    ...overrides,
});

describe("magic defense manager", () => {
    it("registers two distinct status effects", () => {
        vi.stubGlobal("CONFIG", { statusEffects: [] });
        registerMagicDefenseStatusEffects();
        expect(CONFIG.statusEffects.map((status: { id: string }) => status.id))
            .toEqual([SPELL_DEFENSE_STATUS, SHIELDING_STATUS]);
    });

    it("reports sorcery, spell pool, initiation grade, and shielding ownership", () => {
        const mage = actor({
            system: {
                attributes: { initiationGrade: { value: 2, total: 2 } },
                dicePools: { spell: { value: 6, mod: 1, total: 7, spent: 1 } },
            },
            items: [
                {
                    type: "skill",
                    name: "Hexerei",
                    system: { skillType: "active", activeSkill: { value: 6, specializations: [{ name: "Spruchzauberei", value: 8 }] } },
                },
                { type: "magic", name: "Abschirmung", system: { metamagics: ["shielding"] } },
            ],
        });
        vi.stubGlobal("game", { combat: { started: true } });
        expect(magicDefenseResources(mage)).toEqual({
            sorcery: 6,
            spellPoolAvailable: 6,
            initiationGrade: 2,
            hasShielding: true,
            sorceryRating: 6,
        });
        expect(hasShieldingMetamagic(mage)).toBe(true);
    });

    it("filters scene tokens without actors", () => {
        expect(sceneDefenseTokens({
            tokens: { contents: [{ uuid: "one", actor: actor() }, { uuid: "two", actor: null }] },
        })).toHaveLength(1);
    });

    it("lists visible non-hostile characters and always permits the magician's own token", () => {
        const character = actor({ id: "other", type: "character" });
        const screen = actor({ id: "screen", type: "gamemasterscreen" });
        const targets = selectableDefenseTokens({ tokens: { contents: [
            { uuid: "friendly", actor: character, disposition: 1, object: { isVisible: true } },
            { uuid: "neutral", actor: character, disposition: 0, object: { isVisible: true } },
            { uuid: "out-of-sight", actor: character, disposition: 1, object: { isVisible: false } },
            { uuid: "not-rendered", actor: character, disposition: 1, object: null },
            { uuid: "hostile", actor: character, disposition: -1, object: { isVisible: true } },
            { uuid: "self", actor: actor({ type: "character" }), disposition: -1, object: { isVisible: false } },
            { uuid: "screen", actor: screen, disposition: 1, object: { isVisible: true } },
            { uuid: "empty", actor: null, disposition: 1, object: { isVisible: true } },
        ] } }, "mage");
        expect(targets.map(token => token.uuid)).toEqual(["friendly", "neutral", "self"]);
    });

    it("uses only the spell defense specialization for defense reservations", () => {
        const mage = actor({ items: [{
            type: "skill", name: "Hexerei",
            system: { activeSkill: { value: 6, specializations: [
                { name: "Spruchzauberei", value: 9 },
                { name: "Spruchabwehr", value: 8 },
            ] } },
        }] });
        vi.stubGlobal("game", { combat: { started: true } });
        expect(magicDefenseResources(mage).sorcery).toBe(8);
    });

    it("saves through the actor's own permissions and propagates write failures", async () => {
        vi.stubGlobal("game", { user: { isGM: false }, users: { activeGM: { id: "gm" } }, combat: { started: true } });
        const setFlag = vi.fn().mockResolvedValue(undefined);
        const mage = actor({ setFlag });
        const state = { spellDefense: { tokenUuids: ["one"], sorcery: 1, spellPool: 1 }, shielding: null, sorcerySpent: 0 };
        await saveMagicDefense(mage, state);
        expect(setFlag).toHaveBeenCalledWith("sr3e", "magicDefense", state);
        setFlag.mockRejectedValueOnce(new Error("permission denied"));
        await expect(saveMagicDefense(mage, state)).rejects.toThrow("permission denied");
    });

    it("releases one defense reservation without clearing the other or spent sorcery", async () => {
        vi.stubGlobal("game", { user: { isGM: false }, users: { activeGM: { id: "gm" } } });
        let state: MagicDefenseState = {
            spellDefense: { tokenUuids: ["one"], sorcery: 2, spellPool: 1 },
            shielding: { tokenUuids: ["two"], sorcery: 1, spellPool: 1 },
            sorcerySpent: 1,
        };
        const mage = actor({
            getFlag: () => state,
            setFlag: vi.fn(async (_scope: string, _key: string, value: MagicDefenseState) => { state = value; }),
        });
        await deactivateMagicDefense(mage, "spellDefense");
        expect(state).toEqual({
            spellDefense: null,
            shielding: { tokenUuids: ["two"], sorcery: 1, spellPool: 1 },
            sorcerySpent: 1,
        });
    });

    it("serializes status synchronization and removes duplicate effects", async () => {
        const effects: Array<{ id: string; statuses: Set<string> }> = [];
        let flag: unknown;
        let updateActorHook: ((actor: unknown, changes: Record<string, unknown>) => void) | undefined;
        let mage: ReturnType<typeof actor>;
        mage = actor({
            effects,
            getFlag: () => flag,
            setFlag: async (_scope: string, _key: string, value: unknown) => {
                flag = value;
                updateActorHook?.(mage, { flags: { sr3e: { magicDefense: value } } });
            },
            toggleStatusEffect: async (statusId: string, { active }: { active: boolean }) => {
                if (!active) {
                    for (let index = effects.length - 1; index >= 0; index--) {
                        if (effects[index]?.statuses.has(statusId)) effects.splice(index, 1);
                    }
                    return false;
                }
                if (effects.some(effect => effect.statuses.has(statusId))) return true;
                await new Promise(resolve => setTimeout(resolve, 0));
                effects.push({ id: `effect-${effects.length}`, statuses: new Set([statusId]) });
                return true;
            },
            deleteEmbeddedDocuments: async (_type: string, ids: string[]) => {
                for (let index = effects.length - 1; index >= 0; index--) {
                    if (ids.includes(effects[index]!.id)) effects.splice(index, 1);
                }
                return [];
            },
        });
        vi.stubGlobal("Hooks", { on: (event: string, callback: (actor: unknown, changes: Record<string, unknown>) => void) => {
            if (event === "updateActor") updateActorHook = callback;
            return event;
        } });
        vi.stubGlobal("game", { user: { id: "gm", isGM: true }, users: { activeGM: { id: "gm" } }, actors: [mage] });
        vi.stubGlobal("canvas", { scene: { tokens: { contents: [{ uuid: "Scene.s.Token.t", actor: mage }] } } });
        registerMagicDefenseHooks();
        const state = { spellDefense: { tokenUuids: ["Scene.s.Token.t"], sorcery: 1, spellPool: 0 }, shielding: null, sorcerySpent: 0 };

        await saveMagicDefense(mage, state);
        expect(effects.filter(effect => effect.statuses.has(SPELL_DEFENSE_STATUS))).toHaveLength(1);

        effects.push({ id: "duplicate", statuses: new Set([SPELL_DEFENSE_STATUS]) });
        await saveMagicDefense(mage, state);
        expect(effects.filter(effect => effect.statuses.has(SPELL_DEFENSE_STATUS))).toHaveLength(1);
    });

    it("removes a deleted target from legacy reservations without requiring new confirmations", async () => {
        const legacy = { spellDefense: { tokenUuids: ["one", "two"], sorcery: 1, spellPool: 1 }, shielding: null, sorcerySpent: 0 };
        const setFlag = vi.fn().mockResolvedValue(undefined);
        const mage = actor({ setFlag, getFlag: () => legacy });
        vi.stubGlobal("game", { user: { isGM: false }, actors: [mage], combat: { started: true } });
        await removeDefenseForDeletedToken("one");
        expect(setFlag).toHaveBeenCalledWith("sr3e", "magicDefense", {
            ...legacy, spellDefense: { ...legacy.spellDefense, tokenUuids: ["two"] },
        });
    });

    it("recognizes shielding by metamagic type, not by its display name", () => {
        expect(hasShieldingMetamagic(actor({ items: [{ type: "metamagic", name: "Custom name", system: { technique: "shielding" } }] }))).toBe(true);
        expect(hasShieldingMetamagic(actor({ items: [{ type: "metamagic", name: "Abschirmung", system: { technique: "other" } }] }))).toBe(false);
        expect(hasShieldingMetamagic(actor({ items: [] }))).toBe(false);
    });

    it("recognizes legacy catalog shielding while respecting an explicit technique selection", () => {
        expect(hasShieldingMetamagic(actor({ items: [{ type: "metamagical_technique", name: "Abschirmung", system: { englishName: "Shielding", technique: "" } }] }))).toBe(true);
        expect(hasShieldingMetamagic(actor({ items: [{ type: "metamagical_technique", name: "Custom", system: { englishName: "Shielding" } }] }))).toBe(true);
        expect(hasShieldingMetamagic(actor({ items: [{ type: "metamagical_technique", name: "Abschirmung", system: { englishName: "Shielding", technique: "other" } }] }))).toBe(false);
    });
});
