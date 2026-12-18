// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { buildCharacterPrint } from "./characterPrint";
import { journalHtmlToText, mountPrintPreview, openCharacterPrint, renderPrintSheet } from "./characterPrintPreview";

const localize = (key: string) => key;
const permitted = () => true;
const denied = () => false;
const stat = (value: number, mod = 0) => ({ value, mod });

afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function actor() {
    return {
        name: "Runner",
        system: {
            attributes: { body: stat(4, 2), intelligence: stat(5), reaction: stat(4), initiative: stat(1), essence: { ...stat(6, -0.5), bioIndex: stat(0.5) } },
            dicePools: { combat: { ...stat(6, 1), spent: 3 }, spell: { ...stat(5), spent: 1 } },
            profile: { realName: "Jane", notes: "Long notes", connections: [{ name: "Fixer", connection: 3, loyalty: 2, notes: "Friend", journalUuid: "Journal.fixer" }] },
            health: { stun: stat(2), physical: stat(1), overflow: stat(0), penalty: stat(1) },
            movement: { walking: stat(5), running: stat(15) },
            karma: { lifetimeKarma: 100, karmaPoolCeiling: 3, burnedKarma: null, karmaPool: stat(2) },
            journalEntryUuid: "Journal.runner",
            garage: [{ uuid: "Actor.car", seated: true, jackedIn: false }],
        },
        getFlag: () => undefined,
        items: [
            { id: "s1", name: "Pistols", type: "skill", system: { skillType: "active", activeSkill: { value: 5, linkedAttribute: "quickness", specializations: [{ name: "Revolvers", value: 7 }] }, knowledgeSkill: { value: 0 } } },
            { id: "a1", name: "Magazine", type: "ammunition", system: { rounds: 8, maxCapacity: 10 } },
            { name: "Predator", type: "weapon", system: { damage: stat(9, 1), damageType: "m", ammoId: "a1", linkedSkillId: "s1" }, flags: { sr3e: { isEquipped: true } } },
            { name: "Coat", type: "wearable", system: { ballistic: 4, impact: 2 }, flags: { sr3e: { isEquipped: true } } },
            { name: "Vest", type: "wearable", system: { ballistic: 2, impact: 2 }, flags: { sr3e: { isEquipped: true } } },
            { name: "Reflexes", type: "adeptpower", system: { specialEffects: ["improvedReflexes"], isActive: true, rating: 2 } },
            { name: "Smartlink", type: "augmentation", system: { tnModifiers: [{ targetKind: "skill", targetId: "s1", modifier: -1 }, { targetKind: "attribute", targetId: "body", modifier: 1 }] } },
            { name: "Heal", type: "spell", system: { learnedForce: 4, drain: { powerModifier: -1, damageLevel: "m" } } },
        ],
        effects: [{ name: "Boost", disabled: false, changes: [{ key: "attributes.body", value: 2 }] }],
    };
}

