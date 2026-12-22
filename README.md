# sr3e
<!-- Overview video goes here -->
[![Watch the video](https://img.youtube.com/vi/qKfM4xvRxYo/maxresdefault.jpg)](https://youtu.be/qKfM4xvRxYo)

sr3e is a Shadowrun Third Edition Homebrew game system for Foundry Virtual Tabletop (VTT). In Foundry, a game system is a modular software package that defines the rules, mechanics, and data structures for a specific tabletop role-playing game (TTRPG).

## Beta release

This is the first beta release of sr3e — the system is now playable end to end. It is still a hobby project developed in spare time, so expect rough edges, missing rules, and the occasional bug. If you run into one, please [report it](#contributing) — that's exactly what a beta is for.

## How to install
Provide this link in Foundry VTTs system dialog:
https://github.com/devdrawdiy/sr3e/releases/latest/download/system.json

## Architecture overview

The system follows a four-layer model: **Svelte UI → Service Layer → IStoreManager → Foundry VTT**. Actor and item sheets are built with Svelte 5 components that never touch Foundry documents directly — they read and write through a game-wide `IStoreManager` singleton, which is the only layer that talks to Foundry's actor/item/effect APIs. Rules and business logic live in a service layer beneath the UI, keeping components focused on presentation and services free of framework concerns. DataModels (rather than a legacy `template.json`) define the actor and item schemas.

## Skill catalog

GMs can open **Skill Catalog** from the Items directory to manage shared active, knowledge, and language skill definitions in a table. Definitions include the linked attribute, description, associated dice pool (for active skills), and suggested specializations. Character sheets can add skills from this catalog; ratings and learned specializations remain specific to each character. Existing character skills are linked to matching definitions automatically when a GM loads the world. Definitions with conflicting data are kept separate, and catalog entries already used by characters cannot be deleted.

The catalog's import/export buttons use an Obsidian Markdown table with `Name`, `Attribute`, `Type`, `Dice Pool`, `Specialization`, and `SkillGroup` columns; specializations are comma-separated. An optional `Description` column is also supported. Existing TSV files can still be imported. Importing Markdown preserves existing descriptions when the column is absent and combines specialization options. For active skills, matching non-empty `SkillGroup` values determine which other skills and specializations can be used for defaulting; update the catalog to synchronize linked character skills.

Advanced rolls open in a separate movable window identified by the actor's name. Closing the character sheet does not close the roll window, and requested rolls can be made without opening the sheet.

## Critters and spirits

Create a Character using free creation, open **Details**, and choose Critter or Spirit in edit mode. Enter the species or spirit type, variant, awakening, astral nature, and current state independently; spirits also have a manual Force field. Reaction, Magic, initiative dice, and movement can be edited manually for these categories. Critter / Spirit Power items can be created on the sheet or added from world items and compendiums.

These fields and power descriptions are informational: Force does not calculate attributes or powers, and astral states, summoning, services, and power effects are not automated. Awakening here does not replace the existing magician/adept setup. Changing an existing character's category does not remove its metatype or associated effects; use a free character to start from scratch. Wards are not represented as creatures.

## Magical characters

Create Magic items in the world as templates. In a metahuman character's **Details**, edit mode offers those templates under **Magical ability**, defaulting to Unawakened. Selecting one creates an embedded copy; the edit button opens that character's copy for tradition, aspect, totem, and per-spell-category dice and target-number modifiers. Switching templates preserves the character's totem, category modifiers, spell points, and adept power points. Removing the ability requires confirmation and deletes those individual settings; spells and adept powers remain.

Category modifiers apply to spellcasting, not drain or summoning. Totem and element rules must be entered manually; summoning restrictions and modifiers are not automated.

## Random NPC inventory

GMs can open **Random inventory** in a character's inventory, choose a profile, and generate a preview. Items can also be added to the preview manually from the profile or as freely named simple gadgets. Edit names and credstick balances, reroll or remove individual entries, then add the results; generating again replaces the preview. Existing items are preserved and matching items are not added twice. Everyday objects use matching world or compendium gadgets when available, otherwise simple gadgets are created. Weapons require an existing catalog item; select one or remove the result. Credsticks are transaction items in **Rat's Race**, not automatically transferred money. Profiles come from the Obsidian archive's `NPC_Items` tables, imported by the `sr3-compendium` build; rebuild and redeploy that module after editing them.

Gadgets added from the gear catalog start at quantity one. Change the quantity in the gear table or the embedded gadget sheet; the displayed price and carried weight reflect the whole stack. Changing quantity does not create a purchase or adjust money. Attaching a gadget consumes one from the stack, except for fetishes, which remain in the inventory.

## Loot

The GM can enable or disable looting for an individual scene token using the box icon in its token HUD. Players can click a visible enabled token to take or deposit inventory items. The GM can also create a loot chest from the Actors directory, fill it for free via the catalog or item drops, use the random inventory generator, and select which players may open it. Generated credit sticks are shown on the chest sheet but must be handled separately. Invitations appear in those players' chat; the chest actor can also be dragged onto a scene. Use **Share loot chest** to change or revoke access and send another invitation.

Players need an assigned character they own, and an active GM must remain connected to coordinate transfers. One entire inventory item is moved per action; currency and non-inventory items are not transferred. Loot windows refresh after another player takes or deposits an item. Linked tokens share their actor's inventory; unlinked tokens have separate inventories. Chest tokens must stay linked to their actor so the scene and chat show the same contents. Transferred equipment is unequipped, weapon ammunition/skill links are cleared, and transferred foci lose their previous binding.

## Localization

Translation strings are not hand-maintained in `lang/*.json`. Each config module under `lang/config/` declares the set of keys a category needs in TypeScript; a Vite plugin (`vite-plugins/i18n-scaffold.ts`) scans those declarations on every build and scaffolds the locale JSON files automatically — adding new keys with a placeholder value, pruning keys that no longer exist, and leaving existing translations untouched. This keeps every locale file in sync with the code without anyone having to remember to update them by hand. Translating the system is just a matter of editing the values in the relevant `lang/<locale>.json` file.

## Icon credit

Icons used throughout the system are sourced from [SVG Repo](https://www.svgrepo.com/), an open-source icon repository. Thank you to the artists whose freely licensed work makes this project more presentable — see `textures/svgrepo/` for the icons in use.

## Texture credit

The texture for the character sheet is from https://ambientcg.com/

## AI-assisted development

Parts of this project — code, documentation, and tooling — have been developed with the assistance of AI. This is disclosed in the interest of transparency. First iteration was made mostly by old fashion hand coding, including the visual design. Second iteration has been more AI-heavy. If you want to program you are welcome to use AI, but be sure to verify its output, and align it to the projects over all structure.

## Contributing

Contributions, bug reports, and feature requests are all welcome. If you'd like to report a bug or suggest an improvement, please use the issue templates on GitHub — they help route your report to the right place. If you'd like to contribute code or documentation you are welcome to tag along this sr3e adventure.

## What is Shadowrun Third Edition

Shadowrun 3rd Edition is a cyberpunk-fantasy tabletop role-playing game set in a dystopian future where magic has returned, blending high-tech with arcane powers. Released in 1998, it refines the core mechanics of its predecessors, focusing on the interplay between hacking, combat, and magical systems. Players take on roles like hackers (deckers), street samurai, or spell-slinging mages, navigating a gritty world dominated by megacorporations, cyber-enhanced mercenaries, and ancient, awakened creatures. The game uses a d6 dice pool system, emphasizing strategic planning and resource management while diving deep into rich lore and immersive world-building.

## What is Foundry VTT?

This system targets Foundry VTT, and can not be built or run without the Foundry VTT software and licence. A VTT (Virtual Tabletop) is a digital platform designed to simulate a tabletop gaming experience online. It allows players to collaborate in role-playing games (RPGs) like Dungeons & Dragons, Pathfinder, or Shadowrun, even if they're geographically separated.

Foundry Virtual Tabletop is a web-based application built primarily with JavaScript, utilizing HTML and CSS for its user interface. It operates on a Node.js server, leveraging Electron to provide a desktop application experience. For data storage, Foundry employs LevelDB, a fast key-value store, to manage game data and assets efficiently.

## Requirements

-  Software
   -  A licenced copy of Foundry Virtual Table Top

## Disclaimer

This project is a fan-made initiative created out of love for the Shadowrun 3rd Edition tabletop RPG. It is developed for personal enjoyment and the enjoyment of other fans.

-  This is an unofficial, non-commercial fan project, and it is not affiliated with or endorsed by the IP owners.
-  This project is designed to complement the original source material. The official rulebooks are required to fully understand and run the game. You may buy your copies here: [Shadowrun at DriveThroughRPG](https://www.drivethrurpg.com/en/product/1893/shadowrun-third-edition) or somwhere else where sold.
-  Shadowrun and all associated intellectual property are owned by their respective copyright holders.
-  The project may be removed from GitHub at any time if requested by the rights holders or for any other reason.

If you are a representative of the rights holders and have concerns about this project, please contact me, and I will address the matter promptly.
