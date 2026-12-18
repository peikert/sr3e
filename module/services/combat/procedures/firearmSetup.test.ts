import { afterEach, describe, it, expect, vi, beforeEach } from "vitest";
import { buildFirearmSetup } from "./firearmSetup";
import { resetRecoil, bumpOOCShots, bumpPhaseShots } from "../recoilTracker";
import { ITEM_SPECIAL_EFFECTS } from "../itemSpecialEffects";

beforeEach(() => resetRecoil("a1"));
afterEach(() => vi.unstubAllGlobals());

const skill = (id: string, value: number) => ({
    id, type: "skill", system: { skillType: "active", activeSkill: { value, linkedAttribute: "agility", specializations: [] } },
});

const actor = (str = 4) => ({
    id: "a1",
    system: { attributes: { agility: { value: str, total: str } } },
    items: { get: (id: string) => id === "s1" ? skill("s1", 5) : undefined, contents: [skill("s1", 5)] },
    update: vi.fn(),
});

const weapon = (linkedSkillId = "s1", isDefaulting = false) => ({
    system: { linkedSkillId, isDefaulting, mode: "semiauto", power: 9, damageType: "m", ammoId: "am1", ranges: {} },
    update: vi.fn(),
});

describe("buildFirearmSetup", () => {
    it("dice from linked skill", () => {
        const s = buildFirearmSetup(actor() as never, weapon());
        expect(s.rollState.dice).toBe(5);
    });
    it("lockPriority advanced", () => {
        expect(buildFirearmSetup(actor() as never, weapon()).lockPriority).toBe("advanced");
    });
    it("selfPublish true", () => {
        expect(buildFirearmSetup(actor() as never, weapon()).selfPublish).toBe(true);
    });
    it("defenseHint reaction", () => {
        expect(buildFirearmSetup(actor() as never, weapon()).defenseHint?.key).toBe("reaction");
    });
    it("recoil mod included after prior shots", () => {
        bumpOOCShots("a1", 1);
        const s = buildFirearmSetup(actor() as never, weapon());
        expect(s.rollState.modifiers.some(m => m.name === "recoil")).toBe(true);
    });
    it("no recoil on first shot", () => {
        const s = buildFirearmSetup(actor() as never, weapon());
        expect(s.rollState.modifiers.some(m => m.name === "recoil")).toBe(false);
    });
    it("does not enforce the per-phase shot limit outside combat", () => {
        bumpOOCShots("a1", 2);
        const s = buildFirearmSetup(actor() as never, weapon(), { ammoAvailable: 5 });
        expect(s.blockReason).toBeUndefined();
    });
    it("enforces the per-phase shot limit during combat", () => {
        vi.stubGlobal("game", { combat: { started: true, round: 1, pass: 1 } });
        bumpPhaseShots("a1", 2);
        const s = buildFirearmSetup(actor() as never, weapon(), { ammoAvailable: 5 });
        expect(s.blockReason).toBe("Shot limit for this fire mode reached this phase.");
    });
    it("adds the smartgun TN modifier only for a smartlinked weapon and a connected user", () => {
        const a = actor();
        a.items.contents.push({
            id: "smartgun-connection",
            type: "augmentation",
            system: { specialEffects: [ITEM_SPECIAL_EFFECTS.smartgunConnection] },
        } as never);
        const gun = weapon() as ReturnType<typeof weapon> & { system: { isSmartlinked: boolean } };
        gun.system.isSmartlinked = true;
        (globalThis as Record<string, unknown>).game = { i18n: { localize: (key: string) => key } };
        (globalThis as Record<string, unknown>).CONFIG = {
            SR3E: { ITEM_EFFECTS: { smartgunConnection: "sr3e.itemEffects.smartgunConnection" } },
        };

        const setup = buildFirearmSetup(a as never, gun as never);

        expect(setup.rollState.modifiers).toContainEqual(expect.objectContaining({
            id: "special-effect-smartgun-connection",
            value: -1,
        }));
        delete (globalThis as Record<string, unknown>).game;
        delete (globalThis as Record<string, unknown>).CONFIG;
    });
    it("exportFn returns ContestExport shape", () => {
        const s = buildFirearmSetup(actor() as never, weapon());
        const exp = s.exportFn();
        expect(exp.next.kind).toBe("dodge");
        expect(exp.familyKey).toBe("firearm");
    });
    it("exposes the linked skill's attribute for composer-driven defaulting", () => {
        const s = buildFirearmSetup(actor() as never, weapon());
        expect(s.defaultingAttributeKey).toBe("agility");
    });
    it("defaultingAttributeKey is null when the linked skill can't be resolved", () => {
        const s = buildFirearmSetup(actor() as never, weapon("missing-skill"));
        expect(s.defaultingAttributeKey).toBeNull();
    });
    it("excludes the linked skill from the defaulting picker when the weapon is not itself defaulting", () => {
        const s = buildFirearmSetup(actor() as never, weapon("s1", false));
        expect(s.defaultingExcludeSkillId).toBe("s1");
        expect(s.itemDefaultsOnRoll).toBe(false);
        expect(s.defaultingPreselectedSkillId).toBeNull();
    });
    it("pre-selects the linked skill instead of excluding it when the weapon itself defaults on roll", () => {
        const s = buildFirearmSetup(actor() as never, weapon("s1", true));
        expect(s.defaultingExcludeSkillId).toBeNull();
        expect(s.itemDefaultsOnRoll).toBe(true);
        expect(s.defaultingPreselectedSkillId).toBe("s1");
    });
});
