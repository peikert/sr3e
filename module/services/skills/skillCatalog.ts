const SKILL_CATALOG_FLAG = "skillCatalog";
const SKILL_CATALOG_FOLDER = "Skill Catalog";
const SKILL_TYPES = ["active", "knowledge", "language"] as const;

export type SkillCategory = typeof SKILL_TYPES[number];

type SkillData = {
    name?: string;
    type?: string;
    uuid?: string;
    id?: string;
    parent?: unknown;
    system?: Record<string, any>;
    flags?: Record<string, any>;
    toObject?: () => Record<string, any>;
    getFlag?: (scope: string, key: string) => unknown;
};

function skillType(skill: SkillData): SkillCategory | null {
    const type = skill.system?.skillType;
    return SKILL_TYPES.includes(type) ? type : null;
}

function skillSubData(skill: SkillData): Record<string, any> {
    const type = skillType(skill);
    return type ? skill.system?.[`${type}Skill`] ?? {} : {};
}

function skillDefinitionSignature(skill: SkillData): string {
    const type = skillType(skill);
    const subData = skillSubData(skill);
    return JSON.stringify({
        name: (skill.name ?? "").trim().toLowerCase(),
        type,
        description: skill.system?.description ?? "",
        linkedAttribute: subData.linkedAttribute ?? "",
        associatedDicePool: subData.associatedDicePool ?? "",
        specializationOptions: skill.system?.specializationOptions ?? [],
    });
}

export function isSkillCatalogEntry(skill: SkillData): boolean {
    if (skill.parent) return false;
    return skill.getFlag?.("sr3e", `${SKILL_CATALOG_FLAG}.definition`) === true
        || skill.flags?.sr3e?.[SKILL_CATALOG_FLAG]?.definition === true;
}

export function skillCatalogUuid(skill: SkillData): string | null {
    const value = skill.getFlag?.("sr3e", `${SKILL_CATALOG_FLAG}.uuid`)
        ?? skill.flags?.sr3e?.[SKILL_CATALOG_FLAG]?.uuid;
    return typeof value === "string" && value.length > 0 ? value : null;
}

export function findMatchingCatalogSkill<T extends SkillData>(
    catalog: Iterable<T>,
    actorSkill: SkillData,
): T | undefined {
    const signature = skillDefinitionSignature(actorSkill);
    return Array.from(catalog).find((candidate) =>
        isSkillCatalogEntry(candidate) && skillDefinitionSignature(candidate) === signature
    );
}

function resetPersonalSkillData(skill: SkillData): void {
    const type = skillType(skill);
    if (!type || !skill.system) return;
    const data = skill.system[`${type}Skill`];
    if (!data) return;
    data.value = 0;
    data.specializations = [];
    if (type === "language" && data.readwrite) {
        data.readwrite.value = 0;
        data.readwrite.purchasedValue = null;
        data.readwrite.creationPurchases = [];
    }
}

export function buildSkillCatalogSource(
    actorSkill: { toObject: () => Record<string, any> },
): Record<string, any> {
    const source = actorSkill.toObject() as Record<string, any>;
    delete source._id;
    delete source.folder;
    delete source.ownership;
    source.flags = {
        sr3e: {
            [SKILL_CATALOG_FLAG]: {
                definition: true,
            },
        },
    };
    resetPersonalSkillData(source as SkillData);
    return source;
}

type SkillCatalogFolder = Folder & { id: string };

export async function ensureSkillCatalogFolder(): Promise<SkillCatalogFolder> {
    const existing = (game.folders.contents as Folder[]).find((folder) =>
        (folder as unknown as { type?: string; name?: string }).type === "Item"
        && (folder as unknown as { name?: string }).name === SKILL_CATALOG_FOLDER
    );
    if (existing) return existing as SkillCatalogFolder;

    const folderClass = Folder as unknown as {
        create(data: { name: string; type: string }): Promise<SkillCatalogFolder | null>;
    };
    const created = await folderClass.create({ name: SKILL_CATALOG_FOLDER, type: "Item" });
    if (!created) throw new Error(`Could not create the "${SKILL_CATALOG_FOLDER}" folder.`);
    return created;
}

const SUBFOLDER_NAMES: Record<SkillCategory, string> = {
    active: "Active",
    knowledge: "Knowledge",
    language: "Language",
};

