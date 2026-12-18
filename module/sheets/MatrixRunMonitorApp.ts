import { mount, unmount } from "svelte";
import MatrixRunMonitor from "../ui/matrix/MatrixRunMonitor.svelte";
import { localize } from "../services/utilities";

export class MatrixRunMonitorApp extends foundry.applications.api.ApplicationV2 {
    #app?: Record<string, unknown>;

    static open(): void {
        if (!((game.user as unknown as { isGM?: boolean } | null)?.isGM ?? false)) {
            ui.notifications.error(localize("sr3e.matrixHostManager.onlyGM"));
            return;
        }
        const existing = Object.values(ui.windows as unknown as Record<string, foundry.applications.api.ApplicationV2>)
            .find((app) => app.id === "sr3e-matrix-run-monitor");
        if (existing) {
            existing.render(true);
            return;
        }
        new MatrixRunMonitorApp().render(true);
    }

    static override get DEFAULT_OPTIONS(): DeepPartial<foundry.applications.api.ApplicationV2.Configuration> {
        return {
            ...super.DEFAULT_OPTIONS,
            id: "sr3e-matrix-run-monitor",
            classes: ["sr3e", "sheet", "matrix-run-monitor"],
            window: { title: localize("sr3e.matrixRunMonitor.title"), resizable: true },
            position: { width: 560, height: 760 },
        };
    }

    protected async _renderHTML(): Promise<unknown> {
        return "";
    }

    protected _replaceHTML(_result: unknown, windowContent: HTMLElement): void {
        if (this.#app) unmount(this.#app);
        this.#app = mount(MatrixRunMonitor, { target: windowContent }) as Record<string, unknown>;
    }

    protected async _tearDown(options: DeepPartial<RenderOptions>): Promise<void> {
        if (this.#app) {
            await unmount(this.#app);
            this.#app = undefined;
        }
        await super._tearDown(options);
    }
}
