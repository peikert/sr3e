// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import RollRequestManager from "./RollRequestManager.svelte";

const mocks = vi.hoisted(() => ({ tokens: vi.fn(), players: vi.fn() }));
vi.mock("../../../services/utilities", () => ({ localize: (key: string) => key }));
vi.mock("../../../services/skills/skillCatalog", () => ({
   listSkillCatalogEntries: () => [{ id: "skill", name: "Skill", system: {} }],
   skillCatalogUuid: () => "catalog-skill",
}));
vi.mock("../../../services/rolls/rollRequest", () => ({
   getAssignedPlayerCharacters: () => [{ id: "runner", name: "Runner" }],
   postControlledTokenRollRequests: mocks.tokens,
   postRollRequest: mocks.players,
   ROLL_REQUEST_ATTRIBUTES: ["body"],
}));

afterEach(() => {
   cleanup();
   vi.unstubAllGlobals();
   vi.clearAllMocks();
});

describe("roll request targets", () => {
   it("requests rolls for selected tokens without changing player selection", async () => {
      vi.stubGlobal("CONFIG", { SR3E: {
         GMSCREEN: Object.fromEntries([
            "rollRequestSkill", "rollRequestAttribute", "rollRequestSkillSearch",
            "rollRequestSpecialization", "rollRequestNoSpecialization", "rollRequestCustomSpecialization",
            "rollRequestOpenRoll", "rollRequestTargetNumber", "rollRequestHiddenOption", "rollRequestSend",
            "rollRequestTarget", "rollRequestAllPlayers", "rollRequestSelectedPlayers",
            "rollRequestSelectedTokens", "rollRequestTokenRouting",
         ].map((key) => [key, key])),
         ATTRIBUTES: { body: "Body" },
      } });
      render(RollRequestManager);

      await fireEvent.click(screen.getByLabelText("rollRequestSelectedTokens"));
      await fireEvent.click(screen.getByRole("button", { name: "rollRequestSend" }));
      expect(mocks.tokens).toHaveBeenCalledWith(expect.objectContaining({
         kind: "skill", key: "catalog-skill", actorIds: null,
      }));
      expect(mocks.players).not.toHaveBeenCalled();

      await fireEvent.click(screen.getByLabelText("rollRequestSelectedPlayers"));
      await fireEvent.click(screen.getByLabelText("Runner"));
      await fireEvent.click(screen.getByRole("button", { name: "rollRequestSend" }));
      expect(mocks.players).toHaveBeenCalledWith(expect.objectContaining({ actorIds: ["runner"] }));
   });
});