export async function ensureSkillCatalogSubfolder(category: SkillCategory): Promise<SkillCatalogFolder> {
    const root = await ensureSkillCatalogFolder();
    const name = SUBFOLDER_NAMES[category];
    const existing = (game.folders.contents as Folder[]).find((folder) => {
        const candidate = folder as unknown as { type?: string; name?: string; folder?: { id?: string } | string | null };
        const parentId = typeof candidate.folder === "string" ? candidate.folder : candidate.folder?.id;
        return candidate.type === "Item" && candidate.name === name && parentId === root.id;
    });
    if (existing) return existing as SkillCatalogFolder;

    const folderClass = Folder as unknown as {
        create(data: { name: string; type: string; folder: string }): Promise<SkillCatalogFolder | null>;
    };
    const created = await folderClass.create({ name, type: "Item", folder: root.id });
    if (!created) throw new Error(`Could not create the "${name}" skill catalog folder.`);
    return created;
}

export async function organizeSkillCatalogFolders(): Promise<void> {
    if (!isCurrentUserGM()) return;
    for (const item of listSkillCatalogEntries()) {
        const category = skillType(item);
        if (!category) continue;
        const target = await ensureSkillCatalogSubfolder(category);
        const currentId = (item as unknown as { folder?: { id?: string } | string | null }).folder;
        const current = typeof currentId === "string" ? currentId : currentId?.id;
        if (current !== target.id) await item.update({ folder: target.id });
    }
}

export function listSkillCatalogEntries(): Item[] {
    return (game.items.contents as Item[]).filter((item) => item.type === "skill" && isSkillCatalogEntry(item));
}

export function getSkillCatalogReferences(catalog: Item): Array<{ actor: Actor; skills: Item[] }> {
    return (game.actors.contents as Actor[]).flatMap((actor) => {
        const skills = (actor.items.contents as Item[]).filter((skill) =>
            skill.type === "skill" && skillCatalogUuid(skill) === catalog.uuid
        );
        return skills.length > 0 ? [{ actor, skills }] : [];
    });
}

export async function deleteSkillCatalogEntry(catalog: Item): Promise<void> {
    if (!isCurrentUserGM()) throw new Error("Only a GM can delete entries from the global skill catalog.");

    for (const { actor, skills } of getSkillCatalogReferences(catalog)) {
        await actor.deleteEmbeddedDocuments("Item", skills.map((skill) => skill.id));
    }
    await catalog.delete();
}

export function isSkillCatalogNameTaken(
    name: string,
    category: SkillCategory,
    exceptUuid?: string,
): boolean {
    return hasSkillCatalogNameConflict(listSkillCatalogEntries(), name, category, exceptUuid);
}

export function hasSkillCatalogNameConflict(
    entries: Iterable<SkillData>,
    name: string,
    category: SkillCategory,
    exceptUuid?: string,
): boolean {
    const normalizedName = name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    if (!normalizedName) return false;
    return Array.from(entries).some((item) =>
        item.uuid !== exceptUuid
        && skillType(item) === category
        && (item.name ?? "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") === normalizedName
    );
}

export async function createSkillCatalogEntry(
    name: string,
    category: SkillCategory,
): Promise<Item> {
    if (!isCurrentUserGM()) throw new Error("Only a GM can create skill catalog entries.");
    if (isSkillCatalogNameTaken(name, category)) {
        throw new Error(`A ${category} skill named "${name}" already exists.`);
    }
    const folder = await ensureSkillCatalogSubfolder(category);
    const item = await Item.create({
        name,
        type: "skill",
        folder: folder.id,
        system: { skillType: category, description: "", specializationOptions: [] },
        flags: {
            sr3e: {
                [SKILL_CATALOG_FLAG]: { definition: true },
            },
        },
    });
    if (!item) throw new Error(`Could not create the "${name}" skill catalog entry.`);
    return item;
}

function skillDefinitionChanges(catalog: Item): Record<string, unknown> {
    const category = skillType(catalog);
    if (!category) throw new Error(`Invalid skill type on catalog entry "${catalog.name}".`);
    const changes: Record<string, unknown> = {
        name: catalog.name,
        "system.skillType": category,
        "system.description": catalog.system.description ?? "",
        "system.specializationOptions": catalog.system.specializationOptions ?? [],
    };
    const subData = skillSubData(catalog);
    changes[`system.${category}Skill.linkedAttribute`] = subData.linkedAttribute ?? "";
    if (category === "active") {
        changes["system.activeSkill.associatedDicePool"] = subData.associatedDicePool ?? "";
        changes["system.activeSkill.skillGroup"] = subData.skillGroup ?? "";
    }
    return changes;
}

