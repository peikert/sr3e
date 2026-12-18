import { hooks } from "../../types/configuration-keys";

export type EssenceCostItem = {
	id?: string;
	uuid?: string;
	type?: string;
	img?: string;
	parent?: unknown;
	system?: { essenceCost?: number; category?: string };
	effects: {
		contents: {
			flags?: { sr3e?: Record<string, unknown> };
			changes?: { key: string; type?: string; value: unknown; priority?: number }[];
			update?: (data: Record<string, unknown>) => Promise<unknown>;
		}[];
	};
	createEmbeddedDocuments: (documentName: string, data: Record<string, unknown>[], options?: Record<string, unknown>) => Promise<unknown>;
};

// Bakes permanent Essence and Bio-Index deductions onto the owning character
// when an augmentation or installed hardware item is embedded on one.
export function registerItemEssenceEffectHook(
	itemType: string,
	flagKey: string,
	labelToken: string,
	fallbackImg: string,
	getChangeKeys: (document: EssenceCostItem) => string[] = () => [
		"system.attributes.essence.mod",
		"system.attributes.essence.bioIndex.mod",
	],
): void {
	const inFlight = new Set<string>();
	const essenceChangeKeys = new Set([
		"system.attributes.essence.mod",
		"system.attributes.essence.bioIndex",
		"system.attributes.essence.bioIndex.mod",
	]);

	Hooks.once("ready", async () => {
		if ((game.user as any)?.isGM !== true) return;

		for (const actor of game.actors.contents) {
			for (const item of actor.items.contents) {
				if (item.type !== itemType) continue;
				const essenceItem = item as unknown as EssenceCostItem;
				const effect = essenceItem.effects.contents.find((entry) => entry.flags?.sr3e?.[flagKey]);
				if (!effect?.changes || !effect.update) continue;

				const essenceCost = Number(essenceItem.system?.essenceCost ?? 0);
				const expectedChanges = getChangeKeys(essenceItem).map((key) => ({
					key,
					type: "add",
					value: String(-essenceCost),
					priority: 20,
				}));
				const existingEssenceChanges = effect.changes.filter((change) => essenceChangeKeys.has(change.key));
				const alreadyCurrent =
					existingEssenceChanges.length === expectedChanges.length &&
					expectedChanges.every((expected) => existingEssenceChanges.some((change) =>
						change.key === expected.key &&
						change.type === expected.type &&
						String(change.value) === expected.value &&
						(change.priority ?? 20) === expected.priority
					));
				if (alreadyCurrent) continue;

				const retainedChanges = effect.changes.filter((change) => !essenceChangeKeys.has(change.key));
				try {
					await effect.update({ changes: [...retainedChanges, ...expectedChanges] });
				} catch (error) {
					console.error(`SR3E | Could not recalculate Essence for "${item.name}" on "${actor.name}"`, error);
					ui.notifications.error(`Could not recalculate Essence for "${item.name}". See the console for details.`);
				}
			}
		}
	});

	Hooks.on(hooks.createItem, async (document: EssenceCostItem, options: { temporary?: boolean }, userId: string) => {
		if (document.type !== itemType) return;
		// A bare item created in the sidebar has no parent actor yet — its
		// essenceCost is still at its schema default at that instant, since the
		// user hasn't had a chance to configure it. Only bake the effect in once
		// the item is actually embedded on an actor (dropped onto a character),
		// by which point it's been configured.
		if (!(document.parent instanceof Actor)) return;
		// createItem fires on every connected client, plus once for the
		// client-side predicted document before server confirmation — only the
		// initiating client, on the confirmed document, should apply the side
		// effect. inFlight closes the same-client async race between the
		// existing-effect check and the (awaited) write.
		if (options?.temporary) return;
		if ((game.user as any)?.id !== userId) return;
		if (document.effects.contents.some((e) => e.flags?.sr3e?.[flagKey])) return;

		const key = document.uuid ?? document.id ?? "unknown";
		if (inFlight.has(key)) return;
		inFlight.add(key);

		const essenceCost = Number(document.system?.essenceCost ?? 0);

		await document.createEmbeddedDocuments("ActiveEffect", [
			{
				// A pre-assigned _id lets Foundry's client-side prediction
				// reconcile the optimistic and server-confirmed copies of this
				// document into one — without it, both survive and the item ends
				// up with two effects from a single creation call.
				_id: foundry.utils.randomID(),
				name: localize(labelToken),
				img: document.img ?? fallbackImg,
				changes: getChangeKeys(document).map((key) => ({
					key,
					type: "add",
					value: String(-essenceCost),
					priority: 20,
				})),
				duration: {},
				disabled: false,
				transfer: true,
				flags: { sr3e: { target: "character", [flagKey]: true } },
			},
		], { render: false });
	});
}
