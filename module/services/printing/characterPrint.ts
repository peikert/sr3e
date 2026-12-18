import { resolveInitiativeFormula } from "../effects/matrixInitiativeFormula";
import { availablePoolDice } from "../combat/poolAvailability";
import { availablePoolAfterDefense, readMagicDefense } from "../spells/magicDefenseAccess";
import { getMetatypeKarmaFactor, resolveBurnedKarma } from "../karma/karmaPoolMath";
import { computeEffectiveArmor } from "../combat/armorResolver";
import { economyTotals, formatNuyen, transactionRows } from "../../ui/actors/actor-components/rats-race/ratRaceEconomy";
import { deckMemoryUsage, programSize, type DeckProgram } from "../matrix/deckMemory";
import { computeDetectionFactor } from "../../ui/items/cyberdeckCalculations";
import { FIREARM_MODE_KEYS, FIRE_MODE_ABBREVIATIONS } from "../../../lang/config/WeaponConfig";
import { languageReadWriteRating } from "../skills/languageReadWrite";

type Data = Record<string, unknown>;
type PrintRow = { name: string; details: string[] };
export type PrintSection = { title: string; rows: PrintRow[]; pageBreakBefore?: boolean };
export type PrintSheet = { title: string; sections: PrintSection[]; warnings: number };
type Localize = (key: string) => string;
type Resolve = (uuid: string) => Promise<unknown>;

const itemTypes = [
    "skill", "augmentation", "weapon", "ammunition", "wearable", "gadget", "medical", "focus",
    "vehiclecontrolrig", "cyberdeck", "matrixprogram", "magic",
    "spell", "adeptpower", "metamagic", "metamagical_technique", "creaturepower",
    "metatype", "transaction",
];
const namespaces = [
    "print.fields", "attributes", "profile", "general", "health", "dicePools",
    "skill", "weapon", "ammunition", "wearable", "augmentation", "spell",
    "magic", "cyberdeck", "matrixProgram", "inventory", "commodity", "portability", "itemEffects",
    "mechanical", "itemTypes",
];
const ignoredFields = new Set([
    "_id", "id", "uuid", "journalId", "journalUuid", "journalEntryUuid", "img",
    "image", "icon", "linkedSkillId", "ammoId", "creditorId",
    "specializationOptions", "customToken", "targetPath", "readyForCommit",
    "creationPurchases", "purchasedValue",
]);
const booleanStates = new Set(["isAlive", "isActive", "active", "bonded", "jackedIn", "seated", "loaded", "recurrent", "isCreditStick"]);

function data(value: unknown): Data {
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Data : {};
}

function entries(value: unknown): [string, unknown][] {
    const obj = data(value);
    const toObject = obj.toObject;
    const prepared = typeof toObject === "function" ? data(toObject.call(value, false)) : obj;
    return Object.entries(prepared);
}

function list(value: unknown): unknown[] {
    if (Array.isArray(value)) return value;
    const obj = data(value);
    if (Array.isArray(obj.contents)) return obj.contents;
    if (value && typeof (value as Iterable<unknown>)[Symbol.iterator] === "function") {
        return Array.from(value as Iterable<unknown>);
    }
    return [];
}

function text(value: unknown): string {
    return typeof value === "string" ? value : "";
}

