import { writable } from "svelte/store";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

let editMode = false;
let stagedSpent = 0;
const confirm = vi.fn();
const close = vi.fn();

vi.mock("../../utilities/StoreManager.svelte", () => ({
    StoreManager: { Instance: {
        GetFlagStore: () => writable(editMode),
        GetShallowStore: () => writable({ skill: { stagedSpent } }),
    } },
}));
vi.mock("../../ui/items/skill-editor/ActiveSkillEditorApp.svelte", () => ({ default: {} }));
vi.mock("../../ui/items/skill-editor/KnowledgeSkillEditorApp.svelte", () => ({ default: {} }));
vi.mock("../../ui/items/skill-editor/LanguageSkillEditorApp.svelte", () => ({ default: {} }));

let SkillEditorApp: typeof import("./SkillEditorApp").SkillEditorApp;

beforeAll(async () => {
    class Application {
        element = { style: {} };
        async close(): Promise<this> {
            close();
            return this;
        }
    }
    vi.stubGlobal("foundry", { applications: { api: { ApplicationV2: Application, DialogV2: { confirm } } } });
    vi.stubGlobal("game", { i18n: { localize: (key: string) => key, format: (key: string, data: { cost: string }) => `${key}: ${data.cost}` } });
    vi.stubGlobal("ui", { windows: {} });
    ({ SkillEditorApp } = await import("./SkillEditorApp"));
});

beforeEach(() => {
    editMode = false;
    stagedSpent = 0;
    confirm.mockReset();
    close.mockReset();
});

function editor() {
    const app = new SkillEditorApp({ id: "actor" } as Actor, { id: "skill" } as Item);
    app.requestCommit = vi.fn();
    return app;
}

describe("skill editor closing", () => {
    it("commits without confirmation when there is no karma cost", async () => {
        const app = editor();
        await app.close();
        expect(confirm).not.toHaveBeenCalled();
        expect(app.requestCommit).toHaveBeenCalledOnce();
        expect(close).toHaveBeenCalledOnce();
    });

    it("does not ask for confirmation in free edit mode", async () => {
        editMode = true;
        stagedSpent = 5;
        const app = editor();
        await app.close();
        expect(confirm).not.toHaveBeenCalled();
        expect(app.requestCommit).toHaveBeenCalledOnce();
    });

    it("confirms the cost before committing and closing", async () => {
        stagedSpent = 5;
        confirm.mockResolvedValue(true);
        const app = editor();
        await app.close();
        expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ content: "SR3E.modal.confirmskillkarma: 5" }));
        expect(app.requestCommit).toHaveBeenCalledOnce();
        expect(close).toHaveBeenCalledOnce();
    });

    it.each([false, null])("keeps the editor open when confirmation returns %s", async (result) => {
        stagedSpent = 5;
        confirm.mockResolvedValue(result);
        const app = editor();
        await app.close();
        expect(app.requestCommit).not.toHaveBeenCalled();
        expect(close).not.toHaveBeenCalled();
        expect(app.element.style.visibility).not.toBe("hidden");
    });

    it("does not open a second confirmation while one is pending", async () => {
        stagedSpent = 5;
        let respond!: (value: boolean) => void;
        confirm.mockReturnValue(new Promise<boolean>(resolve => { respond = resolve; }));
        const app = editor();
        const firstClose = app.close();
        await app.close();
        expect(confirm).toHaveBeenCalledOnce();
        respond(true);
        await firstClose;
        expect(app.requestCommit).toHaveBeenCalledOnce();
        expect(close).toHaveBeenCalledOnce();
    });
});
