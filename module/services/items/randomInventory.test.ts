import { describe, expect, it, vi } from "vitest";
import { generateLoot, lootAlreadyPresent, lootChoiceResult, lootSources, parseLootProfile, rollLootSlot, type LootResult } from "./randomInventory";
import type { ItemCatalogEntry } from "./itemCatalog";

const row = (overrides: Record<string, string> = {}) => ({
   slot: "personal", key: "keys", kind: "gadget", chance: "100", weight: "1",
   name_de: "Schlüssel", name_en: "Keys", aliases: "", min: "", max: "", ...overrides,
});
const profile = parseLootProfile("test", "Test", [
   row(),
   row({ key: "watch", name_de: "Uhr", name_en: "Watch" }),
   row({ slot: "extra", key: "keys", name_de: "Schlüssel", name_en: "Keys" }),
   row({ slot: "extra", key: "lipstick", name_de: "Lippenstift", name_en: "Lipstick" }),
   row({ slot: "credit", key: "creditstick", kind: "credit", name_de: "Credstick", name_en: "Credstick", min: "5", max: "250" }),
   row({ slot: "weapon", key: "knife", kind: "weapon", name_de: "Messer", name_en: "Knife", chance: "50" }),
], "en");

describe("random NPC inventory", () => {
   it("uses profile probabilities, keeps generated items distinct, and rolls a bounded credstick", () => {
      const results = generateLoot(profile, [], [], () => 0);
      expect(results.map((item) => item.key)).toEqual(["keys", "lipstick", "creditstick", "knife"]);
      expect(results.find((item) => item.kind === "credit")?.amount).toBe(5);
      expect(rollLootSlot(profile, "weapon", [], [], () => 0.9)).toBeNull();
      expect(rollLootSlot(profile, "credit", [], [], () => 0.999, true)?.amount).toBe(250);
   });

   it("excludes existing items and duplicate results by name, generated identity and catalog identity", () => {
      const existing = [{ name: "KEYS" }, { flags: { sr3e: { randomInventoryKey: "lipstick" } } }];
      const results = generateLoot(profile, existing, [], () => 0);
      expect(results.map((item) => item.key)).not.toContain("keys");
      expect(results.map((item) => item.key)).not.toContain("lipstick");
      expect(lootAlreadyPresent(
         { slot: "weapon", key: "knife", kind: "weapon", name: "renamed", catalogUuid: "weapon.1" },
         [{ flags: { sr3e: { itemCatalog: { uuid: "weapon.1" } } } }],
      )).toBe(true);
   });

   it("parses editable profiles and rejects inconsistent or malformed table rows", () => {
      expect(parseLootProfile("id", "Büro", [row()], "de").slots[0]?.choices[0]?.name).toBe("Schlüssel");
      expect(() => parseLootProfile("id", "Büro", [row(), row({ key: "watch", chance: "20" })], "de")).toThrow("same chance");
      expect(() => parseLootProfile("id", "Büro", [row({ chance: "" })], "de")).toThrow("chance");
      expect(() => parseLootProfile("id", "Büro", [row({ kind: "credit", min: "10", max: "5" })], "de")).toThrow("min and max");
   });

   it("copies matching catalog documents and creates actual credit sticks and simple gadgets", async () => {
      const resolve = vi.fn(async () => ({
         toObject: () => ({ _id: "original", folder: "folder", ownership: {}, name: "Knife", type: "weapon", system: { mode: "blade" }, flags: { other: { keep: true } } }),
      })) as unknown as ItemCatalogEntry["resolve"];
      const catalog: ItemCatalogEntry[] = [{ uuid: "world.knife", name: "Knife", type: "weapon", sourceKey: "world", sourceLabel: "World", resolve }];
      const results: LootResult[] = [
         { slot: "weapon", key: "knife", kind: "weapon", name: "Knife", catalogUuid: "world.knife" },
         { slot: "credit", key: "creditstick", kind: "credit", name: "Credstick", amount: 85 },
         { slot: "keys", key: "keys", kind: "gadget", name: "Keys" },
      ];
      const sources = await lootSources(results, catalog);
      expect(sources[0]).toMatchObject({ name: "Knife", type: "weapon", system: { mode: "blade" }, flags: { other: { keep: true }, sr3e: { itemCatalog: { uuid: "world.knife" }, isEquipped: true } } });
      expect(sources[0]).not.toHaveProperty("_id");
      expect(sources[0]).not.toHaveProperty("ownership");
      expect(sources[1]).toMatchObject({ type: "transaction", system: { isCreditStick: true, type: "asset", amount: 85 } });
      expect(sources[2]).toMatchObject({ type: "gadget", system: { type: "general" } });
   });

   it("requires a real catalog weapon and surfaces missing documents", async () => {
      const weapon: LootResult = { slot: "weapon", key: "knife", kind: "weapon", name: "Knife" };
      await expect(lootSources([weapon], [])).rejects.toThrow("catalog weapon");
      await expect(lootSources([{ ...weapon, catalogUuid: "missing" }], [])).rejects.toThrow("Catalog item not found");
   });

   it("resolves manually selected profile choices against catalog aliases and rolls credit balances", () => {
      const catalog: ItemCatalogEntry[] = [{
         uuid: "weapon.1", name: "Survival Knife", type: "weapon", sourceKey: "world", sourceLabel: "World",
         resolve: async () => null,
      }];
      const weapon = { key: "knife", kind: "weapon" as const, name: "Messer", aliases: ["Survival Knife"], weight: 1 };
      expect(lootChoiceResult("weapon", weapon, catalog)).toMatchObject({ name: "Survival Knife", catalogUuid: "weapon.1" });
      expect(lootChoiceResult("money", { key: "stick", kind: "credit", name: "Stick", aliases: [], weight: 1, min: 5, max: 10 }, [], () => 0.99).amount).toBe(10);
   });
});
