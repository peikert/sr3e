import { mount, unmount } from "svelte";
import MatrixHostManager from "../ui/matrix/MatrixHostManager.svelte";
import { localize } from "../services/utilities";

export class MatrixHostManagerApp extends foundry.applications.api.ApplicationV2 {
    #app?: Record<string, unknown>;
    private initialHostId = "";

    static open(hostId = ""): void {
        if (!((game.user as unknown as { isGM?: boolean } | null)?.isGM ?? false)) {
            ui.notifications.error(localize("sr3e.matrixHostManager.onlyGM"));
            return;
        }

        const appId = "sr3e-matrix-host-manager";
        const existing = Object.values(ui.windows as unknown as Record<string, foundry.applications.api.ApplicationV2>)
            .find((app) => app.id === appId);
        if (existing) {
            existing.bringToTop();
            if (hostId) Hooks.callAll("sr3eMatrixSelectHost", hostId);
            return;
        }
        const app = new MatrixHostManagerApp();
        app.initialHostId = hostId;
        app.render(true);
    }

    static override get DEFAULT_OPTIONS(): DeepPartial<foundry.applications.api.ApplicationV2.Configuration> {
        return {
            ...super.DEFAULT_OPTIONS,
            id: "sr3e-matrix-host-manager",
            classes: ["sr3e", "sheet", "matrix-host-manager"],
            window: { title: localize("sr3e.matrixHostManager.title"), resizable: true },
            position: { width: 1180, height: 820 },
        };
    }

    protected async _renderHTML(): Promise<unknown> {
        return "";
    }

    protected _replaceHTML(_result: unknown, windowContent: HTMLElement): void {
        if (this.#app) unmount(this.#app);
        this.#app = mount(MatrixHostManager, { target: windowContent, props: { initialHostId: this.initialHostId } }) as Record<string, unknown>;
        const header = this.element?.querySelector(".window-header");
        if (header && !header.querySelector("[data-sr3e-matrix-refresh]")) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "header-control icon fa-solid fa-rotate";
            button.dataset.sr3eMatrixRefresh = "true";
            button.title = localize("sr3e.matrixHostManager.refresh");
            button.ariaLabel = button.title;
            button.addEventListener("click", () => void this.render());
            header.insertBefore(button, header.querySelector(".window-title")?.nextSibling ?? null);
        }
    }

    protected async _tearDown(options: DeepPartial<RenderOptions>): Promise<void> {
        if (this.#app) {
            await unmount(this.#app);
            this.#app = undefined;
        }
        await super._tearDown(options);
    }
}

export function registerMatrixHostManagerDirectoryButton(): void {
    const addButton = (_app: unknown, html: unknown): void => {
        if (!((game.user as unknown as { isGM?: boolean } | null)?.isGM ?? false)) return;
        const root = html instanceof HTMLElement
            ? html
            : (html as { 0?: HTMLElement })[0];
        if (!root || root.querySelector("[data-sr3e-matrix-host-manager]")) return;

        const directoryContent =
            root.querySelector(".directory-header")
            ?? root.querySelector(".directory-list")
            ?? root;
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.sr3eMatrixHostManager = "true";
        button.className = "sr3e-matrix-host-manager-menu";
        const icon = document.createElement("i");
        icon.className = "fa-solid fa-network-wired";
        icon.setAttribute("aria-hidden", "true");
        button.append(icon, document.createTextNode(` ${localize("sr3e.matrixHostManager.open")}`));
        button.addEventListener("click", () => MatrixHostManagerApp.open());
        directoryContent.prepend(button);
    };

    Hooks.on("renderItemDirectory", addButton);
    Hooks.on("renderApplicationV2", (app: unknown, html: unknown) => {
        const application = app as { id?: string; constructor?: { name?: string } };
        if (application.id === "items" || application.constructor?.name === "ItemDirectory") {
            addButton(app, html);
        }
    });
}
