import type { ItemCatalogEntry } from "./itemCatalog";

export type LootKind = "gadget" | "weapon" | "credit";
export type LootChoice = { key: string; kind: LootKind; weight: number; name: string; aliases: string[]; min?: number; max?: number };
export type LootSlot = { id: string; chance: number; choices: LootChoice[] };
export type LootProfile = { id: string; name: string; slots: LootSlot[] };
export type LootResult = { slot: string; key: string; kind: LootKind; name: string; amount?: number; catalogUuid?: string };
export type ExistingLoot = { name?: string | null; flags?: { sr3e?: { randomInventoryKey?: string; itemCatalog?: { uuid?: string } } } };
type LootRow = Record<string, string>;
type LootTable = {
   uuid: string;
   name: string | null;
   getFlag: (scope: string, key: string) => unknown;
   results: Iterable<{ getFlag: (scope: string, key: string) => unknown }>;
};
type LootPack = { documentName: string; getDocuments: () => Promise<LootTable[]> };

const normalize = (name: string) => name.trim().toLocaleLowerCase();

export function parseLootProfile(id: string, name: string, rows: LootRow[], language: string): LootProfile {
   if (!rows.length) throw new Error(`${name}: profile has no rows`);
   const slots = new Map<string, LootSlot>();
   for (const [index, row] of rows.entries()) {
      const fail = (message: string): never => { throw new Error(`${name}, row ${index + 1}: ${message}`); };
      const slot = row.slot ?? "";
      const key = row.key ?? "";
      const kind = row.kind ?? "";
      const nameDe = row.name_de ?? "";
      const nameEn = row.name_en ?? "";
      const chance = Number(row.chance);
      const weight = Number(row.weight);
      if (!slot || !key || (kind !== "gadget" && kind !== "weapon" && kind !== "credit")) fail("slot, key or kind is invalid");
      if (!row.chance?.trim() || !Number.isFinite(chance) || chance < 0 || chance > 100) fail("chance must be between 0 and 100");
      if (!row.weight?.trim() || !Number.isFinite(weight) || weight <= 0) fail("weight must be positive");
      if (!nameDe.trim() || !nameEn.trim()) fail("name_de and name_en are required");
      const existing = slots.get(slot);
      if (existing && existing.chance !== chance / 100) fail("all rows in a slot must have the same chance");
      const group: LootSlot = existing ?? { id: slot, chance: chance / 100, choices: [] };
      if (group.choices.some((item) => item.key === key)) fail("duplicate key within slot");
      const choice: LootChoice = {
         key, kind: kind as LootKind, weight,
         name: language === "de" ? nameDe : nameEn,
         aliases: [nameDe, nameEn, ...(row.aliases ?? "").split(";")].map((value) => value.trim()).filter(Boolean),
      };
      if (kind === "credit") {
         const min = Number(row.min);
         const max = Number(row.max);
         if (!row.min?.trim() || !row.max?.trim() || !Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 0 || max < min) {
            fail("credit min and max must be non-negative integers with min <= max");
         }
         choice.min = min;
         choice.max = max;
      }
      group.choices.push(choice);
      slots.set(slot, group);
   }
   return { id, name, slots: [...slots.values()] };
}

export async function loadLootProfiles(): Promise<LootProfile[]> {
   const packs = game.packs as { get: (id: string) => LootPack | undefined } | undefined;
   const pack = packs?.get("sr3-compendium.rollable-tables");
   if (!pack || pack.documentName !== "RollTable") throw new Error("Missing sr3-compendium rollable-tables pack");
   const tables = await pack.getDocuments();
   const profiles = tables.flatMap((table) => {
      const source = table.getFlag("sr3-compendium", "source");
      if (typeof source !== "string" || !source.startsWith("NPC_Items/")) return [];
      const rows = [...table.results].map((result) => {
         const row = result.getFlag("sr3-compendium", "row");
         if (!row || typeof row !== "object") throw new Error(`${table.name}: missing profile row data`);
         return row as LootRow;
      });
      return [parseLootProfile(table.uuid, table.name ?? source, rows, game.i18n.lang)];
   });
   if (!profiles.length) throw new Error("No NPC_Items profiles in sr3-compendium; rebuild the module from the Obsidian archive");
   return profiles.sort((a, b) => a.name.localeCompare(b.name));
}

