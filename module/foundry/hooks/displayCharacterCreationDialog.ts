/**
 * Hook handler for createActor - intercepts character creation entirely.
 * Shows dialog BEFORE creating the actor, then creates it only on submit.
 */

import { CharacterCreationApp } from "../../sheets/actors/CharacterCreationApp";
import { CharacterCreationService } from "../../services/character-creation/CharacterCreationService";
import { configkeys } from "../../../types/configuration-keys";
import { FLAGS } from "../../constants/flags";
import type SR3EActor from "../../documents/SR3EActor";

/**
 * Storage for pending character creation data
 */
interface PendingCreation {
	data: any;
	options: object;
	userId: string;
}

type MaybeRecord = Record<string, unknown> | null | undefined;

const pendingCreations = new Map<string, PendingCreation>();

/**
 * Reference to the native "Create Actor" DialogV2 instance while it's open, so
 * preCreateCharacterActor can force it closed the moment it intercepts creation.
 */
let nativeCreateDialog: { close: (options?: object) => Promise<unknown> } | null = null;
let awaitingNativeCreateDialog = false;

/**
 * Foundry's native "Create Actor" dialog awaits Actor.create() and then calls
 * `document.sheet.render()` on the result inside its own button callback, which
 * runs in a try/catch that skips the dialog's own close() call when it throws.
 * Our preCreateActor hook blocks creation (returns false) so it can show
 * CharacterCreationApp first, which leaves `document` undefined, makes Foundry's
 * callback throw, and leaves the native dialog stuck open. We close it ourselves
 * (see closeNativeCreateDialog) and swallow the resulting error here, since the
 * actor is still created correctly afterward through showCharacterCreationDialog.
 */
export function patchActorCreateDialog(): void {
	const originalCreateDialog = Actor.createDialog;

	Hooks.on("renderDialogV2", (app: unknown) => {
		if (awaitingNativeCreateDialog) {
			nativeCreateDialog = app as { close: (options?: object) => Promise<unknown> };
		}
	});

	Actor.createDialog = async function (this: unknown, ...args: unknown[]) {
		awaitingNativeCreateDialog = true;
		try {
			return await (originalCreateDialog as (...a: unknown[]) => Promise<unknown>).apply(this, args);
		} catch (error) {
			if (error instanceof TypeError && /sheet/.test(error.message)) {
				return null;
			}
			throw error;
		} finally {
			awaitingNativeCreateDialog = false;
			nativeCreateDialog = null;
		}
	} as typeof Actor.createDialog;
}

/**
 * Force-closes the native "Create Actor" dialog if it's currently open. Called
 * as soon as we intercept character creation so the dialog doesn't linger
 * behind CharacterCreationApp.
 */
function closeNativeCreateDialog(): void {
	nativeCreateDialog?.close({ force: true })?.catch(() => {});
}

function readNestedRecord(value: MaybeRecord, key: string): Record<string, unknown> {
	const nested = value?.[key];
	return typeof nested === "object" && nested !== null ? nested as Record<string, unknown> : {};
}

function readString(value: unknown): string {
	return typeof value === "string" ? value : "";
}

function isCompendiumCreationContext(
	actor: unknown,
	data: MaybeRecord,
	options: MaybeRecord,
): boolean {
	const actorRecord = (typeof actor === "object" && actor !== null ? actor : {}) as Record<string, unknown>;
	const dataRecord = (data ?? {}) as Record<string, unknown>;
	const optionRecord = (options ?? {}) as Record<string, unknown>;

	const coreFlags = readNestedRecord(readNestedRecord(dataRecord, "flags"), "core");
	const sourceId = readString(dataRecord.sourceId) || readString(coreFlags.sourceId);
	const actorUuid = readString(actorRecord.uuid);

	if (sourceId.startsWith("Compendium.")) return true;
	if (actorUuid.startsWith("Compendium.")) return true;

	if (optionRecord.fromCompendium === true) return true;
	if (optionRecord.fromCompendiumPack === true) return true;

	const packSignals = [
		readString(optionRecord.pack),
		readString(dataRecord.pack),
		readString(coreFlags.pack),
		readString(actorRecord.pack),
		readString(actorRecord.compendium),
	];

	return packSignals.some((pack) => pack.length > 0);
}

