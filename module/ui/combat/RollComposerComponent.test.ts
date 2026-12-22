// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RollComposerComponent from "./RollComposerComponent.svelte";
import type { ProcedureSetup } from "../../services/combat/procedures/simpleSetups";

const execute = vi.hoisted(() => vi.fn().mockResolvedValue({ succeeded: true }));
vi.mock("../../services/combat/orchestration/executeProcedure", () => ({ executeProcedure: execute }));

beforeEach(() => {
    vi.stubGlobal("Hooks", { on: vi.fn(), off: vi.fn() });
    vi.stubGlobal("CONFIG", { SR3E: {
        DICE_POOLS: {}, ATTRIBUTES: { charisma: "Charisma" },
        COMMON: {
            baseDice: "Base dice",
            linkedDefaultAttribute: "Linked attribute",
            defaultAttributeUnavailable: "The linked attribute is unavailable.",
        },
    } });
    vi.stubGlobal("game", { i18n: { localize: (key: string) => key }, user: { targets: new Set() } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("RollComposerComponent", () => {
    it("settles when no targets exist", async () => {
        render(RollComposerComponent);

        await tick();

        expect(document.querySelector(".roll-composer-overlay")).toBeNull();
    });

    it("finishes closing before executing a roll that can open a follow-up composer", async () => {
        let finishClose!: () => void;
        const close = vi.fn(() => new Promise<void>((resolve) => { finishClose = resolve; }));
        const { component } = render(RollComposerComponent, { props: { onClose: close } });
        if (!("open" in component) || typeof component.open !== "function") throw new Error("Missing composer open function");
        const setup: ProcedureSetup = {
            kind: "spellcasting",
            title: "Spell",
            rollState: { dice: 2, poolDice: 0, karmaDice: 0, targetNumber: 4, modifiers: [] },
            lockPriority: "advanced",
            selfPublish: true,
            defenseHint: null,
            exportFn: vi.fn(),
            commitFn: vi.fn(),
        };
        component.open(setup);
        await tick();

        await fireEvent.click(screen.getByRole("button", { name: "Roll" }));
        await waitFor(() => expect(close).toHaveBeenCalledOnce());
        expect(execute).not.toHaveBeenCalled();
        finishClose();
        await waitFor(() => expect(execute).toHaveBeenCalledOnce());
    });

    it("offers only grouped alternatives and rolls an open test with the selected default", async () => {
        vi.stubGlobal("foundry", { utils: {
            getProperty: (value: Record<string, unknown>, path: string) =>
                path.split(".").reduce<unknown>((current, key) => (current as Record<string, unknown> | undefined)?.[key], value),
        } });
        const skills = [
            { id: "target", name: "Rifles", type: "skill", system: { skillType: "active", activeSkill: { value: 0, linkedAttribute: "quickness", skillGroup: "guns" } } },
            { id: "related", name: "Pistols", type: "skill", system: { skillType: "active", activeSkill: { value: 4, linkedAttribute: "strength", skillGroup: "guns", specializations: [{ name: "Heavy", value: 6 }] } } },
            { id: "other", name: "Stealth", type: "skill", system: { skillType: "active", activeSkill: { value: 5, linkedAttribute: "quickness", skillGroup: "stealth" } } },
        ];
        const actor = {
            id: "default-test", uuid: "Actor.default-test", documentName: "Actor",
            system: { karma: { karmaPool: { value: 0 } }, attributes: { quickness: { value: 5 } }, dicePools: { combat: { value: 6 } } },
            items: { contents: skills, get: (id: string) => skills.find(skill => skill.id === id) },
            getFlag: () => undefined, update: vi.fn().mockResolvedValue(undefined),
        };
        const { component } = render(RollComposerComponent, { props: { actor } });
        const setup: ProcedureSetup = {
            kind: "skill", title: "Rifles", openTest: true, openRoll: true,
            rollState: { dice: 0, poolDice: 0, karmaDice: 0, targetNumber: 8, modifiers: [] },
            lockPriority: "simple", selfPublish: true, defenseHint: null,
            defaultingAttributeKey: "quickness", defaultingExcludeSkillId: "target",
            exportFn: vi.fn(), commitFn: vi.fn(),
        };
        component.open(setup);
        await tick();
        await fireEvent.change(screen.getByRole("combobox"), { target: { value: "true" } });
        const picker = screen.getAllByRole("combobox")[1]!;
        expect(picker.textContent).toContain("Pistols");
        expect(picker.textContent).not.toContain("Stealth");
        await fireEvent.change(picker, { target: { value: "related::0" } });
        expect(screen.getByText("Open test: subtract 3 from the highest die.")).toBeTruthy();
        expect(screen.getByRole("button", { name: /Add dice pool/ })).toBeTruthy();
        await fireEvent.click(screen.getByRole("button", { name: "Roll" }));
        await waitFor(() => expect(execute).toHaveBeenCalledOnce());
        expect(execute.mock.calls[0]?.[2].rollState).toMatchObject({
            dice: 6, modifiers: [expect.objectContaining({ name: "defaulting-spec", value: 3, poolCap: 2 })],
        });
    });

    it("keeps a missing active skill in defaulting mode and lets the player choose an alternative", async () => {
        vi.stubGlobal("foundry", { utils: {
            getProperty: (value: Record<string, unknown>, path: string) =>
                path.split(".").reduce<unknown>((current, key) => (current as Record<string, unknown> | undefined)?.[key], value),
        } });
        const skills = [
            { id: "related", name: "Pistols", type: "skill", system: { skillType: "active", activeSkill: { value: 3, linkedAttribute: "quickness", specializations: [] } } },
            { id: "other", name: "Stealth", type: "skill", system: { skillType: "active", activeSkill: { value: 5, linkedAttribute: "strength", specializations: [] } } },
        ];
        const actor = {
            id: "default-test", uuid: "Actor.default-test", documentName: "Actor",
            system: { karma: { karmaPool: { value: 0 } }, attributes: { quickness: { value: 5 } }, dicePools: { combat: { value: 6 } } },
            items: { contents: skills, get: (id: string) => skills.find(skill => skill.id === id) },
            getFlag: () => undefined, update: vi.fn().mockResolvedValue(undefined),
        };
        const { component } = render(RollComposerComponent, { props: { actor } });
        const setup: ProcedureSetup = {
            kind: "skill", title: "Rifles", openTest: true, openRoll: true,
            rollState: { dice: 0, poolDice: 0, karmaDice: 0, targetNumber: 4, modifiers: [] },
            lockPriority: "simple", selfPublish: true, defenseHint: null,
            defaultingAttributeKey: "quickness", defaultingExcludeSkillId: null,
            defaultingRequired: true, exportFn: vi.fn(), commitFn: vi.fn(),
        };
        component.open(setup);
        await tick();

        const picker = screen.getByRole("combobox");
        expect(picker.textContent).toContain("Pistols");
        expect(picker.textContent).not.toContain("Stealth");
        await fireEvent.change(picker, { target: { value: "related" } });
        expect(screen.getByText("Base dice: 3")).toBeTruthy();
        await fireEvent.click(screen.getByRole("button", { name: "Roll" }));
        await waitFor(() => expect(execute).toHaveBeenCalledOnce());
        expect(execute.mock.calls[0]?.[2].rollState).toMatchObject({
            dice: 3, modifiers: [expect.objectContaining({ name: "defaulting-skill", value: 2, poolCap: 1 })],
        });
    });

    it.each([
        { attributes: { charisma: { value: 4, mod: 2 } }, dice: 6, available: true },
        { attributes: {}, dice: 0, available: false },
    ])("shows and uses the actual linked attribute rating ($dice dice)", async ({ attributes, dice, available }) => {
        vi.stubGlobal("foundry", { utils: {
            getProperty: (value: Record<string, unknown>, path: string) =>
                path.split(".").reduce<unknown>((current, key) => (current as Record<string, unknown> | undefined)?.[key], value),
        } });
        const actor = {
            id: "charisma-test", uuid: "Actor.charisma-test", documentName: "Actor",
            system: { karma: { karmaPool: { value: 0 } }, attributes, dicePools: {} },
            items: { contents: [] },
            getFlag: () => undefined, update: vi.fn().mockResolvedValue(undefined),
        };
        const { component } = render(RollComposerComponent, { props: { actor } });
        component.open({
            kind: "skill", title: "Gebräuche",
            rollState: { dice: 4, poolDice: 0, karmaDice: 0, targetNumber: 4, modifiers: [] },
            lockPriority: "simple", selfPublish: true, defenseHint: null,
            defaultingAttributeKey: "charisma", defaultingRequired: true,
            exportFn: vi.fn(), commitFn: vi.fn(),
        });
        await tick();

        expect(screen.getByText(`Base dice: ${dice}`)).toBeTruthy();
        expect(screen.getByRole("option", { name: `Linked attribute: Charisma (${dice})` })).toBeTruthy();
        const button = screen.getByRole("button", { name: "Roll" }) as HTMLButtonElement;
        if (available) {
            expect(button.disabled).toBe(false);
            await fireEvent.click(button);
            await waitFor(() => expect(execute).toHaveBeenCalledOnce());
            expect(execute.mock.calls[0]?.[2].rollState).toMatchObject({
                dice: 6, modifiers: [expect.objectContaining({ name: "defaulting-attribute", value: 4, forbidPool: true })],
            });
        } else {
            expect(button.disabled).toBe(true);
            expect(screen.getByText("The linked attribute is unavailable.")).toBeTruthy();
        }
    });
});
