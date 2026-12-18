import { describe, expect, it } from "vitest";
import { canShowGrimoireTab, dossierTabForItem, isDossierTabShown, toggleShownDossierTab } from "./dossierTabs";

describe("dossier tab visibility", () => {
   it("hides grimoire and augmentations by default but never hides other tabs", () => {
      expect(isDossierTabShown("grimoire", [])).toBe(false);
      expect(isDossierTabShown("augmentations", undefined)).toBe(false);
      expect(isDossierTabShown("active", [])).toBe(true);
   });

   it("shows a hideable tab once the character has enabled it", () => {
      expect(isDossierTabShown("augmentations", ["augmentations"])).toBe(true);
      expect(isDossierTabShown("grimoire", ["augmentations"])).toBe(false);
   });

   it("toggles a tab without duplicating or dropping others", () => {
      expect(toggleShownDossierTab([], "grimoire", true)).toEqual(["grimoire"]);
      expect(toggleShownDossierTab(["grimoire"], "grimoire", true)).toEqual(["grimoire"]);
      expect(toggleShownDossierTab(["grimoire", "augmentations"], "grimoire", false)).toEqual(["augmentations"]);
   });
});

describe("canShowGrimoireTab", () => {
   it("shows the grimoire tab when magic is above zero and the actor is not burned out", () => {
      expect(canShowGrimoireTab(1, false)).toBe(true);
      expect(canShowGrimoireTab(6, false)).toBe(true);
   });

   it("routes metamagic items to the grimoire", () => {
      expect(dossierTabForItem({ type: "metamagic" } as Item)).toBe("grimoire");
      expect(dossierTabForItem({ type: "metamagical_technique" } as Item)).toBe("grimoire");
   });

   it("hides the grimoire tab when magic is zero or the actor is burned out", () => {
      expect(canShowGrimoireTab(0, false)).toBe(false);
      expect(canShowGrimoireTab(1, true)).toBe(false);
      expect(canShowGrimoireTab(0, true)).toBe(false);
   });
});
