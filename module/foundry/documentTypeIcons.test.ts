import { afterEach, describe, expect, it, vi } from "vitest";
import { typekeys } from "../../types/configuration-keys";
import { getDocumentTypeIcon, registerDocumentTypeIconHooks } from "./documentTypeIcons";
import { registerSr3eDocumentTypeIcons } from "./registerSr3eDocumentTypeIcons";

type TestDocument = {
	type?: string;
	img?: string;
	flags?: Record<string, Record<string, unknown>>;
	updateSource?: (changes: { img: string }) => void;
};

type HookCallback = (document: TestDocument, data: TestDocument) => void;

describe("document type icons", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("uses the GM and loot chest icons by default without changing regular characters", () => {
		const hooks = new Map<string, HookCallback>();
		const readyHooks = new Map<string, () => void>();
		vi.stubGlobal("Hooks", {
			on: (name: string, callback: HookCallback) => hooks.set(name, callback),
			once: (name: string, callback: () => void) => readyHooks.set(name, callback),
		});
		registerSr3eDocumentTypeIcons();
		registerDocumentTypeIconHooks();

		expect(getDocumentTypeIcon("Actor", typekeys.gamemasterscreen))
			.toBe("systems/sr3e/textures/svgrepo/GM_tools.png");
		const existingActorUpdate = vi.fn().mockResolvedValue({});
		vi.stubGlobal("game", {
			user: { isGM: true },
			actors: [{
				type: typekeys.gamemasterscreen,
				img: "systems/sr3e/textures/svgrepo/map-svgrepo-com.svg",
				update: existingActorUpdate,
			}],
		});
		readyHooks.get("ready")?.();
		expect(existingActorUpdate).toHaveBeenCalledWith({
			img: "systems/sr3e/textures/svgrepo/GM_tools.png",
		});

		const createActor = hooks.get("preCreateActor");
		expect(createActor).toBeDefined();
		const chestUpdate = vi.fn();
		createActor!(
			{ type: typekeys.character, img: "icons/svg/mystery-man.svg", updateSource: chestUpdate },
			{ type: typekeys.character, flags: { sr3e: { lootChest: { userIds: [] } } } }
		);
		expect(chestUpdate).toHaveBeenCalledWith({ img: "systems/sr3e/textures/svgrepo/loot_chest.png" });

		const characterUpdate = vi.fn();
		createActor!(
			{ type: typekeys.character, img: "icons/svg/mystery-man.svg", updateSource: characterUpdate },
			{ type: typekeys.character }
		);
		expect(characterUpdate).not.toHaveBeenCalled();
	});
});
