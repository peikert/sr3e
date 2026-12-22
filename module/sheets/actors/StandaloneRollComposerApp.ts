import { mount } from "svelte";
import RollComposerComponent from "../../ui/combat/RollComposerComponent.svelte";
import { SvelteDialogApp } from "../../foundry/applications/SvelteDialogApp";
import { composerActorKey } from "../../services/combat/procedures/composerService.svelte";
import type { ProcedureSetup } from "../../services/combat/procedures/simpleSetups";

type ComposerExports = { open: (setup: ProcedureSetup) => void };

export class StandaloneRollComposerApp extends SvelteDialogApp {
    static readonly apps = new Map<string, StandaloneRollComposerApp>();

    #actor: Actor;
    #actorKey: string;
    #pendingSetup: ProcedureSetup | null = null;
    #composer?: ComposerExports;
    #rendering = false;
    #resizeObserver?: ResizeObserver;

    constructor(actor: Actor) {
        super({
            id: `sr3e-roll-composer-${foundry.utils.randomID()}`,
            window: { title: `${game.i18n.localize("sr3e.common.rollComposer")} — ${actor.name ?? ""}` },
        });
        this.#actor = actor;
        this.#actorKey = composerActorKey(actor);
    }

    static open(actor: Actor, setup: ProcedureSetup): StandaloneRollComposerApp {
        const key = composerActorKey(actor);
        let app = StandaloneRollComposerApp.apps.get(key);
        if (!app) {
            app = new StandaloneRollComposerApp(actor);
            StandaloneRollComposerApp.apps.set(key, app);
        }
        app.openSetup(setup);
        if (app.rendered) {
            app.bringToTop();
        } else if (!app.#rendering) {
            app.#rendering = true;
            const current = app;
            void Promise.resolve(app.render(true)).catch((error: unknown) => {
                if (StandaloneRollComposerApp.apps.get(key) === current) StandaloneRollComposerApp.apps.delete(key);
                console.error("SR3E | Could not open roll composer", error);
                ui.notifications.error(game.i18n.localize("sr3e.common.rollComposerOpenFailed"));
            }).finally(() => { current.#rendering = false; });
        }
        return app;
    }

    static override DEFAULT_OPTIONS = {
        id: "sr3e-roll-composer",
        tag: "div",
        classes: ["sr3e", "standalone-roll-composer"],
        window: { resizable: true },
        position: { width: 320, height: "auto" },
    };

    openSetup(setup: ProcedureSetup): void {
        if (this.#composer) this.#composer.open(setup);
        else this.#pendingSetup = setup;
    }

    protected mountSvelteApp(target: HTMLElement) {
        this.#resizeObserver?.disconnect();
        this.#resizeObserver = new ResizeObserver(() => {
            if (this.rendered && !this.minimized && this.position.height === "auto") this.setPosition({});
        });
        this.#resizeObserver.observe(target);

        const composer = mount(RollComposerComponent, {
            target,
            props: {
                actor: this.#actor,
                actorId: this.#actorKey,
                onClose: async () => { await this.close(); },
                shouldClearState: () => {
                    const current = StandaloneRollComposerApp.apps.get(this.#actorKey);
                    return !current || current === this;
                },
            },
        });
        const open = composer.open;
        if (typeof open !== "function") throw new Error("SR3E | Roll composer did not export its open function.");
        this.#composer = { open: (setup) => open(setup) };
        if (this.#pendingSetup) {
            composer.open(this.#pendingSetup);
            this.#pendingSetup = null;
        }
        return composer;
    }

    override async _tearDown(options: DeepPartial<RenderOptions>): Promise<void> {
        this.#resizeObserver?.disconnect();
        this.#resizeObserver = undefined;
        await super._tearDown(options);
    }

    override async close(options?: DeepPartial<foundry.applications.api.ApplicationV2.ClosingOptions>): Promise<this> {
        if (StandaloneRollComposerApp.apps.get(this.#actorKey) === this) StandaloneRollComposerApp.apps.delete(this.#actorKey);
        return super.close(options);
    }
}
