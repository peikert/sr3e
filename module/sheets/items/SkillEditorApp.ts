import { mount, unmount } from "svelte";
import { get } from "svelte/store";
import { FLAGS } from "../../constants/flags";
import type { SkillSession } from "../../services/karma/KarmaSpendingService";
import { localize } from "../../services/utilities";
import { StoreManager } from "../../utilities/StoreManager.svelte";
import ActiveSkillEditorApp from "../../ui/items/skill-editor/ActiveSkillEditorApp.svelte";
import KnowledgeSkillEditorApp from "../../ui/items/skill-editor/KnowledgeSkillEditorApp.svelte";
import LanguageSkillEditorApp from "../../ui/items/skill-editor/LanguageSkillEditorApp.svelte";

type SvelteApp = Record<string, unknown>;

export class SkillEditorApp extends foundry.applications.api.ApplicationV2 {
    #app?: SvelteApp;
    #actor: Actor;
    #skill: Item;
    #category?: "active" | "knowledge" | "language";
    #closing = false;
    requestCommit?: () => void;

    // ─── Static helpers ───────────────────────────────────────────────────────

    static getAppIdFor(actorId: string, skillId: string): string {
        return `sr3e-active-skill-editor-${actorId}-${skillId}`;
    }

    static getExisting(actorId: string, skillId: string): foundry.applications.api.ApplicationV2 | undefined {
        const appId = SkillEditorApp.getAppIdFor(actorId, skillId);
        return Object.values(ui.windows as unknown as Record<string, foundry.applications.api.ApplicationV2>).find(
            (app) => app.id === appId
        );
    }

    static launch(actor: Actor, skill: Item, category?: "active" | "knowledge" | "language"): SkillEditorApp {
        const existing = SkillEditorApp.getExisting(actor.id!, (skill as Record<string, any>)._id ?? skill.id!);
        if (existing) {
            existing.bringToTop();
            return existing as SkillEditorApp;
        }
        const sheet = new SkillEditorApp(actor, skill, category);
        sheet.render(true);
        return sheet;
    }

    // ─── Constructor ──────────────────────────────────────────────────────────

    constructor(actor: Actor, skill: Item, category?: "active" | "knowledge" | "language") {
        const appId = SkillEditorApp.getAppIdFor(actor.id!, (skill as Record<string, any>)._id ?? skill.id!);
        super({ id: appId });
        this.#actor = actor;
        this.#skill = skill;
        this.#category = category;
    }

    // ─── Default options ──────────────────────────────────────────────────────

    static override get DEFAULT_OPTIONS(): DeepPartial<foundry.applications.api.ApplicationV2.Configuration> {
        return {
            ...super.DEFAULT_OPTIONS,
            classes: ["sr3e", "sheet", "skill-editor"],
            window: {
                resizable: false,
            },
            position: {
                width: "auto" as unknown as number,
                height: "auto" as unknown as number,
            },
        };
    }

    override get title(): string {
        const skillLabel = localize(CONFIG.SR3E.SKILL?.skill ?? "SR3E.skill.skill");
        return `${skillLabel}: ${this.#skill.name}`;
    }

    override async close(options?: DeepPartial<foundry.applications.api.ApplicationV2.ClosingOptions>): Promise<this> {
        if (this.#closing) return this;
        this.#closing = true;
        try {
            if (this.requestCommit) {
                const storeManager = StoreManager.Instance;
                const isEditMode = get(storeManager.GetFlagStore<boolean>(this.#actor, FLAGS.ACTOR.IS_EDIT_MODE, false));
                const sessions = get(storeManager.GetShallowStore<Record<string, SkillSession>>(this.#actor, "skillKarmaRegistry", {}));
                const cost = isEditMode ? 0 : (sessions[this.#skill.id!]?.stagedSpent ?? 0);
                if (cost > 0) {
                    const confirmed = await foundry.applications.api.DialogV2.confirm({
                        window: { title: localize("SR3E.modal.confirmskillkarmatitle") },
                        content: game.i18n.format("SR3E.modal.confirmskillkarma", { cost: String(cost) }),
                        yes: { label: localize("SR3E.modal.confirmskillkarmaaccept") },
                        no: { label: localize("SR3E.modal.confirmskillkarmacancel"), default: true },
                        modal: true,
                        rejectClose: false,
                    });
                    if (!confirmed) return this;
                }
                this.requestCommit();
            }
            this.#hideImmediately();
            this.#returnFocusToActorSheet();
            return await super.close(options);
        } finally {
            this.#closing = false;
        }
    }

    // ─── Rendering lifecycle ──────────────────────────────────────────────────

    protected async _renderHTML(): Promise<unknown> {
        return "";
    }

    protected _replaceHTML(_result: unknown, windowContent: HTMLElement): void {
        if (this.#app) {
            unmount(this.#app);
            this.#app = undefined;
        }

        const skillSystem = (this.#skill.system as Record<string, any>);
        const skillType: string = this.#category ?? skillSystem.skillType ?? "active";

        const props = {
            actor: this.#actor,
            skill: this.#skill,
            app: this,
        };

        if (skillType === "active") {
            this.#app = mount(ActiveSkillEditorApp, { target: windowContent, props }) as SvelteApp;
        } else if (skillType === "knowledge") {
            this.#app = mount(KnowledgeSkillEditorApp, { target: windowContent, props }) as SvelteApp;
        } else if (skillType === "language") {
            this.#app = mount(LanguageSkillEditorApp, { target: windowContent, props }) as SvelteApp;
        }

    }

    // ─── Teardown ─────────────────────────────────────────────────────────────

    protected async _tearDown(options: DeepPartial<RenderOptions>): Promise<void> {
        this.#hideImmediately();
        this.#returnFocusToActorSheet();
        if (this.#app) {
            await unmount(this.#app);
            this.#app = undefined;
        }
        return super._tearDown(options);
    }

    #hideImmediately(): void {
        if (!this.element) return;
        this.element.style.visibility = "hidden";
        this.element.style.opacity = "0";
        this.element.style.pointerEvents = "none";
    }

    #returnFocusToActorSheet(): void {
        const actorId = this.#actor.id;
        const actorSheet = Object.values(ui.windows as unknown as Record<string, foundry.applications.api.ApplicationV2>)
            .find((app: any) => app.document?.id === actorId && app !== this);
        try {
            actorSheet?.bringToTop();
            (actorSheet as any)?.element?.focus?.();
        } catch { /* no-op */ }
    }
}

export default SkillEditorApp;
