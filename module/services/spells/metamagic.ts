export type MetamagicItem = {
   type: string;
   name?: string | null;
   system?: { technique?: unknown; englishName?: unknown } | null;
};

export function isMetamagicItem(item: { type: string }): boolean {
   return item.type === "metamagic" || item.type === "metamagical_technique";
}

export function isShieldingMetamagic(item: MetamagicItem): boolean {
   if (!isMetamagicItem(item)) return false;
   const technique = item.system?.technique;
   if (technique === "shielding") return true;
   if (technique || item.type !== "metamagical_technique") return false;
   return [item.name, item.system?.englishName].some(value =>
      typeof value === "string" && ["abschirmung", "shielding"].includes(value.trim().toLowerCase()));
}
