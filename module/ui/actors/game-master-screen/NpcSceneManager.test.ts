// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tick } from "svelte";
import NpcSceneManager from "./NpcSceneManager.svelte";

const listeners = new Map<string, () => void>();
const warn = vi.fn();
const error = vi.fn();
const confirm = vi.fn();
const drawPing = vi.fn(async () => true);
const broadcastPing = vi.fn(async () => true);
const animatePan = vi.fn(async () => true);
vi.stubGlobal("Hooks", {
   on: (name: string, callback: () => void) => { listeners.set(name, callback); return name; },
   off: (name: string) => listeners.delete(name),
});
vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });
vi.stubGlobal("ui", { notifications: { warn, error } });
vi.stubGlobal("CONFIG", { statusEffects: [{ id: "prone", name: "Prone", img: "prone.svg" }] });
vi.stubGlobal("foundry", { applications: { api: { DialogV2: { confirm } } } });

class MockActor {
   type = "character";
   name = "Ganger";
   img = "profile.png";
   hasPlayerOwner = false;
   statuses = new Set<string>();
   system = { health: { stun: { value: 1 }, physical: { value: 2 }, overflow: { value: 0 } } };
   uuid: string;
   constructor(id: string) { this.uuid = `Scene.scene.Token.${id}.Actor.actor`; }
   update = vi.fn(async (changes: Record<string, number>) => {
      for (const [path, value] of Object.entries(changes)) {
         const field = path.split(".")[2];
         if (field === "stun" || field === "physical" || field === "overflow") {
            this.system.health[field].value = value;
         }
      }
      listeners.get("updateToken")?.();
   });
   toggleStatusEffect = vi.fn(async (id: string, options: { active: boolean }) => {
      if (options.active) this.statuses.add(id);
      else this.statuses.delete(id);
      listeners.get("createActiveEffect")?.();
   });
}

function token(id: string, actor: MockActor, name: string) {
   return { id, actor, name, texture: { src: `${id}.png` }, document: { hidden: false }, center: { x: 100, y: 200 } };
}

let first: MockActor;
let second: MockActor;
let tokens: ReturnType<typeof token>[];

beforeEach(() => {
   first = new MockActor("first");
   second = new MockActor("second");
   const player = new MockActor("player");
   player.hasPlayerOwner = true;
   const vehicle = new MockActor("vehicle");
   vehicle.type = "mechanical";
   tokens = [token("first", first, "Ganger 1"), token("second", second, "Ganger 2"),
      token("player", player, "Player"), token("vehicle", vehicle, "Vehicle")];
   vi.stubGlobal("canvas", {
      ready: true, scene: { id: "scene", name: "Alley", tokens: { contents: tokens } },
      tokens: { get: (id: string) => tokens.find((entry) => entry.id === id) },
      controls: { drawPing }, ping: broadcastPing, animatePan,
   });
});

afterEach(() => {
   cleanup();
   listeners.clear();
   vi.clearAllMocks();
});