export async function synchronizeCatalogSkill(catalog: Item): Promise<void> {
    if (!isSkillCatalogEntry(catalog)) return;
    const changes = skillDefinitionChanges(catalog);
    const nextCategory = skillType(catalog);
    const jobs: Promise<unknown>[] = [];
    for (const actor of game.actors.contents as Actor[]) {
        for (const skill of actor.items.contents) {
            if (skill.type === "skill" && skillCatalogUuid(skill) === catalog.uuid) {
                const previousCategory = skillType(skill);
                const personalData = skillSubData(skill);
                const personalChanges: Record<string, unknown> = {};
                if (previousCategory !== nextCategory && nextCategory) {
                    personalChanges[`system.${nextCategory}Skill.value`] = personalData.value ?? 0;
                    personalChanges[`system.${nextCategory}Skill.specializations`] = personalData.specializations ?? [];
                    if (nextCategory === "language") {
                        personalChanges["system.languageSkill.readwrite.value"] =
                            (skill.system as Record<string, any>).languageSkill?.readwrite?.value ?? 0;
                    }
                }
                jobs.push(skill.update({ ...changes, ...personalChanges }));
            }
        }
    }
    await Promise.all(jobs);
}

export async function migrateActorSkillsToCatalog(): Promise<void> {
    if (!isCurrentUserGM()) return;

    const catalog = listSkillCatalogEntries();
    const conflictingNames = new Set<string>();
    for (const actor of game.actors.contents as Actor[]) {
        for (const skill of actor.items.contents) {
            if (skill.type !== "skill" || skillCatalogUuid(skill) || !skillType(skill)) continue;

            let definition = findMatchingCatalogSkill(catalog, skill);
            if (!definition) {
                const hasNameConflict = catalog.some((candidate) =>
                    skillType(candidate) === skillType(skill)
                    && (candidate.name ?? "").trim().toLowerCase()
                        === (skill.name ?? "").trim().toLowerCase()
                );
                if (hasNameConflict) conflictingNames.add(skill.name ?? "");
                const source = buildSkillCatalogSource(skill);
                source.folder = (await ensureSkillCatalogSubfolder(skillType(skill)!)).id;
                definition = await Item.create(source) ?? undefined;
                if (!definition) throw new Error(`Could not migrate "${skill.name}" to the skill catalog.`);
                catalog.push(definition);
            }
            await skill.update({
                [`flags.sr3e.${SKILL_CATALOG_FLAG}.uuid`]: definition.uuid,
                ...(skillType(definition) === "active"
                    ? { "system.activeSkill.skillGroup": skillSubData(definition).skillGroup ?? "" }
                    : {}),
            });
        }
    }
    await organizeSkillCatalogFolders();
    if (conflictingNames.size > 0) {
        const names = [...conflictingNames].join(", ");
        console.warn(`SR3E | Skill catalog kept differing definitions separate: ${names}`);
        ui.notifications.warn("Some same-name skills had different definitions. They were kept separate; see the console to review them.");
    }
}

export function registerSkillCatalogHooks(): void {
    Hooks.on("preCreateItem", (_item: Item, data: Record<string, any>) => {
        if (data.type !== "skill" || data.flags?.sr3e?.[SKILL_CATALOG_FLAG]?.definition !== true) return;
        const name = String(data.name ?? "");
        const category = data.system?.skillType as SkillCategory;
        if (!isSkillCatalogNameTaken(name, category)) return;
        ui.notifications.warn(`A ${category} skill named "${name}" already exists in the catalog.`);
        return false;
    });

    Hooks.on("preUpdateItem", (item: Item) => {
        if (isSkillCatalogEntry(item) && !isCurrentUserGM()) {
            ui.notifications.warn("Only a GM can edit the global skill catalog.");
            return false;
        }
    });

    Hooks.on("preUpdateItem", (item: Item, changes: Record<string, any>) => {
        if (!isSkillCatalogEntry(item)) return;
        const name = String(changes.name ?? item.name ?? "");
        const category = (changes.system?.skillType ?? item.system.skillType) as SkillCategory;
        if (!isSkillCatalogNameTaken(name, category, item.uuid)) return;
        ui.notifications.warn(`A ${category} skill named "${name}" already exists in the catalog.`);
        return false;
    });

    Hooks.on("preDeleteItem", (item: Item) => {
        if (!isSkillCatalogEntry(item)) return;
        if (!isCurrentUserGM()) {
            ui.notifications.warn("Only a GM can delete entries from the global skill catalog.");
            return false;
        }
        const hasReferences = getSkillCatalogReferences(item).length > 0;
        if (!hasReferences) return;
        ui.notifications.warn("This skill is used by characters. Remove it from their sheets before deleting it.");
        return false;
    });

    Hooks.on("updateItem", async (item: Item, changes: Record<string, any>) => {
        if (isCurrentUserGM() && isSkillCatalogEntry(item)) {
            await synchronizeCatalogSkill(item);
            if (changes?.system?.skillType !== undefined) await organizeSkillCatalogFolders();
        }
    });
}

function isCurrentUserGM(): boolean {
    return (game.user as unknown as { isGM?: boolean } | undefined)?.isGM ?? false;
}
