// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CreatureDetails from "./CreatureDetails.svelte";
import Attributes from "./Attributes.svelte";
import General from "./General.svelte";
import CreaturePowerApp from "../../items/CreaturePowerApp.svelte";

vi.mock("../../../services/utilities", () => ({
   localize: (value: string) => value,
   openFilePicker: vi.fn(),
}));
vi.mock("../../../services/items/itemCatalog", () => ({ getItemCatalogEntries: vi.fn(async () => []) }));

const callbacks = new Map<number, { event: string; callback: (...args: any[]) => void }>();
let nextHook = 0;
const emit = (event: string, document: unknown) => {
   for (const hook of callbacks.values()) if (hook.event === event) hook.callback(document, {});
};

class ActorDocument {}
class ItemDocument {}

function makeActor(editMode = true) {
   const contents: any[] = [];
   const items = Object.assign(contents, { contents });
   const actor = {
      id: "creature",
      uuid: `Actor.creature-${Math.random()}`,
      documentName: "Actor",
      name: "Spirit",
      items,
      flags: { sr3e: { isEditMode: editMode } },
      system: {
         creature: {
            category: "metahuman", kind: "", variant: "", awakening: "auto",
            nature: "unspecified", state: "unspecified", force: 0,
         },
         attributes: {
            body: { value: 1, mod: 0 }, quickness: { value: 3, mod: 0 },
            strength: { value: 1, mod: 0 }, charisma: { value: 1, mod: 0 },
            intelligence: { value: 3, mod: 0 }, willpower: { value: 1, mod: 0 },
            reaction: { value: 9, mod: 0 }, magic: { value: 0, mod: 0 },
            initiative: { value: 0, mod: 0 }, isBurnedOut: false,
            essence: { value: 6, mod: 0, bioIndex: { value: 0, mod: 0 } },
            initiationGrade: { value: 0, mod: 0 },
         },
         creation: { attributePoints: 0 },
         movement: { walking: { value: 12, mod: 0 }, running: { value: 24, mod: 0 } },
         karma: { karmaPool: { value: 0, mod: 0 }, goodKarma: 0, lifetimeKarma: 0, burnedKarma: 0, karmaPoolCeiling: 0 },
      },
      getFlag: (_scope: string, key: string) => (actor.flags.sr3e as Record<string, unknown>)[key],
      update: vi.fn(async (changes: Record<string, unknown>) => {
         for (const [path, value] of Object.entries(changes)) {
            const keys = path.split(".");
            let target: any = actor;
            for (const key of keys.slice(0, -1)) target = target[key];
            target[keys[keys.length - 1]!] = value;
         }
         emit("updateActor", actor);
      }),
      createEmbeddedDocuments: vi.fn(async (_type: string, data: any[]) => {
         const item = {
            ...data[0], id: "power1", parent: actor, sheet: { render: vi.fn() },
            system: { description: "" }, img: "",
            update: vi.fn(async (changes: Record<string, unknown>) => {
               if (typeof changes.name === "string") item.name = changes.name;
               if (typeof changes["system.description"] === "string") item.system.description = changes["system.description"];
               emit("updateItem", item);
            }),
         };
         Object.setPrototypeOf(item, ItemDocument.prototype);
         contents.push(item);
         emit("createItem", item);
         return [item];
      }),
      deleteEmbeddedDocuments: vi.fn(async (_type: string, ids: string[]) => {
         const index = contents.findIndex((item) => item.id === ids[0]);
         const [item] = contents.splice(index, 1);
         emit("deleteItem", item);
      }),
   };
   Object.setPrototypeOf(actor, ActorDocument.prototype);
   return actor;
}

beforeEach(() => {
   callbacks.clear();
   nextHook = 0;
   vi.stubGlobal("Hooks", {
      on: (event: string, callback: (...args: any[]) => void) => {
         const id = ++nextHook;
         callbacks.set(id, { event, callback });
         return id;
      },
      off: (_event: string, id: number) => callbacks.delete(id),
   });
   vi.stubGlobal("foundry", {
      utils: { getProperty: (object: any, path: string) => path.split(".").reduce((value, key) => value?.[key], object) },
      applications: { api: { DialogV2: { confirm: vi.fn(async () => true) } } },
   });
   const keys = [
      "creatureCategory", "creatureMetahuman", "creatureCritter", "creatureSpirit", "creatureKind",
      "creatureVariant", "creatureAwakening", "creatureAuto", "creatureAwakened", "creatureMundane",
      "creatureNature", "creatureState", "creatureUnspecified", "creaturePhysical", "creatureDual",
      "creatureAstral", "creaturePerceiving", "creatureProjecting", "creatureMaterialized", "creatureForce",
      "creatureSaveError",
   ];
   const attributes = ["attributes", "customizeDisplay", "attributeVisibilityHint", "body", "quickness",
      "strength", "charisma", "intelligence", "willpower", "reaction", "magic", "initiative"];
   const general = ["general", "customizeDisplay", "generalVisibilityHint", "karmaPool", "karmaTotal",
      "burnedKarma", "goodKarma", "walking", "running", "essence", "bioIndex", "initiateGrade"];
   vi.stubGlobal("CONFIG", { SR3E: {
      PROFILE: Object.fromEntries(keys.map((key) => [key, key])),
      ATTRIBUTES: Object.fromEntries(attributes.map((key) => [key, key])),
      GENERAL: Object.fromEntries(general.map((key) => [key, key])),
      DICE_POOLS: { karmaDescription: "karmaDescription" },
      MODAL: {},
   } });
   vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });
   vi.stubGlobal("ui", { notifications: { error: vi.fn() } });
});