describe("character print", () => {
    it("uses current values, existing calculations and all item categories without changing the actor", async () => {
        const character = actor();
        const before = JSON.stringify(character);
        const car = { documentName: "Actor", type: "mechanical", name: "Car", testUserPermission: permitted, system: { body: stat(3), condition: stat(2) }, items: [{ type: "weapon", name: "Turret", system: { damage: stat(8) } }] };
        const resolve = vi.fn(async (uuid: string) => uuid === "Actor.car" ? car : {
            documentName: "JournalEntry", testUserPermission: permitted,
            pages: [{ name: "History", type: "text", testUserPermission: permitted, text: { content: "<p>Important history</p>" } }],
        });
        const sheet = await buildCharacterPrint(character, { localize, resolve, user: {}, combatActive: true, htmlToText: journalHtmlToText, onError: vi.fn() });
        const output = JSON.stringify(sheet);
        expect(output).toContain("6 (4 +2)");
        expect(output).toContain("3D6 + 8");
        expect(output).toContain("4 / 7");
        expect(output).toContain("sr3e.print.ballistic: 5");
        expect(output).toContain("Revolvers");
        expect(output).not.toContain("Target Id: Pistols");
        expect(output).toContain("Magazine");
        expect(output).toContain("Long notes");
        expect(output).toContain("Important history");
        expect(output).toContain("Turret");
        expect(output).toContain("Heal");
        expect(output).not.toContain("Journal.fixer");
        expect(output).not.toContain("knowledgeSkill");
        expect(sheet.warnings).toBe(0);
        expect(JSON.stringify(character)).toBe(before);
    });

    it("handles denied, missing, non-text and failing linked documents without exposing their contents", async () => {
        const character = actor();
        const onError = vi.fn();
        const sheet = await buildCharacterPrint(character, {
            localize, user: {}, combatActive: false, htmlToText: journalHtmlToText, onError,
            resolve: async (uuid) => {
                if (uuid === "Actor.car") throw new Error("offline");
                if (uuid === "Journal.fixer") return { documentName: "JournalEntry", testUserPermission: denied, name: "Secret" };
                return { documentName: "JournalEntry", testUserPermission: permitted, pages: [
                    { name: "Secret page", type: "text", testUserPermission: denied, text: { content: "secret text" } },
                    { name: "Image", type: "image", testUserPermission: permitted },
                ] };
            },
        });
        const output = JSON.stringify(sheet);
        expect(sheet.warnings).toBe(3);
        expect(output).not.toContain("secret text");
        expect(output).not.toContain("Secret page");
        expect(output).not.toContain('"Secret"');
        expect(output).toContain("sr3e.print.nonText");
        expect(onError).toHaveBeenCalledOnce();
        expect(output).toContain("7 / 7");
    });

    it("orders compact character sections and prints only requested augmentation and spell fields", async () => {
        const base = actor();
        const character = { ...base, items: [
            ...base.items,
            { type: "metatype", name: "Elf", system: { description: "not printed" } },
            { type: "skill", name: "History", system: { skillType: "knowledge", knowledgeSkill: { value: 3 } } },
            { type: "skill", name: "German", system: { skillType: "language", languageSkill: { value: 4, readwrite: { value: 3 } } } },
            { type: "skill", name: "English", system: { skillType: "language", languageSkill: { value: 6, readwrite: { value: 0, creationPurchases: [{ previous: 0, rating: 1, cost: 1 }] } } } },
            { type: "augmentation", name: "Wired", system: { category: "cyberware", essenceCost: 1.5, commodity: { cost: 20000 }, specialEffects: ["secret"] } },
            { type: "spell", name: "Bolt", system: { type: "mana", category: "combat", learnedForce: 5, range: "los", targeting: { kind: "attribute", attribute: "willpower" }, drain: { powerModifier: -1, damageLevel: "m", damageLevelModifier: 1 }, effect: { algorithm: "ignored" } } },
        ] };
        const sheet = await buildCharacterPrint(character, {
            localize, user: {}, combatActive: false, htmlToText: journalHtmlToText, onError: vi.fn(),
            resolve: async () => null,
        });
        const row = (name: string) => sheet.sections.flatMap(section => section.rows).find(entry => entry.name === name)!;
        const titles = sheet.sections.map(section => section.title);
        expect(row("sr3e.profile.metaType").details).toEqual(["Elf"]);
        expect(titles).not.toContain("Metatype");
        const attributes = sheet.sections.find(section => section.title === "sr3e.print.attributes")!.rows;
        const essenceIndex = attributes.findIndex(entry => entry.name === "Essence");
        expect(attributes[essenceIndex + 1]).toEqual({ name: "Bio Index", details: ["0.5"] });
        expect(row("Fixer").details).toEqual(["3"]);
        expect(titles.indexOf("sr3e.print.activeSkills")).toBeLessThan(titles.indexOf("sr3e.print.knowledgeSkills"));
        expect(titles.indexOf("sr3e.print.knowledgeSkills")).toBeLessThan(titles.indexOf("sr3e.print.languageSkills"));
        expect(sheet.sections.find(section => section.title === "sr3e.print.activeSkills")?.pageBreakBefore).toBe(true);
        expect(row("German").details).toContain("Readwrite / Value: 3");
        expect(row("English").details).toContain("Readwrite / Value: 3");
        expect(row("English").details.join(" ")).not.toContain("creationPurchases");
        expect(titles.indexOf("sr3e.print.languageSkills")).toBeLessThan(titles.indexOf("Augmentation"));
        expect(titles.indexOf("Augmentation")).toBeLessThan(titles.indexOf("Weapon"));
        expect(row("Wired").details).toEqual(["sr3e.augmentation.category: cyberware", "sr3e.augmentation.essenceCost: 1.5"]);
        expect(row("Bolt").details).toEqual([
            "sr3e.spell.type: mana", "sr3e.spell.category: combat", "sr3e.spell.learnedForce: 5",
            "sr3e.spell.drain: (F/2-1) M (+1)", "sr3e.print.targetNumber: Willpower", "sr3e.spell.range: los",
        ]);
    });

    it("prints deck attributes and calculated memory with only programs assigned to each deck", async () => {
        const base = actor();
        const character = { ...base, items: [
            ...base.items,
            { id: "deck1", type: "cyberdeck", name: "Deck", system: { mpcp: 6, persona: { bod: 4, evasion: 3, masking: 6, sensor: 5 }, stats: { hardening: 2, ioSpeed: 20, responseIncrease: 1 }, memory: { active: { max: 100 }, storage: { max: 200 } } } },
            { id: "p1", type: "matrixprogram", name: "Sleaze", system: { deckId: "deck1", loaded: true, isSleaze: true, rating: 4, size: 20 } },
            { id: "p2", type: "matrixprogram", name: "Browse", system: { deckId: "deck1", loaded: false, rating: 3, size: 10 } },
            { id: "p3", type: "matrixprogram", name: "Spare", system: { deckId: "", loaded: false, rating: 1, size: 2 } },
        ] };
        const sheet = await buildCharacterPrint(character, {
            localize, user: {}, combatActive: false, htmlToText: journalHtmlToText, onError: vi.fn(),
            resolve: async () => null,
        });
        const deck = sheet.sections.find(section => section.title === "sr3e.itemTypes.cyberdeck")!;
        expect(deck.rows.map(row => row.name)).toEqual(["Deck", "Sleaze", "Browse"]);
        expect(deck.rows[0]!.details).toContain("sr3e.cyberdeck.activeMemory: 20/100 Mp");
        expect(deck.rows[0]!.details).toContain("sr3e.cyberdeck.storageMemory: 30/200 Mp");
        expect(deck.rows[0]!.details).toContain("sr3e.cyberdeck.detectionFactor: 5");
        expect(deck.rows[1]!.details).toContain("sr3e.print.programState: sr3e.print.programLoaded");
        expect(sheet.sections.find(section => section.title === "sr3e.print.unassignedPrograms")?.rows[0]?.name).toBe("Spare");
    });

    it("prints compact weapon and ammunition values, including modified ranges and loaded rounds", async () => {
        const base = actor();
        const character = { ...base, items: [
            { id: "skill", type: "skill", name: "Pistols", system: { skillType: "active", activeSkill: { value: 5 } } },
            { id: "ammo", type: "ammunition", name: "Gel magazine", system: { ammunitionClass: "heavyPistol", type: "gel", rounds: 3, maxCapacity: 10, commodity: { cost: 999 } } },
            { type: "weapon", name: "Pistol", system: {
                mode: "semiauto", fireModes: ["semiauto", "burst"], ammunitionClass: "heavyPistol",
                damage: stat(8, 1), damageType: "mStun", recoilComp: stat(1, 2),
                rangeBand: { short: stat(5, 1), medium: stat(15), long: stat(30), extreme: stat(50) },
                portability: { conceal: 5, weight: 2 }, ammoId: "ammo", linkedSkillId: "skill",
                commodity: { cost: 12345 }, roll: { formula: "internal" },
            }, flags: { sr3e: { isEquipped: true } } },
            { type: "weapon", name: "Knife", system: { mode: "blade", damage: stat(4), damageType: "l", reach: 1, rangeBand: { short: stat(0) } } },
            { type: "weapon", name: "Broken link", system: { mode: "manual", ammoId: "missing" } },
        ] };
        const sheet = await buildCharacterPrint(character, {
            localize, user: {}, combatActive: false, htmlToText: journalHtmlToText, onError: vi.fn(), resolve: async () => null,
        });
        const rows = sheet.sections.flatMap(section => section.rows);
        const pistol = rows.find(row => row.name === "Pistol")!.details;
        expect(pistol).toEqual([
            "sr3e.print.weaponClass: heavyPistol", "sr3e.print.weaponMode: HM/SM",
            "sr3e.print.weaponDamage: 9M(S)",
            "sr3e.print.weaponRanges: sr3e.print.rangeShort 6 / sr3e.print.rangeMedium 15 / sr3e.print.rangeLong 30 / sr3e.print.rangeExtreme 50",
            "sr3e.print.weaponRecoil: 3", "sr3e.print.weaponConceal: 5",
            "Loaded Ammo: Gel magazine (3/10)", "Is Equipped: sr3e.print.yes", "Linked Skill: Pistols",
        ]);
        expect(rows.find(row => row.name === "Gel magazine")!.details).toEqual([
            "sr3e.print.weaponClass: heavyPistol", "sr3e.print.ammunitionType: gel", "sr3e.print.rounds: 3/10",
        ]);
        const knife = rows.find(row => row.name === "Knife")!.details;
        expect(knife).toContain("sr3e.print.weaponReach: 1");
        expect(knife).not.toContain(expect.stringContaining("weaponRanges"));
        expect(knife).not.toContain(expect.stringContaining("weaponRecoil"));
        expect(rows.find(row => row.name === "Broken link")!.details).toContain("Loaded Ammo: sr3e.print.unavailable");
        expect(JSON.stringify(pistol)).not.toContain("12345");
        expect(JSON.stringify(pistol)).not.toContain("internal");
    });

    it("prints static and elemental spell target numbers and omits the spell section when absent", async () => {
        const base = actor();
        const items = base.items.filter(item => item.type !== "spell");
        const options = { localize, user: {}, combatActive: false, htmlToText: journalHtmlToText, onError: vi.fn(), resolve: async () => null };
        const without = await buildCharacterPrint({ ...base, items }, options);
        expect(without.sections.some(section => section.title === "Spell")).toBe(false);
        const spells = [
            { name: "Static", type: "spell", system: { targeting: { kind: "static", staticTargetNumber: 7 }, drain: { powerModifier: 2, damageLevel: "s" } } },
            { name: "Fire", type: "spell", system: { category: "manipulation", manipulationSubtype: "elemental", elementalAttack: { targetNumber: 5 } } },
        ];
        const withSpells = await buildCharacterPrint({ ...base, items: [...items, ...spells] }, options);
        const rows = withSpells.sections.find(section => section.title === "Spell")!.rows;
        expect(rows.find(row => row.name === "Static")?.details).toContain("sr3e.print.targetNumber: 7");
        expect(rows.find(row => row.name === "Static")?.details).toContain("sr3e.spell.drain: (F/2+2) S");
        expect(rows.find(row => row.name === "Fire")?.details).toContain("sr3e.print.targetNumber: 5");
    });

    it("marks the skills page break and keeps only compact sections together", () => {
        const doc = document.implementation.createHTMLDocument();
        renderPrintSheet(doc, { title: "Runner", warnings: 1, sections: [
            { title: "Small", rows: [{ name: "One", details: ["short"] }] },
            { title: "Skills", pageBreakBefore: true, rows: Array.from({ length: 10 }, (_, i) => ({ name: `Skill ${i}`, details: [] })) },
            { title: "Long", rows: [{ name: "Journal", details: ["a".repeat(300)] }] },
        ] });
        const sections = doc.querySelectorAll("section");
        expect(sections[0]!.classList.contains("small-section")).toBe(true);
        expect(sections[1]!.classList.contains("page-break")).toBe(true);
        expect(sections[1]!.classList.contains("small-section")).toBe(false);
        expect(sections[2]!.classList.contains("small-section")).toBe(false);
        expect(doc.querySelector(".notice")).toBeNull();
    });

    it("turns journal markup into inert readable text and renders text without HTML execution", () => {
        const html = "<p>Hello<br>Runner</p><script>danger()</script><img src=x onerror=alert(1)><p>Second</p>";
        expect(journalHtmlToText(html)).toBe("Hello\nRunner\nSecond");
        const doc = document.implementation.createHTMLDocument();
        renderPrintSheet(doc, { title: "<img src=x>", warnings: 0, sections: [{ title: "Notes", rows: [{ name: "Name", details: [html] }] }] });
        expect(doc.title).toBe("<img src=x>");
        expect(doc.querySelector("img")).toBeNull();
        expect(doc.querySelector("script")).toBeNull();
        expect(doc.querySelector("h1")?.textContent).toBe("<img src=x>");
        expect(doc.querySelector("td")?.textContent).toContain("Hello\nRunner");
        expect(doc.querySelector("td")?.textContent).not.toContain("danger()");
        expect(doc.querySelector(".notice")).toBeNull();
    });

    it("reads prepared document values instead of stale source values", async () => {
        const character = actor();
        character.system.attributes.body = Object.assign(stat(4, 2), { toObject: (source = true) => stat(4, source ? 0 : 2) });
        const sheet = await buildCharacterPrint(character, {
            localize, user: {}, combatActive: false, htmlToText: journalHtmlToText, onError: vi.fn(),
            resolve: async () => null,
        });
        expect(JSON.stringify(sheet)).toContain("6 (4 +2)");
    });

    it("uses prepared model serialization instead of traversing live document references", async () => {
        const base = actor();
        const circular: Record<string, unknown> = {};
        circular.owner = circular;
        const model = {
            description: circular,
            toObject: (source = true) => ({ description: source ? "source" : "prepared value", damage: stat(8, source ? 0 : 2) }),
        };
        const character = { ...base, items: [...base.items, { name: "Model", type: "gadget", system: model }] };
        const sheet = await buildCharacterPrint(character, {
            localize, user: {}, combatActive: false, htmlToText: journalHtmlToText, onError: vi.fn(),
            resolve: async () => null,
        });
        const output = JSON.stringify(sheet);
        expect(output).toContain("prepared value");
        expect(output).toContain("Damage: 10 (8 +2)");
        expect(output).not.toContain("Owner / Owner");
    });

    it("marks cycles without preventing the remaining character data from printing", async () => {
        const base = actor();
        base.system.journalEntryUuid = "";
        base.system.profile.connections = [];
        base.system.garage = [];
        const shared = { note: "shared" };
        const cyclic: Record<string, unknown> = { value: 1, mod: 2, shared };
        cyclic.loop = cyclic;
        const character = { ...base, items: [...base.items, { name: "Cyclic", type: "gadget", system: { cyclic, other: shared } }] };
        const onError = vi.fn();
        const sheet = await buildCharacterPrint(character, {
            localize, user: {}, combatActive: false, htmlToText: journalHtmlToText, onError,
            resolve: async () => null,
        });
        const output = JSON.stringify(sheet);
        expect(output).toContain("sr3e.print.invalidData");
        expect(output).toContain("Cyclic: 3 (1 +2)");
        expect(output).toContain("Other / Note: shared");
        expect(output).toContain("Heal");
        expect(sheet.warnings).toBe(1);
        expect(onError).toHaveBeenCalledOnce();
    });

    it("stops excessively deep data and keeps the preview available", async () => {
        const base = actor();
        base.system.journalEntryUuid = "";
        base.system.profile.connections = [];
        base.system.garage = [];
        const nested: Record<string, unknown> = {};
        let current = nested;
        for (let i = 0; i < 80; i++) {
            const next: Record<string, unknown> = {};
            current.child = next;
            current = next;
        }
        const character = { ...base, items: [...base.items, { name: "Deep", type: "gadget", system: nested }] };
        const onError = vi.fn();
        const sheet = await buildCharacterPrint(character, {
            localize, user: {}, combatActive: false, htmlToText: journalHtmlToText, onError,
            resolve: async () => null,
        });
        expect(JSON.stringify(sheet)).toContain("sr3e.print.invalidData");
        expect(sheet.warnings).toBe(1);
        expect(onError).toHaveBeenCalledOnce();
    });

    it("opens a printable Foundry dialog without a popup and prints only the preview", async () => {
        const character = actor();
        character.system.journalEntryUuid = "";
        character.system.profile.connections = [];
        character.system.garage = [];
        const open = vi.spyOn(window, "open");
        const error = vi.fn();
        vi.stubGlobal("game", { i18n: { localize }, user: {}, combat: { started: false } });
        vi.stubGlobal("ui", { notifications: { error, warn: vi.fn() } });
        const root = document.createElement("div");
        root.innerHTML = '<div class="sr3e-print-preview"></div>';
        document.body.append(root);
        const wait = vi.fn(async (options: { render: (event: Event, dialog: { element: HTMLElement }) => void }) => {
            options.render(new Event("render"), { element: root });
        });
        vi.stubGlobal("foundry", { applications: { api: { DialogV2: { wait } } } });
        await openCharacterPrint(character as never);
        const frame = root.querySelector("iframe")!;
        expect(frame.contentDocument?.querySelector("h1")?.textContent).toBe("Runner");
        expect(open).not.toHaveBeenCalled();
        const print = vi.spyOn(frame.contentWindow!, "print").mockImplementation(() => {});
        vi.spyOn(frame.contentWindow!, "focus").mockImplementation(() => {});
        root.querySelector("button")!.click();
        expect(print).toHaveBeenCalledOnce();
        expect(error).not.toHaveBeenCalled();
    });

    it("optionally includes the token image in the preview and exported document", () => {
        const root = document.createElement("div");
        document.body.append(root);
        const error = vi.fn();
        vi.stubGlobal("ui", { notifications: { error } });
        vi.spyOn(console, "error").mockImplementation(() => {});
        mountPrintPreview(root, { title: "Runner", warnings: 0, sections: [] }, localize, "icons/token.png");
        const option = root.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
        const frame = root.querySelector("iframe")!.contentDocument!;
        expect(option.checked).toBe(false);
        expect(frame.querySelector(".token-image")).toBeNull();
        option.checked = true;
        option.dispatchEvent(new Event("change"));
        const image = frame.querySelector<HTMLImageElement>(".token-image")!;
        expect(image.alt).toBe("Runner");
        expect(image.getAttribute("src")).toBe(image.src);
        expect(frame.documentElement.outerHTML).toContain('class="token-image"');
        image.dispatchEvent(new Event("error"));
        expect(error).toHaveBeenCalledWith("sr3e.print.tokenImageFailed");
        option.checked = false;
        option.dispatchEvent(new Event("change"));
        expect(frame.querySelector(".token-image")).toBeNull();
    });

    it("disables the token image option when the actor has no token image", () => {
        const root = document.createElement("div");
        document.body.append(root);
        mountPrintPreview(root, { title: "Runner", warnings: 0, sections: [] }, localize);
        expect(root.querySelector<HTMLInputElement>('input[type="checkbox"]')?.disabled).toBe(true);
        expect(root.querySelector("label")?.title).toBe("sr3e.print.tokenImageUnavailable");
    });

    it("uses the current token image before the prototype token image", async () => {
        const base = actor();
        base.system.journalEntryUuid = "";
        base.system.garage = [];
        const character = { ...base, token: { texture: { src: "current.png" } }, prototypeToken: { texture: { src: "prototype.png" } } };
        vi.stubGlobal("game", { i18n: { localize }, user: {}, combat: { started: false } });
        const root = document.createElement("div");
        root.innerHTML = '<div class="sr3e-print-preview"></div>';
        document.body.append(root);
        vi.stubGlobal("foundry", { applications: { api: { DialogV2: { wait: async (options: { render: (event: Event, dialog: { element: HTMLElement }) => void }) => options.render(new Event("render"), { element: root }) } } } });
        await openCharacterPrint(character as never);
        const checkbox = root.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
        checkbox.checked = true;
        checkbox.dispatchEvent(new Event("change"));
        expect(root.querySelector("iframe")!.contentDocument!.querySelector("img")!.src).toContain("current.png");
    });

    it("downloads a standalone HTML copy and reports print failures", async () => {
        const character = actor();
        character.system.journalEntryUuid = "";
        character.system.profile.connections = [];
        character.system.garage = [];
        const error = vi.fn();
        vi.stubGlobal("game", { i18n: { localize }, user: {}, combat: { started: false } });
        vi.stubGlobal("ui", { notifications: { error, warn: vi.fn() } });
        const root = document.createElement("div");
        root.innerHTML = '<div class="sr3e-print-preview"></div>';
        document.body.append(root);
        vi.stubGlobal("foundry", { applications: { api: { DialogV2: { wait: async (options: { render: (event: Event, dialog: { element: HTMLElement }) => void }) => options.render(new Event("render"), { element: root }) } } } });
        const create = vi.fn((_blob: Blob) => "blob:runner");
        vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: vi.fn() });
        const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
        await openCharacterPrint(character as never);
        const frame = root.querySelector("iframe")!;
        vi.spyOn(frame.contentWindow!, "focus").mockImplementation(() => {});
        vi.spyOn(frame.contentWindow!, "print").mockImplementation(() => { throw new Error("not supported"); });
        vi.spyOn(console, "error").mockImplementation(() => {});
        root.querySelectorAll("button")[0]!.click();
        expect(error).toHaveBeenCalledWith("sr3e.print.printFailed");
        root.querySelectorAll("button")[1]!.click();
        expect(create).toHaveBeenCalledOnce();
        expect(click).toHaveBeenCalledOnce();
        expect(create.mock.calls[0]?.[0]).toBeInstanceOf(Blob);
    });
});