function number(value: unknown): number {
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function total(value: unknown): number {
    const stat = data(value);
    return Math.round((number(stat.value) + number(stat.mod)) * 100) / 100;
}

function label(key: string, localize: Localize): string {
    for (const namespace of namespaces) {
        const path = `sr3e.${namespace}.${key}`;
        const translated = localize(path);
        if (translated !== path) return translated;
    }
    return key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
}

function choice(namespace: string, value: unknown, localize: Localize): string {
    const key = text(value);
    if (!key) return "—";
    const token = `sr3e.${namespace}.${key}`;
    const translated = localize(token);
    return translated === token ? key : translated;
}

function spellDetails(system: Data, localize: Localize): string[] {
    const targeting = data(system.targeting);
    const drain = data(system.drain);
    const elemental = system.category === "manipulation" && system.manipulationSubtype === "elemental";
    const kind = text(targeting.kind) || "attribute";
    const target = elemental
        ? String(number(data(system.elementalAttack).targetNumber) || 4)
        : kind === "attribute"
            ? label(text(targeting.attribute) || text(data(system.resistance).attribute) || "willpower", localize)
            : kind === "objectResistance"
                ? `${choice("spellTargeting", kind, localize)} (${number(targeting.staticTargetNumber) || 4})`
                : String(number(targeting.staticTargetNumber) || 4);
    const modifier = number(drain.powerModifier);
    const levelModifier = number(drain.damageLevelModifier);
    const drainText = `(F/2${modifier > 0 ? "+" : ""}${modifier || ""}) ${text(drain.damageLevel).toUpperCase() || "—"}${levelModifier ? ` (${levelModifier > 0 ? "+" : ""}${levelModifier})` : ""}`;
    return [
        `${localize("sr3e.spell.type")}: ${choice("spellTypes", system.type, localize)}`,
        `${localize("sr3e.spell.category")}: ${choice("spellCategories", system.category, localize)}`,
        `${localize("sr3e.spell.learnedForce")}: ${number(system.learnedForce)}`,
        `${localize("sr3e.spell.drain")}: ${drainText}`,
        `${localize("sr3e.print.targetNumber")}: ${target}`,
        `${localize("sr3e.spell.range")}: ${choice("spellRanges", system.range, localize)}`,
    ];
}

function ammunitionDetails(system: Data, localize: Localize): string[] {
    const result: string[] = [];
    if (text(system.ammunitionClass)) result.push(`${localize("sr3e.print.weaponClass")}: ${choice("ammunitionClass", system.ammunitionClass, localize)}`);
    if (text(system.type)) result.push(`${localize("sr3e.print.ammunitionType")}: ${choice("ammunitionType", system.type, localize)}`);
    if (typeof system.rounds === "number") {
        const capacity = number(system.maxCapacity);
        result.push(`${localize("sr3e.print.rounds")}: ${number(system.rounds)}${capacity > 0 ? `/${capacity}` : ""}`);
    }
    return result;
}

function weaponDetails(system: Data, items: unknown[], localize: Localize): string[] {
    const result: string[] = [];
    const mode = text(system.mode);
    const modes = list(system.fireModes).map(text).filter(Boolean);
    const firearm = FIREARM_MODE_KEYS.some(key => key === mode) || modes.some(value => FIREARM_MODE_KEYS.some(key => key === value));
    if (text(system.ammunitionClass)) result.push(`${localize("sr3e.print.weaponClass")}: ${choice("ammunitionClass", system.ammunitionClass, localize)}`);
    if (mode || modes.length) {
        const display = modes.length ? modes.map(value => FIRE_MODE_ABBREVIATIONS[value] ?? choice("weaponMode", value, localize)).join("/") : (FIRE_MODE_ABBREVIATIONS[mode] ?? choice("weaponMode", mode, localize));
        result.push(`${localize("sr3e.print.weaponMode")}: ${display}`);
    }
    if (typeof data(system.damage).value === "number") {
        const type = text(system.damageType);
        const code = /^[lmsd](Stun)?$/.test(type) ? `${type[0]!.toUpperCase()}${type.endsWith("Stun") ? "(S)" : ""}` : type;
        result.push(`${localize("sr3e.print.weaponDamage")}: ${total(system.damage)}${code}`);
    }
    if (typeof system.reach === "number" && (!firearm || system.reach > 0)) result.push(`${localize("sr3e.print.weaponReach")}: ${system.reach}`);
    const ranges = data(system.rangeBand);
    const rangeValues = ([
        ["short", "sr3e.print.rangeShort"],
        ["medium", "sr3e.print.rangeMedium"],
        ["long", "sr3e.print.rangeLong"],
        ["extreme", "sr3e.print.rangeExtreme"],
    ] as const)
        .filter(([key]) => typeof data(ranges[key]).value === "number" && total(ranges[key]) > 0)
        .map(([key, token]) => `${localize(token)} ${total(ranges[key])}`);
    if (rangeValues.length) result.push(`${localize("sr3e.print.weaponRanges")}: ${rangeValues.join(" / ")}`);
    else if (typeof data(system.range).value === "number" && total(system.range) > 0) result.push(`${localize("sr3e.print.weaponRanges")}: ${total(system.range)}`);
    if (firearm && typeof data(system.recoilComp).value === "number") result.push(`${localize("sr3e.print.weaponRecoil")}: ${total(system.recoilComp)}`);
    if (typeof data(system.portability).conceal === "number") result.push(`${localize("sr3e.print.weaponConceal")}: ${number(data(system.portability).conceal)}`);
    if (system.isSmartlinked === true) result.push(`${localize("sr3e.weapon.isSmartlinked")}: ${localize("sr3e.print.yes")}`);
    if (text(system.ammoId)) {
        const ammo = items.find(candidate => data(candidate).id === system.ammoId && data(candidate).type === "ammunition");
        const ammoSystem = data(data(ammo).system);
        const count = typeof ammoSystem.rounds === "number"
            ? ` (${number(ammoSystem.rounds)}${number(ammoSystem.maxCapacity) > 0 ? `/${number(ammoSystem.maxCapacity)}` : ""})`
            : "";
        result.push(`${label("loadedAmmo", localize)}: ${ammo ? `${text(data(ammo).name)}${count}` : localize("sr3e.print.unavailable")}`);
    }
    return result;
}

function details(
    value: unknown,
    localize: Localize,
    prefix = "",
    targetName?: (id: string) => string,
    onInvalid?: (error: Error) => void,
): string[] {
    const result: string[] = [];
    const ancestors = new WeakSet<object>();
    function walk(current: unknown, path: string, depth: number, skipStatFields = false): void {
        if (current === null || typeof current !== "object") return;
        if (ancestors.has(current) || depth > 64) {
            result.push(`${path}: ${localize("sr3e.print.invalidData")}`);
            onInvalid?.(new Error("Circular or excessively nested character data in print preview"));
            return;
        }
        ancestors.add(current);
        try {
            for (const [key, entry] of entries(current)) {
                if ((skipStatFields && (key === "value" || key === "mod")) || ignoredFields.has(key)
                    || key.endsWith("Uuid") || (key.endsWith("Id") && key !== "targetId") || entry == null || entry === "") continue;
                const name = path ? `${path} / ${label(key, localize)}` : label(key, localize);
                if (key === "targetId" && typeof entry === "string") {
                    result.push(`${name}: ${targetName?.(entry) ?? label(entry, localize)}`);
                } else if (Array.isArray(entry)) {
                    if (ancestors.has(entry)) {
                        result.push(`${name}: ${localize("sr3e.print.invalidData")}`);
                        onInvalid?.(new Error("Circular or excessively nested character data in print preview"));
                        continue;
                    }
                    ancestors.add(entry);
                    try {
                        entry.forEach((element, index) => {
                            if (typeof element === "object" && element !== null) {
                                walk(element, entry.length > 1 ? `${name} ${index + 1}` : name, depth + 1);
                            } else if (element !== "") {
                                result.push(`${name}: ${key === "specialEffects" && typeof element === "string" ? label(element, localize) : String(element)}`);
                            }
                        });
                    } finally {
                        ancestors.delete(entry);
                    }
                } else if (typeof entry === "object") {
                    const stat = data(entry);
                    if (typeof stat.value === "number" && typeof stat.mod === "number") {
                        result.push(`${name}: ${total(entry)}${stat.mod ? ` (${stat.value} ${number(stat.mod) > 0 ? "+" : ""}${stat.mod})` : ""}`);
                        walk(entry, name, depth + 1, true);
                    } else {
                        walk(entry, name, depth + 1);
                    }
                } else if (typeof entry === "boolean") {
                    if (entry || booleanStates.has(key)) result.push(`${name}: ${localize(entry ? "sr3e.print.yes" : "sr3e.print.no")}`);
                } else {
                    result.push(`${name}: ${String(entry)}`);
                }
            }
        } finally {
            ancestors.delete(current);
        }
    }
    walk(value, prefix, 0);
    return result;
}

function groupItems(items: unknown[], localize: Localize, onInvalid: (error: Error) => void, relatedItems = items): PrintSection[] {
    const groups = new Map<string, PrintRow[]>();
    for (const item of items) {
        const doc = data(item);
        const type = text(doc.type);
        if (!type) continue;
        const system = data(doc.system);
        const flags = data(data(doc.flags).sr3e);
        let fields: unknown = system;
        if (type === "skill") {
            const skillType = text(system.skillType) || "active";
            const skill = data(system[`${skillType}Skill`]);
            fields = {
                skillType,
                description: system.description,
                ...skill,
                ...(skillType === "language" ? {
                    readwrite: { value: languageReadWriteRating(number(skill.value), number(data(skill.readwrite).value)) },
                } : {}),
            };
        }
        const rowDetails = type === "augmentation"
            ? [
                `${localize("sr3e.augmentation.category")}: ${choice("augmentationCategories", system.category, localize)}`,
                `${localize("sr3e.augmentation.essenceCost")}: ${number(system.essenceCost)}`,
            ]
            : type === "spell" ? spellDetails(system, localize)
            : type === "weapon" ? weaponDetails(system, relatedItems, localize)
            : type === "ammunition" ? ammunitionDetails(system, localize)
            : details(fields, localize, "", (id) => {
            const target = relatedItems.find((candidate) => data(candidate).id === id);
            if (target) return text(data(target).name);
            if (["body", "quickness", "strength", "charisma", "intelligence", "willpower", "reaction", "magic", "initiative"].includes(id)) {
                return label(id, localize);
            }
            return localize("sr3e.print.unknownTarget");
        }, onInvalid);
        for (const flag of type === "augmentation" || type === "spell" ? [] : ["isEquipped", "isFavorite", "isHardpoint", "isFirmpoint"]) {
            if (flags[flag]) rowDetails.push(`${label(flag, localize)}: ${localize("sr3e.print.yes")}`);
        }
        for (const effect of type === "augmentation" || type === "spell" ? [] : list(doc.effects)) {
            const effectData = data(effect);
            rowDetails.push(`${localize("sr3e.print.effects")}: ${text(effectData.name)} (${localize(effectData.disabled ? "sr3e.print.disabled" : "sr3e.print.enabled")})`);
            if (type !== "weapon" && type !== "ammunition") {
                rowDetails.push(...details({ description: effectData.description, changes: effectData.changes }, localize, "", undefined, onInvalid));
            }
        }
        if (type !== "weapon" && typeof system.ammoId === "string" && system.ammoId) {
            const ammo = relatedItems.find((candidate) => data(candidate).id === system.ammoId);
            if (ammo) rowDetails.push(`${label("loadedAmmo", localize)}: ${text(data(ammo).name)}`);
        }
        if (type !== "spell" && typeof system.linkedSkillId === "string" && system.linkedSkillId) {
            const skill = relatedItems.find((candidate) => data(candidate).id === system.linkedSkillId);
            if (skill) rowDetails.push(`${label("linkedSkill", localize)}: ${text(data(skill).name)}`);
        }
        if (typeof system.deckId === "string" && system.deckId) {
            const deck = relatedItems.find((candidate) => data(candidate).id === system.deckId);
            if (deck) rowDetails.push(`${label("deck", localize)}: ${text(data(deck).name)}`);
        }
        const rows = groups.get(type) ?? [];
        rows.push({ name: text(doc.name), details: rowDetails });
        groups.set(type, rows);
    }
    return [...groups.entries()]
        .sort(([a], [b]) => {
            const ai = itemTypes.indexOf(a);
            const bi = itemTypes.indexOf(b);
            return (ai < 0 ? itemTypes.length : ai) - (bi < 0 ? itemTypes.length : bi) || a.localeCompare(b);
        })
        .map(([type, rows]) => ({
            title: label(type, localize),
            rows: rows.sort((a, b) => a.name.localeCompare(b.name)),
        }));
}

function cyberdeckSections(items: unknown[], localize: Localize): PrintSection[] {
    const programs = items.filter(item => data(item).type === "matrixprogram");
    const snapshots: DeckProgram[] = programs.map((item) => {
        const doc = data(item);
        const sys = data(doc.system);
        return { id: text(doc.id), system: {
            deckId: text(sys.deckId), loaded: Boolean(sys.loaded), size: number(sys.size),
        } };
    });
    const decks = items.filter(item => data(item).type === "cyberdeck");
    const sections = decks.map((item) => {
        const doc = data(item);
        const sys = data(doc.system);
        const id = text(doc.id);
        const assigned = programs.filter(program => text(data(data(program).system).deckId) === id && id !== "");
        const usage = id ? deckMemoryUsage(snapshots, id) : { active: 0, storage: 0 };
        const persona = data(sys.persona);
        const stats = data(sys.stats);
        const memory = data(sys.memory);
        const sleaze = assigned.reduce<number>((best, program) => {
            const s = data(data(program).system);
            return s.loaded && s.isSleaze ? Math.max(best, number(s.rating)) : best;
        }, 0);
        const fields: string[] = [
            `MPCP: ${number(sys.mpcp)}`,
            ...["bod", "evasion", "masking", "sensor"].map(key => `${localize(`sr3e.cyberdeck.${key}`)}: ${number(persona[key])}`),
            ...["hardening", "ioSpeed", "responseIncrease"].map(key => `${localize(`sr3e.cyberdeck.${key}`)}: ${number(stats[key])}`),
            `${localize("sr3e.cyberdeck.detectionFactor")}: ${computeDetectionFactor(persona.masking, sleaze)}`,
            `${localize("sr3e.cyberdeck.activeMemory")}: ${usage.active}/${number(data(memory.active).max)} Mp`,
            `${localize("sr3e.cyberdeck.storageMemory")}: ${usage.storage}/${number(data(memory.storage).max)} Mp`,
        ];
        const rows: PrintRow[] = [{ name: text(doc.name), details: fields }];
        for (const program of assigned) {
            const p = data(program);
            const sys = data(p.system);
            rows.push({
                name: text(p.name),
                details: [
                    `${localize("sr3e.matrixProgram.rating")}: ${number(sys.rating)}`,
                    `${localize("sr3e.matrixProgram.size")}: ${programSize({ id: text(p.id), system: { size: number(sys.size) } })} Mp`,
                    `${localize("sr3e.print.programState")}: ${localize(sys.loaded ? "sr3e.print.programLoaded" : "sr3e.print.programStored")}`,
                ],
            });
        }
        return { title: localize("sr3e.itemTypes.cyberdeck"), rows };
    });
    const ids = new Set(decks.map(deck => text(data(deck).id)).filter(Boolean));
    const unassigned = programs.filter(program => !ids.has(text(data(data(program).system).deckId)));
    if (unassigned.length) sections.push({
        title: localize("sr3e.print.unassignedPrograms"),
        rows: unassigned.map(program => {
            const p = data(program);
            const sys = data(p.system);
            return { name: text(p.name), details: [`${localize("sr3e.matrixProgram.rating")}: ${number(sys.rating)}`, `${localize("sr3e.matrixProgram.size")}: ${number(sys.size)} Mp`] };
        }),
    });
    return sections;
}

function itemForFormula(item: unknown): { type: string; system: Data } {
    const doc = data(item);
    return { type: text(doc.type), system: data(doc.system) };
}

function statForFormula(value: unknown): { value: number; mod: number } {
    const stat = data(value);
    return { value: number(stat.value), mod: number(stat.mod) };
}

function effectsSection(effects: unknown[], localize: Localize, onInvalid: (error: Error) => void): PrintSection | null {
    if (!effects.length) return null;
    return {
        title: localize("sr3e.print.effects"),
        rows: effects.map((effect) => {
            const e = data(effect);
            return {
                name: text(e.name),
                details: [
                    `${localize("sr3e.print.status")}: ${localize(e.disabled ? "sr3e.print.disabled" : "sr3e.print.enabled")}`,
                    ...details({ description: e.description, changes: e.changes }, localize, "", undefined, onInvalid),
                ],
            };
        }),
    };
}

type BuildOptions = {
    localize: Localize;
    resolve: Resolve;
    user: unknown;
    combatActive: boolean;
    htmlToText: (html: string) => string;
    onError: (error: unknown) => void;
};

function allowed(document: Data, user: unknown): boolean {
    const check = document.testUserPermission;
    return typeof check === "function" && Boolean(check.call(document, user, "OBSERVER"));
}

async function linkedDocument(uuid: string, options: BuildOptions): Promise<Data | null> {
    try {
        const doc = data(await options.resolve(uuid));
        return allowed(doc, options.user) ? doc : null;
    } catch (error) {
        options.onError(error);
        return null;
    }
}

async function journalRows(uuid: string, name: string, options: BuildOptions): Promise<{ rows: PrintRow[]; warnings: number }> {
    const doc = await linkedDocument(uuid, options);
    const missing = () => ({ rows: [{ name, details: [options.localize("sr3e.print.unavailable")] }], warnings: 1 });
    if (!doc) return missing();
    const pages = doc.documentName === "JournalEntryPage" ? [doc] : list(doc.pages);
    if (!pages.length) return { rows: [{ name, details: [options.localize("sr3e.print.emptyJournal")] }], warnings: 0 };
    const rows: PrintRow[] = [];
    let warnings = 0;
    for (const value of pages) {
        const page = data(value);
        if (!allowed(page, options.user)) {
            rows.push({ name, details: [options.localize("sr3e.print.unavailable")] });
            warnings++;
            continue;
        }
        const pageName = [name, text(page.name)].filter(Boolean).join(" — ");
        if (page.type !== "text") {
            rows.push({ name: pageName, details: [options.localize("sr3e.print.nonText")] });
            warnings++;
            continue;
        }
        rows.push({ name: pageName, details: [options.htmlToText(text(data(page.text).content))] });
    }
    return { rows, warnings };
}

export async function buildCharacterPrint(actor: unknown, options: BuildOptions): Promise<PrintSheet> {
    const doc = data(actor);
    const system = data(doc.system);
    const profile = data(system.profile);
    const attributes = data(system.attributes);
    const items = list(doc.items);
    const l = options.localize;
    const sections: PrintSection[] = [];
    let warnings = 0;
    const onInvalid = (error: Error) => {
        warnings++;
        options.onError(error);
    };
    const formatDetails = (value: unknown) => details(value, l, "", undefined, onInvalid);
    const add = (title: string, rows: PrintRow[]) => {
        if (rows.length) sections.push({ title, rows });
    };
    const profileFields = Object.fromEntries(entries(profile).filter(([key]) => key !== "connections" && key !== "metaType"));
    const metatype = items.find(item => data(item).type === "metatype");
    const metatypeName = text(data(metatype).name) || text(profile.metaType);
    add(l("sr3e.print.profile"), [
        { name: text(doc.name), details: formatDetails(profileFields) },
        ...(metatypeName ? [{ name: l("sr3e.profile.metaType"), details: [metatypeName] }] : []),
    ]);

    const initiative = resolveInitiativeFormula({
        items: items.map(itemForFormula),
        system: { attributes: {
            initiative: statForFormula(attributes.initiative),
            reaction: statForFormula(attributes.reaction),
            intelligence: statForFormula(attributes.intelligence),
        } },
    });
    const attrRows = entries(attributes)
        .filter(([key, value]) => key !== "initiative" && (typeof value !== "boolean" || value))
        .flatMap(([key, value]) => {
            const stat = data(value);
            if (typeof stat.value !== "number") return [{ name: label(key, l), details: formatDetails({ [key]: value }) }];
            const extras = Object.fromEntries(entries(value).filter(([field]) => field !== "value" && field !== "mod" && !(key === "essence" && field === "bioIndex")));
            const modifier = number(stat.mod);
            const display = `${total(value)}${modifier ? ` (${stat.value} ${modifier > 0 ? "+" : ""}${modifier})` : ""}`;
            const row = { name: label(key, l), details: [display, ...formatDetails(extras)] };
            const bioIndex = data(attributes.essence).bioIndex;
            if (key !== "essence" || bioIndex == null) return [row];
            return [row, { name: label("bioIndex", l), details: [String(total(bioIndex))] }];
        });
    attrRows.push({ name: label("initiative", l), details: [`${initiative.dice}D6 + ${initiative.base}`] });
    add(l("sr3e.print.attributes"), attrRows);

    const karma = data(system.karma);
    const burned = resolveBurnedKarma({
        lifetimeKarma: number(karma.lifetimeKarma),
        karmaPoolCeiling: number(karma.karmaPoolCeiling),
        burnedKarma: typeof karma.burnedKarma === "number" ? karma.burnedKarma : null,
    }, getMetatypeKarmaFactor({ items: items.map(itemForFormula) }));
    const armor = computeEffectiveArmor({
        items: { contents: items.map((item) => {
            const doc = data(item);
            const sr3e = data(data(doc.flags).sr3e);
            return { type: text(doc.type), system: data(doc.system), flags: { sr3e } };
        }) },
    }, {
        power: 0, damageType: "", levelDelta: 0, attackTNAdd: 0, resistTNAdd: 0,
        armorUse: "ballistic", armorMult: { ballistic: 1, impact: 1 }, notes: [],
    });
    const transactions = items.filter((item) => data(item).type === "transaction").map(data);
    const finances = economyTotals(transactionRows(transactions));
    add(l("sr3e.print.general"), [
        { name: l("sr3e.print.movement"), details: formatDetails(system.movement) },
        { name: l("sr3e.print.armor"), details: [`${l("sr3e.print.ballistic")}: ${armor.ballisticBase}`, `${l("sr3e.print.impact")}: ${armor.impactBase}`] },
        { name: "Karma", details: formatDetails({ ...Object.fromEntries(entries(karma)), burnedKarma: burned }) },
        { name: l("sr3e.print.health"), details: formatDetails(system.health) },
        { name: l("sr3e.print.creature"), details: formatDetails(system.creature) },
        ...(transactions.length ? [{
            name: l("sr3e.print.finances"),
            details: Object.entries(finances).map(([key, value]) => `${label(key, l)}: ${formatNuyen(value)}`),
        }] : []),
    ].filter(row => row.details.length));

    const getFlag = doc.getFlag;
    const defense = readMagicDefense({
        getFlag: typeof getFlag === "function" ? (scope, key) => getFlag.call(actor, scope, key) : undefined,
    });
    const poolRows = entries(system.dicePools).map(([key, value]) => {
        const pool = data(value);
        const max = total(value);
        const available = key === "spell"
            ? availablePoolAfterDefense(max, pool.spent, key, defense, options.combatActive)
            : availablePoolDice(max, pool.spent, options.combatActive);
        return { name: label(key, l), details: [`${available} / ${max}`] };
    });
    add(l("sr3e.print.pools"), poolRows);
    const connections = list(profile.connections);
    add(l("sr3e.print.connections"), connections.map((connection) => {
        const entry = data(connection);
        return { name: text(entry.name), details: [String(number(entry.connection))] };
    }));

    let firstSkills = true;
    for (const skillType of ["active", "knowledge", "language"]) {
        const selected = items.filter(item => {
            const doc = data(item);
            return doc.type === "skill" && (text(data(doc.system).skillType) || "active") === skillType;
        });
        for (const section of groupItems(selected, l, onInvalid, items)) {
            sections.push({ ...section, title: l(`sr3e.print.${skillType}Skills`), pageBreakBefore: firstSkills });
            firstSkills = false;
        }
    }
    const excluded = new Set(["skill", "metatype", "cyberdeck", "matrixprogram"]);
    const magicTypes = new Set(["magic", "spell", "adeptpower", "metamagic", "metamagical_technique", "creaturepower"]);
    sections.push(...groupItems(items.filter(item => !excluded.has(text(data(item).type)) && !magicTypes.has(text(data(item).type))), l, onInvalid, items));
    sections.push(...cyberdeckSections(items, l));
    sections.push(...groupItems(items.filter(item => magicTypes.has(text(data(item).type))), l, onInvalid, items));
    const effects = effectsSection(list(doc.effects), l, onInvalid);
    if (effects) sections.push(effects);

    const journals: PrintRow[] = [];
    const journalRefs = [{ uuid: text(system.journalEntryUuid), name: text(doc.name) }];
    for (const ref of journalRefs) {
        if (!ref.uuid) continue;
        const result = await journalRows(ref.uuid, ref.name, options);
        journals.push(...result.rows);
        warnings += result.warnings;
    }
    add(l("sr3e.print.journals"), journals);

    for (const entryValue of list(system.garage)) {
        const entry = data(entryValue);
        const vehicle = await linkedDocument(text(entry.uuid), options);
        if (!vehicle || vehicle.documentName !== "Actor" || vehicle.type !== "mechanical") {
            add(l("sr3e.print.vehicles"), [{ name: l("sr3e.print.vehicle"), details: [l("sr3e.print.unavailable")] }]);
            warnings++;
            continue;
        }
        const rig = items.find((item) => data(item).id === entry.vcrId);
        add(l("sr3e.print.vehicles"), [{
            name: text(vehicle.name),
            details: [
                ...formatDetails(entry),
                ...(rig ? [`${label("vehiclecontrolrig", l)}: ${text(data(rig).name)}`] : []),
                ...formatDetails(vehicle.system),
            ],
        }]);
        for (const section of groupItems(list(vehicle.items), l, onInvalid)) {
            sections.push({ ...section, title: `${text(vehicle.name)} — ${section.title}` });
        }
        const vehicleEffects = effectsSection(list(vehicle.effects), l, onInvalid);
        if (vehicleEffects) sections.push({ ...vehicleEffects, title: `${text(vehicle.name)} — ${vehicleEffects.title}` });
    }
    return { title: text(doc.name), sections, warnings };
}