describe("NPC scene manager", () => {
   it("pans to the current token position and offers private and public pings", async () => {
      render(NpcSceneManager);
      tokens[0]!.center = { x: 300, y: 400 };
      await fireEvent.click(screen.getByLabelText("Ganger 1: sr3e.npcScene.pingLocal"));
      await waitFor(() => expect(drawPing).toHaveBeenCalledWith({ x: 300, y: 400 }, expect.any(Object)));
      expect(animatePan).toHaveBeenCalledWith({ x: 300, y: 400 });
      expect(broadcastPing).not.toHaveBeenCalled();
      await fireEvent.click(screen.getByLabelText("Ganger 2: sr3e.npcScene.pingAll"));
      await waitFor(() => expect(broadcastPing).toHaveBeenCalledWith({ x: 100, y: 200 }, { pull: false, style: "pulse" }));
   });

   it("requires confirmation before publicly pinging a hidden token", async () => {
      tokens[0]!.document.hidden = true;
      confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
      render(NpcSceneManager);
      const button = screen.getByLabelText("Ganger 1: sr3e.npcScene.pingAll");
      await fireEvent.click(button);
      expect(confirm).toHaveBeenCalledOnce();
      expect(broadcastPing).not.toHaveBeenCalled();
      await fireEvent.click(button);
      await waitFor(() => expect(broadcastPing).toHaveBeenCalledOnce());
   });

   it("does not ping a removed token", async () => {
      render(NpcSceneManager);
      tokens.splice(0, 1);
      await fireEvent.click(screen.getByLabelText("Ganger 1: sr3e.npcScene.pingLocal"));
      expect(warn).toHaveBeenCalledWith("sr3e.npcScene.pingUnavailable");
      expect(drawPing).not.toHaveBeenCalled();
   });

   it("lists only scene character tokens without player owners and reacts to token and scene changes", async () => {
      render(NpcSceneManager);
      expect(screen.getByText("Ganger 1")).toBeTruthy();
      expect(screen.getByText("Ganger 2")).toBeTruthy();
      expect(screen.queryByText("Player")).toBeNull();
      expect(screen.queryByText("Vehicle")).toBeNull();
      tokens.splice(0, 1);
      listeners.get("deleteToken")?.();
      await tick();
      expect(screen.queryByText("Ganger 1")).toBeNull();
      listeners.get("canvasTearDown")?.();
      await tick();
      expect(screen.getByText("sr3e.npcScene.noScene")).toBeTruthy();
   });

   it("updates the selected synthetic actor, displays and toggles its status independently", async () => {
      render(NpcSceneManager);
      await fireEvent.change(screen.getByLabelText("Ganger 1: sr3e.npcScene.stun"), { target: { value: "5" } });
      await waitFor(() => expect(first.update).toHaveBeenCalledWith({
         "system.health.stun.value": 5,
         "system.health.penalty.value": 3,
      }));
      expect(second.update).not.toHaveBeenCalled();
      const buttons = screen.getAllByRole("button", { name: "Prone" });
      await fireEvent.click(buttons[0]!);
      await waitFor(() => expect(first.toggleStatusEffect).toHaveBeenCalledWith("prone", { active: true }));
      await waitFor(() => expect(screen.getAllByText("Prone")).toHaveLength(3));
      expect(second.statuses.size).toBe(0);
      await fireEvent.click(screen.getAllByRole("button", { name: "Prone" })[0]!);
      await waitFor(() => expect(first.toggleStatusEffect).toHaveBeenCalledWith("prone", { active: false }));
      await waitFor(() => expect(screen.getAllByText("Prone")).toHaveLength(2));
   });

   it("enforces damage limits and does not heal monitors while overflow remains", async () => {
      first.system.health.overflow.value = 1;
      first.system.health.stun.value = 10;
      first.system.health.physical.value = 10;
      render(NpcSceneManager);
      const input = screen.getByLabelText("Ganger 1: sr3e.npcScene.stun");
      await fireEvent.change(input, { target: { value: "11" } });
      expect(warn).toHaveBeenCalledWith("sr3e.npcScene.invalidDamage");
      await fireEvent.change(input, { target: { value: "5" } });
      await waitFor(() => expect(warn).toHaveBeenCalledWith("sr3e.npcScene.overflowFirst"));
      expect(first.update).not.toHaveBeenCalled();
      await waitFor(() => expect((input as HTMLInputElement).value).toBe("10"));
      await fireEvent.change(screen.getByLabelText("Ganger 1: sr3e.npcScene.overflow"), { target: { value: "0" } });
      await waitFor(() => expect(first.system.health.overflow.value).toBe(0));
      await fireEvent.change(input, { target: { value: "5" } });
      await waitFor(() => expect(first.system.health.stun.value).toBe(5));
   });
});