afterEach(() => {
   cleanup();
   vi.unstubAllGlobals();
});

describe("creature details", () => {
   it("persists separate classification, nature, state and spirit force", async () => {
      const actor = makeActor();
      render(CreatureDetails, { props: { actor: actor as never } });
      expect(screen.queryByLabelText("creatureForce")).toBeNull();
      await fireEvent.change(screen.getByLabelText("creatureCategory"), { target: { value: "spirit" } });
      await fireEvent.change(screen.getByLabelText("creatureKind"), { target: { value: "Elemental" } });
      await fireEvent.change(screen.getByLabelText("creatureAwakening"), { target: { value: "awakened" } });
      await fireEvent.change(screen.getByLabelText("creatureNature"), { target: { value: "astral" } });
      await fireEvent.change(screen.getByLabelText("creatureState"), { target: { value: "materialized" } });
      await fireEvent.change(screen.getByLabelText("creatureForce"), { target: { value: "4" } });
      expect(actor.system.creature).toEqual({
         category: "spirit", kind: "Elemental", variant: "", awakening: "awakened",
         nature: "astral", state: "materialized", force: 4,
      });
      await fireEvent.change(screen.getByLabelText("creatureForce"), { target: { value: "" } });
      expect(actor.system.creature.force).toBe(4);
   });

   it("allows state changes outside edit mode without allowing classification edits", async () => {
      const actor = makeActor(false);
      render(CreatureDetails, { props: { actor: actor as never } });
      expect((screen.getByLabelText("creatureCategory") as HTMLSelectElement).disabled).toBe(true);
      await fireEvent.change(screen.getByLabelText("creatureState"), { target: { value: "perceiving" } });
      expect(actor.system.creature.state).toBe("perceiving");
   });

   it("creates and removes a separate embedded power", async () => {
      const actor = makeActor();
      actor.system.creature.category = "critter";
      render(CreatureDetails, { props: { actor: actor as never } });
      await fireEvent.click(screen.getByRole("button", { name: "sr3e.creaturePower.add" }));
      await waitFor(() => expect(actor.createEmbeddedDocuments).toHaveBeenCalledWith("Item", [
         { name: "sr3e.creaturePower.newPower", type: "creaturepower" },
      ]));
      expect(actor.items[0].sheet.render).toHaveBeenCalledWith(true);
      await fireEvent.click(await screen.findByRole("button", { name: /sr3e.creaturePower.delete:/ }));
      expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["power1"]);
      expect(actor.items).toHaveLength(0);
   });

   it("updates the power list when a created power is renamed in its sheet", async () => {
      const actor = makeActor();
      actor.system.creature.category = "critter";
      render(CreatureDetails, { props: { actor: actor as never } });
      await fireEvent.click(screen.getByRole("button", { name: "sr3e.creaturePower.add" }));
      const power = actor.items[0];
      render(CreaturePowerApp, { props: { item: power } });
      await fireEvent.change(screen.getByLabelText("sr3e.creaturePower.name"), { target: { value: "Furcht" } });
      expect(power.update).toHaveBeenCalledWith({ name: "Furcht" });
      expect(await screen.findByRole("button", { name: "Furcht" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "sr3e.creaturePower.newPower" })).toBeNull();
      const updatedPower = Object.assign(Object.create(ItemDocument.prototype), power, { name: "Angst" });
      emit("updateItem", updatedPower);
      expect(await screen.findByRole("button", { name: "Angst" })).toBeTruthy();
   });

   it("keeps creature reaction manual and allows setting magic and initiative dice", async () => {
      const actor = makeActor();
      actor.system.creature.category = "spirit";
      render(Attributes, { props: { actor: actor as never } });
      await waitFor(() => expect(actor.system.attributes.reaction.value).toBe(9));
      await fireEvent.click(screen.getByRole("button", { name: "Decrease reaction" }));
      await fireEvent.click(screen.getByRole("button", { name: "Increase magic" }));
      await fireEvent.click(screen.getByRole("button", { name: "Increase initiative" }));
      await waitFor(() => {
         expect(actor.system.attributes.reaction.value).toBe(8);
         expect(actor.system.attributes.magic.value).toBe(1);
         expect(actor.system.attributes.initiative.value).toBe(1);
      });
   });

   it("continues deriving reaction for metahumans", async () => {
      const actor = makeActor();
      render(Attributes, { props: { actor: actor as never } });
      await waitFor(() => expect(actor.system.attributes.reaction.value).toBe(3));
      expect(screen.queryByRole("button", { name: "Increase reaction" })).toBeNull();
   });

   it("retains and edits creature movement instead of applying an existing metatype", async () => {
      const actor = makeActor();
      actor.system.creature.category = "critter";
      actor.items.push({ type: "metatype", system: { movement: { factor: 3 } } });
      render(General, { props: { actor: actor as never } });
      const walking = screen.getByRole("spinbutton", { name: "walking" });
      const running = screen.getByRole("spinbutton", { name: "running" });
      expect(actor.system.movement).toEqual({ walking: { value: 12, mod: 0 }, running: { value: 24, mod: 0 } });
      await fireEvent.change(walking, { target: { value: "16" } });
      await fireEvent.change(running, { target: { value: "32" } });
      expect(actor.system.movement.walking.value).toBe(16);
      expect(actor.system.movement.running.value).toBe(32);
   });
});