export function lootAlreadyPresent(result: LootResult, existing: ExistingLoot[]): boolean {
   return existing.some((item) =>
      (Boolean(result.key) && item.flags?.sr3e?.randomInventoryKey === result.key) ||
      (Boolean(result.catalogUuid) && item.flags?.sr3e?.itemCatalog?.uuid === result.catalogUuid) ||
      (Boolean(result.name.trim()) && normalize(item.name ?? "") === normalize(result.name))
   );
}

function lootChoiceBase(slot: string, entry: LootChoice, catalog: ItemCatalogEntry[]): LootResult {
   const names = [entry.name, ...entry.aliases].map(normalize);
   const matching = catalog.find((item) => item.type === entry.kind && names.includes(normalize(item.name)));
   return { slot, key: entry.key, kind: entry.kind, name: matching?.name ?? entry.name, catalogUuid: matching?.uuid };
}

export function lootChoiceResult(slot: string, entry: LootChoice, catalog: ItemCatalogEntry[], random: () => number = Math.random): LootResult {
   const result = lootChoiceBase(slot, entry, catalog);
   if (entry.kind === "credit") {
      if (entry.min === undefined || entry.max === undefined) throw new Error(`Missing credit range for ${entry.key}`);
      result.amount = entry.min + Math.floor(random() * (entry.max - entry.min + 1));
   }
   return result;
}

export function rollLootSlot(
   profile: LootProfile, slotId: string, existing: ExistingLoot[], catalog: ItemCatalogEntry[],
   random: () => number = Math.random, force = false,
): LootResult | null {
   const slot = profile.slots.find((entry) => entry.id === slotId);
   if (!slot) throw new Error(`Unknown inventory slot: ${slotId}`);
   if (!force && random() >= slot.chance) return null;
   const choices = slot.choices.map((entry) => ({ entry, result: lootChoiceBase(slot.id, entry, catalog) }))
      .filter(({ result }) => !lootAlreadyPresent(result, existing));
   const total = choices.reduce((sum, item) => sum + item.entry.weight, 0);
   if (!total) return null;
   let roll = random() * total;
   const selected = choices.find(({ entry }) => (roll -= entry.weight) < 0) ?? choices[choices.length - 1];
   if (!selected) throw new Error(`No choices in inventory slot: ${slotId}`);
   return lootChoiceResult(slot.id, selected.entry, catalog, random);
}

export function generateLoot(profile: LootProfile, existing: ExistingLoot[], catalog: ItemCatalogEntry[], random: () => number = Math.random): LootResult[] {
   const results: LootResult[] = [];
   for (const slot of profile.slots) {
      const generated = rollLootSlot(profile, slot.id, [...existing, ...resultsAsExisting(results)], catalog, random);
      if (generated) results.push(generated);
   }
   return results;
}

export function resultsAsExisting(results: LootResult[]): ExistingLoot[] {
   return results.map((item) => ({
      name: item.name, flags: { sr3e: { randomInventoryKey: item.key, itemCatalog: { uuid: item.catalogUuid } } },
   }));
}

export async function lootSources(results: LootResult[], catalog: ItemCatalogEntry[]): Promise<Record<string, unknown>[]> {
   return Promise.all(results.map(async (result) => {
      let source: Record<string, unknown>;
      if (result.catalogUuid) {
         const entry = catalog.find((item) => item.uuid === result.catalogUuid);
         const document = await entry?.resolve();
         if (!document) throw new Error(`Catalog item not found: ${result.catalogUuid}`);
         source = document.toObject() as Record<string, unknown>;
         delete source._id;
         delete source.folder;
         delete source.ownership;
      } else if (result.kind === "weapon") {
         throw new Error(`A catalog weapon is required for ${result.name}`);
      } else if (result.kind === "credit") {
         source = { type: "transaction", system: { amount: result.amount, type: "asset", isCreditStick: true, recurrent: false } };
      } else {
         source = { type: "gadget", system: { type: "general" } };
      }
      const flags = (source.flags ?? {}) as Record<string, unknown>;
      const sr3e = (flags.sr3e ?? {}) as Record<string, unknown>;
      return {
         ...source, name: result.name.trim(),
         flags: { ...flags, sr3e: {
            ...sr3e,
            ...(result.key ? { randomInventoryKey: result.key } : {}),
            ...(result.catalogUuid ? { itemCatalog: { uuid: result.catalogUuid } } : {}),
            ...(result.kind !== "credit" ? { isEquipped: true } : {}),
         } },
      };
   }));
}