function buildCharacterCreateOptions(options: object): Record<string, unknown> {
	const sourceOptions = ((options as Record<string, unknown>) ?? {});
	const createOptions: Record<string, unknown> = { __sr3eAllowCreation: true };

	// Forward only explicitly safe options from the intercepted create call.
	if (typeof sourceOptions.keepId === "boolean") createOptions.keepId = sourceOptions.keepId;
	if (typeof sourceOptions.renderSheet === "boolean") createOptions.renderSheet = sourceOptions.renderSheet;
	if (typeof sourceOptions.noHook === "boolean") createOptions.noHook = sourceOptions.noHook;

	return createOptions;
}

export function buildCharacterCreateData(
	data: Record<string, unknown>,
	result: Record<string, unknown>,
	userId: string,
): Record<string, unknown> {
	const ownership = ((data.ownership as Record<string, unknown> | undefined) ?? {});
	const ownershipLevels = (ownership as Record<string, unknown>);
	const ownerLevel = (CONST as any)?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
	const prototypeToken = readNestedRecord(data, "prototypeToken");

	return {
		...data,
		type: "character",
		...(typeof result.img === "string" && result.img.length > 0 ? { img: result.img } : {}),
		prototypeToken: {
			...prototypeToken,
			actorLink: true,
		},
		ownership: {
			...ownershipLevels,
			[userId]: ownerLevel,
		},
	};
}

/**
 * PreCreateActor hook - intercepts character creation to show dialog FIRST
 */
export function preCreateCharacterActor(
	actor: SR3EActor,
	data: any,
	options: object,
	userId: string
): boolean {
	console.log("SR3E | preCreateActor hook fired", { actorType: data.type, userId });

	// Only intercept character actors created by current user
	if (data.type !== "character") {
		return true;
	}
	if (!game.users.get(userId)?.isSelf) {
		return true;
	}

	const creationOptions = ((options as Record<string, unknown>) ?? {}) as Record<string, unknown>;
	const isCompendiumCreation = isCompendiumCreationContext(actor, data as Record<string, unknown>, creationOptions);
	if (isCompendiumCreation) {
		console.log("SR3E | Allowing compendium-driven character creation", { options: creationOptions, data });
		return true;
	}

	// Check if this is a programmatic creation (has our marker)
	if ((options as any).__sr3eAllowCreation) {
		console.log("SR3E | Allowing programmatic character creation");
		return true;
	}

	// Prevent the actor from being created
	console.log("SR3E | Intercepting character creation - showing dialog first");

	// Close Foundry's native "Create Actor" dialog now, rather than leaving it
	// stuck open behind CharacterCreationApp
	closeNativeCreateDialog();

	// Store the creation data and show dialog
	const creationId = `creation-${Date.now()}-${Math.random()}`;
	pendingCreations.set(creationId, { data, options, userId });

	// Show dialog asynchronously (don't block the hook)
	setTimeout(() => showCharacterCreationDialog(creationId), 0);

	// Return false to prevent the actor creation
	return false;
}

