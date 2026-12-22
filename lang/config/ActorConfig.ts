export const CHARACTER_KEYS = [
  "attributes",
  "dicepools",
  "movement",
  "profile",
  "creation",
  "karma",
  "health",
] as const;

export const CREATURE_POWER_KEYS = [
  "name",
  "description",
  "powers",
  "newPower",
  "add",
  "catalog",
  "empty",
  "delete",
  "deleteConfirm",
  "saveError",
] as const;

export const PROTOTYPE_KEYS = [
  "label",
  "revert",
  "revertCompendium",
] as const;

export const GMSCREEN_KEYS = [
  "gamemasterscreen",
  "rollRequestAllPlayers",
  "rollRequestAttribute",
  "rollRequestCustomSpecialization",
  "rollRequestHidden",
  "rollRequestHiddenOption",
  "rollRequestNoActor",
  "rollRequestNoTokens",
  "rollRequestInvalidTokens",
  "rollRequestOpenRoll",
  "rollRequestTargetNumber",
  "rollRequestNoSkill",
  "rollRequestNoSpecialization",
  "rollRequestRoll",
  "rollRequestRequested",
  "rollRequestSend",
  "rollRequestSelectedPlayers",
  "rollRequestSelectedTokens",
  "rollRequestSkill",
  "rollRequestSkillSearch",
  "rollRequestSpecialization",
  "rollRequestTab",
  "rollRequestTarget",
  "rollRequestTokenRouting",
] as const;

export const ACTOR_TYPE_KEYS = [
  "character",
  "gamemasterscreen",
  "broadcaster",
  "mechanical",
] as const;
