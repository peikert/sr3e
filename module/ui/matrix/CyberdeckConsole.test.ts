// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tick } from "svelte";
import CyberdeckConsole from "./CyberdeckConsole.svelte";

const mocks = vi.hoisted(() => ({
    buildSkillSetup: vi.fn(),
    openComposer: vi.fn(),
    hasComposerForActor: vi.fn(() => true),
}));
vi.mock("../../services/combat/procedures/simpleSetups", () => ({
    buildSkillSetup: mocks.buildSkillSetup,
    buildCyberdeckStatSetup: vi.fn(),
}));
vi.mock("../../services/combat/procedures/composerService.svelte", () => ({
    openComposer: mocks.openComposer,
    hasComposerForActor: mocks.hasComposerForActor,
}));

const listeners = new Map<string, (item: any) => void>();
const warn = vi.fn();
vi.stubGlobal("Hooks", {
    on: (name: string, callback: (item: any) => void) => { listeners.set(name, callback); return name; },
    off: (name: string) => listeners.delete(name),
});
vi.stubGlobal("game", { i18n: { localize: (key: string) => key }, user: { targets: new Set() }, users: { activeGM: { id: "gm" } } });
vi.stubGlobal("ui", { notifications: { warn, error: vi.fn() } });
vi.stubGlobal("CONFIG", { SR3E: { CYBERDECK: {
    bod: "bod", evasion: "evasion", masking: "masking", sensor: "sensor",
    detectionFactor: "detection", hardening: "hardening", ioSpeed: "io", responseIncrease: "response",
} } });

function fixture(programSize = 5, activeMax = 5) {
    class Document {}
    const deck = Object.assign(new Document(), {
        id: "deck", type: "cyberdeck", name: "Deck",
        system: { jackedIn: true, memory: { storage: { max: 10 }, active: { max: activeMax } } },
    });
    const program = Object.assign(new Document(), {
        id: "program", type: "matrixprogram", name: "Utility",
        system: { deckId: "", loaded: false, size: programSize, utilityType: "readWrite", tnModifier: { value: -3 } },
        update: vi.fn(async (changes: Record<string, unknown>) => {
            for (const [path, value] of Object.entries(changes)) {
                Object.assign(program.system, { [path.replace("system.", "")]: value });
            }
            listeners.get("updateItem")?.(program);
        }),
    });
    const skill = Object.assign(new Document(), { id: "skill", type: "skill", name: "Computer", system: { skillType: "active", activeSkill: { specializations: [] as Array<{ name: string }> } } });
    const items = Object.assign([deck, program, skill], {
        get: (id: string) => [deck, program, skill].find((item) => item.id === id),
        contents: [deck, program, skill],
    });
    const flags: Record<string, unknown> = {};
    const actor = Object.assign(new Document(), {
        id: "actor", uuid: "Actor.actor", items,
        getFlag: vi.fn((_scope: string, key: string) => flags[key]),
        setFlag: vi.fn(async (_scope: string, key: string, value: unknown) => { flags[key] = value; listeners.get("updateActor")?.(actor); }),
        unsetFlag: vi.fn(async (_scope: string, key: string) => { delete flags[key]; listeners.get("updateActor")?.(actor); }),
        sheet: { render: vi.fn(), bringToTop: vi.fn() },
    });
    Object.assign(deck, { parent: actor });
    Object.assign(program, { parent: actor });
    Object.assign(skill, { parent: actor });
    return { actor, deck, program, skill };
}

afterEach(() => {
    cleanup();
    listeners.clear();
    vi.clearAllMocks();
});

