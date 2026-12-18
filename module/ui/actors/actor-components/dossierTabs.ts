export const DOSSIER_TAB_FLAG = "dossierTab";

import { isMetamagicItem } from "../../../services/spells/metamagic";

export const dossierTabs = [
	"active",
	"knowledge",
	"language",
	"grimoire",
	"inventory",
	"gadgets",
	"garage",
	"matrix",
	"augmentations",
	"effects",
	"ratsrace",
] as const;

export type DossierTab = (typeof dossierTabs)[number];

const inventoryItemTypes = new Set([
	"ammunition",
	"weapon",
	"wearable",
	"vehiclecontrolrig",
	"focus",
]);

export function isDossierTab(tab: unknown): tab is DossierTab {
	return typeof tab === "string" && dossierTabs.includes(tab as DossierTab);
}

export function dossierTabForItem(item: Item): DossierTab | null {
	if (item.type === "skill") return skillTab(item);
	if (item.type === "spell" || item.type === "adeptpower" || isMetamagicItem(item)) return "grimoire";
	if (item.type === "transaction") return "ratsrace";
	if (item.type === "cyberdeck" || item.type === "matrixprogram") return "matrix";
	if (item.type === "augmentation") return "augmentations";
	if (item.type === "gadget" || item.type === "medical") return "gadgets";
	if (inventoryItemTypes.has(item.type)) return "inventory";
	return null;
}

export function canShowGrimoireTab(magicValue: number, isBurnedOut: boolean): boolean {
	return magicValue > 0 && !isBurnedOut;
}

export const SHOWN_DOSSIER_TABS_FLAG = "shownDossierTabs";

export const hideableDossierTabs = ["grimoire", "augmentations"] as const satisfies readonly DossierTab[];

export function isHideableDossierTab(tab: unknown): boolean {
	return hideableDossierTabs.includes(tab as (typeof hideableDossierTabs)[number]);
}

// Hideable tabs are hidden unless the character explicitly shows them.
export function isDossierTabShown(tab: DossierTab, shownTabs: readonly string[] | null | undefined): boolean {
	return !isHideableDossierTab(tab) || (shownTabs ?? []).includes(tab);
}

export function toggleShownDossierTab(shownTabs: readonly string[] | null | undefined, tab: DossierTab, shown: boolean): string[] {
	const rest = (shownTabs ?? []).filter((entry) => entry !== tab);
	return shown ? [...rest, tab] : rest;
}

export async function persistDossierTab(actor: Actor, tab: DossierTab): Promise<void> {
	await actor.update({ [`flags.sr3e.${DOSSIER_TAB_FLAG}`]: tab }, { render: false });
}

function skillTab(item: Item): DossierTab {
	const skillType = String((item.system as Record<string, unknown>)?.skillType ?? "active");
	if (skillType === "knowledge" || skillType === "language") return skillType;
	return "active";
}