async function showCharacterCreationDialog(creationId: string): Promise<void> {
	const pending = pendingCreations.get(creationId);
	if (!pending) {
		console.error("SR3E | Pending creation not found", creationId);
		return;
	}

	const { data, options, userId } = pending;
	const creationOptions = ((options as Record<string, unknown>) ?? {}) as Record<string, unknown>;
	if (isCompendiumCreationContext(null, data as Record<string, unknown>, creationOptions)) {
		console.log("SR3E | Skipping character creation dialog follow-up for compendium context", {
			creationId,
			options: creationOptions,
			data,
		});
		pendingCreations.delete(creationId);
		return;
	}

	try {
		// Ensure default items exist before showing dialog
		const creationService = CharacterCreationService.Instance();
		await creationService.ensureDefaultItemsExist();

		const mode = await askCreationMode();
		if (!mode) {
			console.log("SR3E | Character creation canceled");
			return;
		}

		if (mode === "free") {
			await createFreeCharacter(data as Record<string, unknown>, options, userId);
			return;
		}

		const result = await runCharacterCreationDialog(data.name || "New Character");

		if (result) {
			// User submitted - create the actor with initialization
			console.log("SR3E | Creating character with selections", result);

			// Mark this creation as allowed
			const createOptions = buildCharacterCreateOptions(options);

			// Create the actor
			const createData = buildCharacterCreateData(
				(data as Record<string, unknown>),
				(result as Record<string, unknown>),
				userId,
			);
			const created = await Actor.create([createData], createOptions) as SR3EActor[] | SR3EActor | null;
			const actor = Array.isArray(created) ? created[0] : created;

			if (actor) {
				const currentUserId = game.user?.id;
				if (currentUserId) {
					const ownerLevel = (CONST as any)?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
					const actorOwnership = (((actor as unknown as Record<string, unknown>).ownership as Record<string, unknown> | undefined) ?? {});
					if (actorOwnership[currentUserId] !== ownerLevel) {
						await actor.update({
							ownership: {
								...actorOwnership,
								[currentUserId]: ownerLevel,
							},
						});
					}
				}

				try {
					// Apply character creation initialization
					await creationService.initializeCharacter(actor, result);
				} catch (error) {
					console.error("SR3E | Character initialization failed", { actorId: actor.id, error });
				}

				// Open the character sheet defensively.
				const sheet = (actor as any).sheet;
				if (sheet?.render) {
					sheet.render(true);
				} else {
					console.warn("SR3E | Created character has no sheet instance", { actorId: actor.id, actorType: actor.type });
				}
			}
		} else {
			console.log("SR3E | Character creation canceled");
		}
	} finally {
		pendingCreations.delete(creationId);
	}
}

async function askCreationMode(): Promise<"free" | "priority" | null> {
	const de = game.i18n?.lang === "de";
	const result = await (foundry.applications.api.DialogV2 as any).wait({
		window: { title: de ? "Charaktererstellung" : "Character Creation" },
		content: `<p>${de ? "Wie soll der Charakter erstellt werden?" : "How should the character be created?"}</p>`,
		rejectClose: false,
		buttons: [
			{ action: "free", label: de ? "Frei" : "Free", default: true },
			{ action: "priority", label: de ? "Nach Prioritätensystem" : "Priority system" },
		],
	});
	return result === "free" || result === "priority" ? result : null;
}

/**
 * Free creation: no point pools and no initialization; the actor opens in edit mode
 * so every value can be set manually.
 */
async function createFreeCharacter(
	data: Record<string, unknown>,
	options: object,
	userId: string,
): Promise<void> {
	const createData = buildCharacterCreateData(data, {}, userId);
	const created = (await Actor.create([createData], buildCharacterCreateOptions(options))) as
		| SR3EActor[]
		| SR3EActor
		| null;
	const actor = Array.isArray(created) ? created[0] : created;
	if (!actor) return;

	await actor.setFlag(configkeys.sr3e, FLAGS.ACTOR.EDIT_MODE_ALLOWED, true);
	await actor.setFlag(configkeys.sr3e, FLAGS.ACTOR.IS_EDIT_MODE, true);
	await actor.setFlag(configkeys.sr3e, FLAGS.ACTOR.IS_CHARACTER_CREATION, false);

	(actor as any).sheet?.render(true);
}

async function runCharacterCreationDialog(actorName: string): Promise<any | null> {
	return new Promise((resolve) => {
		const app = new CharacterCreationApp(actorName, {
			onSubmit: (result: any) => {
				resolve(result);
			},
			onCancel: () => {
				resolve(null);
			},
		});

		app.render(true);
	});
}