describe("CyberdeckConsole", () => {
    it("assigns, loads and removes a program while updating both memory displays", async () => {
        const { actor, deck, program } = fixture();
        const flags = { "sr3-compendium": { matrixUtility: { englishName: "Read/Write", multiplier: "2" } } };
        Object.assign(program, { flags });
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.assign"));
        await tick();
        expect(program.system.deckId).toBe("deck");
        expect(screen.getByText("sr3e.deckConsole.storage: 5 / 10 Mp")).toBeTruthy();
        await fireEvent.click(screen.getByText("sr3e.deckConsole.load"));
        await tick();
        expect(program.system.loaded).toBe(true);
        expect(program.system.utilityType).toBe("readWrite");
        expect(program).toHaveProperty("flags", flags);
        expect(screen.getByText("sr3e.deckConsole.active: 5 / 5 Mp")).toBeTruthy();
        await fireEvent.click(screen.getByText("sr3e.deckConsole.remove"));
        await tick();
        expect(program.system).toMatchObject({ deckId: "", loaded: false });
        expect(screen.getByText("sr3e.deckConsole.active: 0 / 5 Mp")).toBeTruthy();
    });

    it("updates Detection Factor as a Sleaze program is loaded and unloaded", async () => {
        const { actor, deck, program } = fixture();
        Object.assign(deck.system, { persona: { masking: 5 }, derived: { detectionFactor: 99 } });
        Object.assign(program, { flags: { "sr3-compendium": { matrixUtility: { englishName: "Sleaze" } } } });
        Object.assign(program.system, { utilityType: "", isSleaze: true, rating: 8 });
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });

        const detection = () => screen.getByText("detection").parentElement?.querySelector("strong")?.textContent;
        expect(detection()).toBe("3");
        await fireEvent.click(screen.getByText("sr3e.deckConsole.assign"));
        await fireEvent.click(screen.getByText("sr3e.deckConsole.load"));
        expect(detection()).toBe("7");
        expect(program.system).toMatchObject({ isSleaze: true, utilityType: "" });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.unload"));
        expect(detection()).toBe("3");
    });

    it("rejects unknown sizes and active-memory overflow", async () => {
        const { actor, deck, program } = fixture(0, 4);
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.assign"));
        expect(warn).toHaveBeenCalledWith("sr3e.deckConsole.sizeRequired");
        expect(program.update).not.toHaveBeenCalled();
        program.system.size = 5;
        listeners.get("updateItem")?.(program);
        await tick();
        await fireEvent.click(screen.getByText("sr3e.deckConsole.assign"));
        await tick();
        await fireEvent.click(screen.getByText("sr3e.deckConsole.load"));
        expect(warn).toHaveBeenCalledWith("sr3e.deckConsole.activeFull");
        expect(program.system.loaded).toBe(false);
    });

    it.each([3, -3])("starts a skill test with utility modifier %i as a reduction and hacking pool", async (modifier) => {
        const { actor, deck, program } = fixture();
        program.system.tnModifier.value = modifier;
        mocks.buildSkillSetup.mockReturnValue({ rollState: { modifiers: [] }, defenseHint: {} });
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.assign"));
        await tick();
        await fireEvent.click(screen.getByText("sr3e.deckConsole.load"));
        await tick();
        expect(screen.getByRole("option", { name: "Utility (-3)" })).toBeTruthy();
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.skill"), { target: { value: "skill" } });
        await fireEvent.input(screen.getByLabelText("sr3e.deckConsole.target"), { target: { value: "9" } });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.utility"), { target: { value: "program" } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.roll"));
        expect(mocks.buildSkillSetup).toHaveBeenCalledWith(
            actor,
            "skill",
            null,
            "sr3e.deckConsole.operations.editFile — sr3e.deckConsole.targets.file",
            9,
        );
        expect(mocks.openComposer).toHaveBeenCalledWith(expect.objectContaining({
            initialPoolKey: "hacking", actionCost: "simple", defenseHint: null,
            rollState: { modifiers: [{ id: "program-program", name: "Utility", value: -3 }] },
        }), actor);
        expect(actor.sheet.bringToTop).toHaveBeenCalledOnce();
    });

    it("remembers a character's skill and specialization by name across reopening and reordering", async () => {
        const { actor, deck, skill } = fixture();
        skill.system.activeSkill.specializations = [{ name: "Decking" }, { name: "Programming" }];
        mocks.buildSkillSetup.mockReturnValue({ rollState: { modifiers: [] }, defenseHint: {} });
        const first = render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.skill"), { target: { value: "skill" } });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.specialization"), { target: { value: "Decking" } });
        await waitFor(() => expect(actor.getFlag("sr3e", "matrixConsoleSkill")).toEqual({
            skillId: "skill", specialization: "Decking",
        }));
        first.unmount();
        skill.system.activeSkill.specializations.reverse();

        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        expect((screen.getByLabelText("sr3e.deckConsole.skill") as HTMLSelectElement).value).toBe("skill");
        expect((screen.getByLabelText("sr3e.deckConsole.specialization") as HTMLSelectElement).value).toBe("Decking");
        await fireEvent.click(screen.getByText("sr3e.deckConsole.roll"));
        expect(mocks.buildSkillSetup).toHaveBeenCalledWith(actor, "skill", 1, expect.any(String), 4);
    });

    it("falls back to the base skill if a saved specialization was deleted", async () => {
        const { actor, deck } = fixture();
        await actor.setFlag("sr3e", "matrixConsoleSkill", { skillId: "skill", specialization: "Deleted" });
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        expect((screen.getByLabelText("sr3e.deckConsole.skill") as HTMLSelectElement).value).toBe("skill");
        expect((screen.getByLabelText("sr3e.deckConsole.specialization") as HTMLSelectElement).value).toBe("");
    });

    it("offers only loaded utilities matching the selected operation and clears a previous selection", async () => {
        const { actor, deck, program } = fixture();
        Object.assign(program, { name: "Analysis" });
        Object.assign(program.system, { deckId: "deck", loaded: true, utilityType: "analysis" });
        const extra = (id: string, name: string, utilityType: string, loaded: boolean) => ({
            id, name, type: "matrixprogram", parent: actor,
            system: { deckId: "deck", loaded, utilityType, size: 1, tnModifier: { value: -2 } },
        });
        actor.items.push(extra("browse", "Browse", "browse", true) as never);
        actor.items.push(extra("untyped", "Unassigned", "", true) as never);
        actor.items.push(extra("unloaded", "Unloaded Browse", "browse", false) as never);
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });

        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.operationTarget"), { target: { value: "host" } });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.operation"), { target: { value: "analyzeHost" } });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.utility"), { target: { value: "program" } });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.operation"), { target: { value: "searchResource" } });
        const utility = screen.getByLabelText("sr3e.deckConsole.utility") as HTMLSelectElement;
        expect(utility.value).toBe("");
        expect(within(utility).getByRole("option", { name: "Browse (-2)" })).toBeTruthy();
        expect(within(utility).queryByRole("option", { name: /Analysis|Unassigned|Unloaded/ })).toBeNull();
        expect(screen.getByText(/sr3e.deckConsole.subsystems.index · sr3e.deckConsole.utilities.browse/)).toBeTruthy();
    });

    it.each([
        ["readWrite", "file", "editFile"],
        ["decrypt", "file", "decryptFile"],
        ["browse", "host", "searchResource"],
        ["scan", "decker", "locateDecker"],
        ["deception", "host", "logoff"],
        ["commlink", "commlink", "tapCall"],
        ["analysis", "host", "analyzeHost"],
        ["spoof", "device", "editPeripheral"],
    ])("recognizes the imported %s utility for %s / %s", async (type, target, operation) => {
        const { actor, deck, program } = fixture();
        Object.assign(program, { flags: { "sr3-compendium": { matrixUtility: { englishName: "Template" } } } });
        Object.assign(program.system, { deckId: "deck", loaded: true, utilityType: type });
        actor.items.push({
            id: "other", name: "Other deck", type: "matrixprogram", parent: actor,
            system: { deckId: "another-deck", loaded: true, utilityType: type, size: 1, tnModifier: { value: -2 } },
        } as never);
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });

        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.operationTarget"), { target: { value: target } });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.operation"), { target: { value: operation } });
        const utility = screen.getByLabelText("sr3e.deckConsole.utility");
        expect(within(utility).getByRole("option", { name: "Utility (-3)" })).toBeTruthy();
        expect(within(utility).queryByRole("option", { name: /Other deck/ })).toBeNull();
    });

    it("does not suggest untyped compendium utilities or Sleaze as missing classifications", async () => {
        const { actor, deck, program } = fixture(0);
        Object.assign(program, { flags: { "sr3-compendium": { matrixUtility: { englishName: "Medic", category: "Defensive" } } } });
        Object.assign(program.system, { utilityType: "", rating: 0 });
        actor.items.push({
            id: "sleaze", name: "Sleaze", type: "matrixprogram", parent: actor,
            system: { deckId: "deck", loaded: true, utilityType: "", isSleaze: true, rating: 4, size: 1 },
            flags: { "sr3-compendium": { matrixUtility: { englishName: "Sleaze" } } },
        } as never);
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        expect(screen.getByText("sr3e.deckConsole.memoryHint")).toBeTruthy();
        expect(screen.queryByText("sr3e.deckConsole.utilityUnclassifiedPrograms")).toBeNull();
        expect(within(screen.getByLabelText("sr3e.deckConsole.utility")).queryByRole("option", { name: /Utility|Sleaze/ })).toBeNull();
        await fireEvent.click(screen.getByText("sr3e.deckConsole.assign"));
        expect(warn).toHaveBeenCalledWith("sr3e.deckConsole.sizeRequired");
    });

    it("updates matching search utilities after classifying, loading and unloading a program", async () => {
        const { actor, deck, program } = fixture();
        Object.assign(program, { name: "Browse" });
        Object.assign(program.system, { deckId: "deck", loaded: true, utilityType: "" });
        const openSheet = vi.fn();
        Object.assign(program, { sheet: { render: openSheet } });
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.operationTarget"), { target: { value: "host" } });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.operation"), { target: { value: "searchResource" } });
        const utility = screen.getByLabelText("sr3e.deckConsole.utility");
        expect(within(utility).queryByRole("option", { name: "Browse (-3)" })).toBeNull();
        expect(screen.getByText(/sr3e.deckConsole.requiredUtility: sr3e.deckConsole.utilities.browse/)).toBeTruthy();
        expect(screen.getByText(/sr3e.deckConsole.utilityNotLoaded/)).toBeTruthy();
        expect(screen.getByText(/sr3e.deckConsole.utilityUnclassifiedPrograms/)).toBeTruthy();
        const links = screen.getAllByRole("button", { name: "Browse" });
        await fireEvent.click(links[links.length - 1]);
        expect(openSheet).toHaveBeenCalledWith(true);
        await program.update({ "system.utilityType": "browse" });
        await tick();
        expect(within(utility).getByRole("option", { name: "Browse (-3)" })).toBeTruthy();
        expect(screen.getByText(/sr3e.deckConsole.utilityReady/)).toBeTruthy();
        expect(screen.queryByText(/sr3e.deckConsole.utilityUnclassifiedPrograms/)).toBeNull();
        await fireEvent.change(utility, { target: { value: "program" } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.unload"));
        await waitFor(() => expect(within(utility).queryByRole("option", { name: "Browse (-3)" })).toBeNull());
        expect((utility as HTMLSelectElement).value).toBe("");
        expect(screen.getByText(/sr3e.deckConsole.utilityNotLoaded/)).toBeTruthy();
        await fireEvent.click(screen.getByText("sr3e.deckConsole.load"));
        await waitFor(() => expect(within(utility).getByRole("option", { name: "Browse (-3)" })).toBeTruthy());
        expect(screen.getByText(/sr3e.deckConsole.utilityReady/)).toBeTruthy();
    });

    it("does not start tests while the deck is offline", async () => {
        const { actor, deck } = fixture();
        deck.system.jackedIn = false;
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.roll"));
        expect(warn).toHaveBeenCalledWith("sr3e.deckConsole.jackInFirst");
        expect(mocks.openComposer).not.toHaveBeenCalled();
    });

    it("opens the actor sheet and asks for a retry when its composer is unavailable", async () => {
        const { actor, deck } = fixture();
        mocks.hasComposerForActor.mockReturnValueOnce(false);
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.roll"));
        expect(warn).toHaveBeenCalledWith("sr3e.deckConsole.openActorSheet");
        expect(actor.sheet.render).toHaveBeenCalledWith(true);
        expect(mocks.openComposer).not.toHaveBeenCalled();
    });

    it("lists only reachable hosts and submits a request without changing the current host", async () => {
        const { actor, deck } = fixture();
        await actor.setFlag("sr3e", "matrixPlayerView", {
            runId: "run", runName: "Run", currentHostId: "a",
            hosts: [{ id: "a", name: "Entry" }, { id: "b", name: "Research" }, { id: "c", name: "Vault" }],
            links: [{ from: "a", to: "b" }, { from: "b", to: "c" }],
        });
        vi.stubGlobal("foundry", { utils: { randomID: () => "request-id" } });
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        expect(screen.getByText("Entry")).toBeTruthy();
        expect(screen.getByText("Research")).toBeTruthy();
        expect(screen.queryByText("Vault")).toBeNull();
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.navigationTarget"), { target: { value: "b" } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.navigationRequest"));
        await tick();
        expect(actor.getFlag("sr3e", "matrixMoveRequest")).toEqual({ id: "request-id", runId: "run", from: "a", to: "b" });
        expect(screen.getByText("Entry")).toBeTruthy();
        expect(screen.getByText(/sr3e.deckConsole.navigationPending/)).toBeTruthy();
    });

    it("updates the selected Matrix target, operation type and host subsystem target number", async () => {
        const { actor, deck } = fixture();
        await actor.setFlag("sr3e", "matrixPlayerView", {
            runId: "run", runName: "Run", currentHostId: "host",
            hosts: [{
                id: "host", name: "Host",
                subsystems: { access: 4, control: 7, index: 6, file: 10, periphery: 9 },
                subsystemBonus: 2,
            }, {
                id: "next", name: "Next host",
                subsystems: { access: 14, control: 7, index: 6, file: 10, periphery: 9 },
                subsystemBonus: 1,
            }],
            links: [{ from: "host", to: "next" }],
            nodes: [
                { hostId: "host", nodeId: "file", name: "Paydata", kind: "file" },
                { hostId: "host", nodeId: "device", name: "Camera", kind: "device" },
            ],
        });
        const token = (key: string) => ({
            document: {
                getFlag: (_scope: string, flag: string) =>
                    flag === "matrixMapNode" ? { runId: "run", key } : undefined,
            },
        });
        const user = (game as unknown as { user: { targets: Set<unknown> } }).user;
        user.targets = new Set([token('node:["host","file"]')]);
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        listeners.get("targetToken")?.(null);
        await tick();

        const targetType = screen.getByLabelText("sr3e.deckConsole.operationTarget") as HTMLSelectElement;
        const operation = screen.getByLabelText("sr3e.deckConsole.operation") as HTMLSelectElement;
        const targetNumber = screen.getByLabelText("sr3e.deckConsole.target") as HTMLInputElement;
        expect(screen.getByText("Paydata")).toBeTruthy();
        expect(targetType.value).toBe("file");
        expect(targetNumber.value).toBe("12");
        expect(targetNumber.disabled).toBe(true);

        await fireEvent.change(operation, { target: { value: "locateFile" } });
        await tick();
        expect(targetNumber.value).toBe("8");

        user.targets = new Set([token('node:["host","device"]')]);
        listeners.get("targetToken")?.(null);
        await tick();
        expect(screen.getByText("Camera")).toBeTruthy();
        expect(targetType.value).toBe("device");
        expect(targetNumber.value).toBe("11");

        user.targets = new Set();
        listeners.get("targetToken")?.(null);
        await tick();
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.navigationTarget"), { target: { value: "next" } });
        await fireEvent.change(targetType, { target: { value: "host" } });
        await tick();
        await fireEvent.change(operation, { target: { value: "logonHost" } });
        await tick();
        expect(targetNumber.value).toBe("15");
        mocks.buildSkillSetup.mockReturnValue({ rollState: { modifiers: [] }, defenseHint: {} });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.skill"), { target: { value: "skill" } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.roll"));
        expect(mocks.openComposer).toHaveBeenCalledWith(expect.objectContaining({
            matrixLogin: { runId: "run", hostId: "next", fromHostId: "host", deckId: "deck" },
        }), actor);
    });

    it("attaches Matrix context to a connected-host search roll", async () => {
        const { actor, deck } = fixture();
        await actor.setFlag("sr3e", "matrixPlayerView", {
            runId: "run", runName: "Run", currentHostId: "host",
            hosts: [{ id: "host", name: "Host", subsystems: { index: 6 } }],
            links: [],
        });
        mocks.buildSkillSetup.mockReturnValue({ rollState: { modifiers: [] }, defenseHint: {} });
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });

        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.operationTarget"), { target: { value: "host" } });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.operation"), { target: { value: "locateHost" } });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.skill"), { target: { value: "skill" } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.roll"));

        expect(mocks.openComposer).toHaveBeenCalledWith(expect.objectContaining({
            matrixHostSearch: { runId: "run", fromHostId: "host" },
        }), actor);
    });

    it.each(["file", "device"] as const)("prepares a %s search with its Browse utility", async (category) => {
        const { actor, deck, program } = fixture();
        Object.assign(program, { name: "Browse" });
        Object.assign(program.system, { deckId: "deck", loaded: true, utilityType: "browse" });
        await actor.setFlag("sr3e", "matrixPlayerView", {
            runId: "run", runName: "Run", currentHostId: "host",
            hosts: [{ id: "host", name: "Host", subsystems: { index: 6 } }], links: [],
        });
        (game as unknown as { user: { targets: Set<unknown> } }).user.targets = new Set([{
            document: { getFlag: (_scope: string, key: string) => key === "matrixHostToken"
                ? { runId: "run", hostId: "host" } : undefined },
        }]);
        mocks.buildSkillSetup.mockReturnValue({ rollState: { modifiers: [] }, defenseHint: {} });
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        listeners.get("targetToken")?.(null);
        await tick();
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.operation"), { target: { value: "searchResource" } });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.skill"), { target: { value: "skill" } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.roll"));
        expect(warn).toHaveBeenCalledWith("sr3e.deckConsole.resourceSearchQueryRequired");
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.resourceSearchCategory"), { target: { value: category } });
        await fireEvent.input(screen.getByLabelText("sr3e.deckConsole.resourceSearchQuery"), { target: { value: " Camera " } });
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.utility"), { target: { value: "program" } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.roll"));
        expect(mocks.openComposer).toHaveBeenCalledWith(expect.objectContaining({
            actionCost: "complex",
            matrixResourceSearch: { runId: "run", hostId: "host", deckId: "deck", category, query: "Camera" },
            rollState: { modifiers: [{ id: "program-program", name: "Browse", value: -3 }] },
        }), actor);
        expect(mocks.buildSkillSetup).toHaveBeenCalledWith(actor, "skill", null, expect.any(String), 6);
    });

    it("uses the player's targeted Jackpoint for the initial login test", async () => {
        const { actor, deck } = fixture();
        await actor.setFlag("sr3e", "matrixPlayerView", {
            runId: "run", runName: "Run", currentHostId: "", loggedIn: false,
            hosts: [], links: [],
            nodes: [{
                hostId: "hidden", nodeId: "jackpoint", name: "Jackpoint", kind: "access",
                subsystems: { access: 11, index: 12 }, subsystemBonus: 2,
            }],
        });

        const target = {
            document: {
                getFlag: (_scope: string, flag: string) => flag === "matrixMapNode"
                    ? { runId: "run", key: 'node:["hidden","jackpoint"]' }
                    : undefined,
            },
        };
        (game as unknown as { user: { targets: Set<unknown> } }).user.targets = new Set([target]);
        mocks.buildSkillSetup.mockReturnValue({ rollState: { modifiers: [] }, defenseHint: {} });
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        listeners.get("targetToken")?.(null);
        await tick();

        expect(screen.getAllByText("Jackpoint").length).toBeGreaterThan(0);
        expect((screen.getByLabelText("sr3e.deckConsole.operationTarget") as HTMLSelectElement).value).toBe("access");
        expect((screen.getByLabelText("sr3e.deckConsole.target") as HTMLInputElement).value).toBe("13");
        expect((screen.getByLabelText("sr3e.deckConsole.operation") as HTMLSelectElement).value).toBe("logonAccess");

        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.skill"), { target: { value: "skill" } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.roll"));
        expect(mocks.openComposer).toHaveBeenCalledWith(expect.objectContaining({
            matrixLogin: { runId: "run", hostId: "hidden", nodeId: "jackpoint", deckId: "deck" },
        }), actor);
    });

    it("allows a designated device entry using the controlling host's access rating", async () => {
        const { actor, deck } = fixture();
        await actor.setFlag("sr3e", "matrixPlayerView", {
            runId: "run", runName: "Run", currentHostId: "", loggedIn: false,
            hosts: [], links: [], nodes: [{
                hostId: "hidden", nodeId: "device", name: "Console", kind: "device",
                directHostEntry: true, subsystems: { access: 11, index: 12 }, subsystemBonus: 2,
            }],
        });
        (game as unknown as { user: { targets: Set<unknown> } }).user.targets = new Set([{
            document: { getFlag: (_scope: string, key: string) => key === "matrixMapNode"
                ? { runId: "run", key: 'node:["hidden","device"]' } : undefined },
        }]);
        mocks.buildSkillSetup.mockReturnValue({ rollState: { modifiers: [] }, defenseHint: {} });
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        listeners.get("targetToken")?.(null);
        await tick();
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.operation"), { target: { value: "logonDevice" } });
        expect((screen.getByLabelText("sr3e.deckConsole.target") as HTMLInputElement).value).toBe("13");
        await fireEvent.change(screen.getByLabelText("sr3e.deckConsole.skill"), { target: { value: "skill" } });
        await fireEvent.click(screen.getByText("sr3e.deckConsole.roll"));
        expect(mocks.openComposer).toHaveBeenCalledWith(expect.objectContaining({
            matrixLogin: { runId: "run", hostId: "hidden", nodeId: "device", deckId: "deck" },
        }), actor);
    });

    it("ignores GM-published targets when the player has not selected a target", async () => {
        const { actor, deck } = fixture();
        render(CyberdeckConsole, { props: { actor: actor as never, deck: deck as never } });
        await actor.setFlag("sr3e", "matrixPlayerTarget", {
            runId: "run",
            selection: { kind: "node", hostId: "hidden", nodeId: "jackpoint" },
            name: "Jackpoint",
            kind: "access",
            subsystems: { access: 11, index: 12 },
            subsystemBonus: 2,
        });
        await tick();
        expect(screen.getByText("sr3e.deckConsole.navigationNoRun")).toBeTruthy();
        expect(screen.getByText("sr3e.deckConsole.navigationNoRun")).toBeTruthy();
        expect(screen.queryByText("Jackpoint")).toBeNull();
        expect((screen.getByLabelText("sr3e.deckConsole.operationTarget") as HTMLSelectElement).value).toBe("file");
    });
});
