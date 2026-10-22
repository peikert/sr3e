export type ItemProvenance =
    | { kind: "free"; validation: "unverified" | "validated"; libraryUuid?: string }
    | { kind: "compendium"; validation: "unverified" | "validated"; sourceUuid: string }
    | { kind: "existing"; validation: "unknown" | "unverified" | "validated" };

type ItemLike = {
    type?: string;
    name?: string;
    flags?: {
        core?: { sourceId?: string };
        sr3e?: {
            provenance?: {
                kind?: string;
                validation?: string;
                sourceUuid?: string;
                libraryUuid?: string;
            };
        };
    };
};

export function itemProvenance(item: ItemLike): ItemProvenance {
    const provenance = item.flags?.sr3e?.provenance;
    if (provenance?.kind === "free") {
        return {
            kind: "free",
            validation: provenance.validation === "validated" ? "validated" : "unverified",
            ...(provenance.libraryUuid ? { libraryUuid: provenance.libraryUuid } : {}),
        };
    }

    const sourceUuid = provenance?.sourceUuid ?? item.flags?.core?.sourceId;
    if (provenance?.kind === "compendium" || sourceUuid?.startsWith("Compendium.")) {
        return {
            kind: "compendium",
            validation: provenance?.validation === "validated" ? "validated" : "unverified",
            sourceUuid: sourceUuid ?? "",
        };
    }

    if (provenance?.validation === "validated" || provenance?.validation === "unverified") {
        return { kind: "existing", validation: provenance.validation };
    }
    return { kind: "existing", validation: "unknown" };
}

export async function setItemValidation(item: Item, validation: "unverified" | "validated"): Promise<void> {
    if (validation === "validated") {
        await validateItemToLibrary(item);
        return;
    }
    await item.update({ "flags.sr3e.provenance.validation": validation });
}

export function itemLibraryFolderName(item: { type?: string; system?: unknown }): string {
    if (item.type === "skill") {
        const skillType = (item.system as { skillType?: string } | undefined)?.skillType;
        if (skillType === "knowledge" || skillType === "language") return skillType;
        return "skill";
    }
    return item.type ?? "item";
}

export async function validateItemToLibrary(item: Item): Promise<Item> {
    const isGM = (game.user as unknown as { isGM?: boolean } | undefined)?.isGM ?? false;
    if (!isGM) throw new Error("Only a GM can validate Items.");

    const folderName = itemLibraryFolderName(item);
    let folder = game.folders.contents.find((candidate: Folder) => {
        const folderData = candidate as unknown as { type?: string; name?: string };
        return folderData.type === "Item" && folderData.name?.toLowerCase() === folderName.toLowerCase();
    });
    if (!folder) {
        const folderDocumentClass = Folder as unknown as {
            create(data: { name: string; type: string }): Promise<Folder | null>;
        };
        folder = await folderDocumentClass.create({ name: folderName, type: "Item" });
    }
    if (!folder) throw new Error(`Could not create the ${folderName} Item folder.`);

    const existing = game.items.contents.find((candidate: Item) =>
        candidate.type === item.type
        && itemLibraryFolderName(candidate) === folderName
        && normalizedItemName(candidate.name ?? "") === normalizedItemName(item.name ?? ""),
    );
    let libraryItem = existing;

    if (libraryItem) {
        await libraryItem.update({
            folder: folder.id,
            "flags.sr3e.provenance.validation": "validated",
        });
    } else if (item.parent instanceof Actor) {
        const data = item.toObject();
        delete data._id;
        data.folder = folder.id;
        foundry.utils.setProperty(data, "flags.sr3e.provenance.kind", "free");
        foundry.utils.setProperty(data, "flags.sr3e.provenance.validation", "validated");
        libraryItem = await Item.create(data);
    } else {
        libraryItem = item;
        await item.update({
            folder: folder.id,
            "flags.sr3e.provenance.validation": "validated",
        });
    }

    if (!libraryItem) throw new Error(`Could not add "${item.name ?? "Item"}" to the Item library.`);
    if (item.parent instanceof Actor) {
        await item.update({
            "flags.sr3e.provenance.kind": "free",
            "flags.sr3e.provenance.validation": "validated",
            "flags.sr3e.provenance.libraryUuid": libraryItem.uuid,
        });
    }
    return libraryItem;
}

export function normalizedItemName(name: string): string {
    return name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function findActorItemDuplicate<T extends { type?: string; name?: string }>(
    items: Iterable<T>,
    type: string,
    name: string,
): T | undefined {
    const normalizedName = normalizedItemName(name);
    if (!normalizedName) return undefined;
    return Array.from(items).find((item) =>
        item.type === type && normalizedItemName(item.name ?? "") === normalizedName
    );
}

export function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (character) => {
        switch (character) {
            case "&": return "&amp;";
            case "<": return "&lt;";
            case ">": return "&gt;";
            case '"': return "&quot;";
            case "'": return "&#39;";
            default: return character;
        }
    });
}

export async function createFreeActorItem(
    actor: Actor,
    type: string,
    name: string,
    system: Record<string, unknown> = {},
): Promise<Item | null> {
    const duplicate = findActorItemDuplicate(actor.items.contents, type, name);

    if (duplicate) {
        const duplicateMessage = `Possible duplicate ${type}: "${duplicate.name ?? ""}".`;
        ui.notifications.warn(duplicateMessage);
        const confirmed = await foundry.applications.api.DialogV2.confirm({
            window: { title: "Possible duplicate" },
            content: `<p>An item of this type and name already exists: <strong>${escapeHtml(duplicate.name ?? "")}</strong>.</p><p>Create another anyway?</p>`,
            yes: { label: "Create another", default: true },
            no: { label: "Cancel" },
            modal: true,
            rejectClose: false,
        });
        if (!confirmed) return null;
    }

    const [item] = await actor.createEmbeddedDocuments("Item", [{
        name,
        type,
        system,
        flags: {
            sr3e: {
                provenance: {
                    kind: "free",
                    validation: "unverified",
                },
            },
        },
    }]);
    if (!item) return null;
    await item.sheet?.render(true);
    return item;
}
