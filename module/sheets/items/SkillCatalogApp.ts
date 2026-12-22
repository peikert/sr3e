import { mount, unmount } from "svelte";
import SkillCatalogContent from "../../ui/items/SkillCatalogApp.svelte";
import { escapeHtml } from "../../services/utilities";
import { exportSkillCatalogMarkdown, importSkillRows, parseSkillMarkdown, parseSkillsTsv } from "../../services/skills/skillCatalogTsv";

function exportMarkdown(): void {
    const blob = new Blob([exportSkillCatalogMarkdown()], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "sr3e-skill-catalog.md";
    link.click();
    URL.revokeObjectURL(url);
}

async function importTsvText(text: string): Promise<boolean> {
    const { rows, errors } = /^\s*\|/m.test(text) ? parseSkillMarkdown(text) : parseSkillsTsv(text);
    if (errors.length > 0) {
        const list = errors.slice(0, 15).map((error) => `<li>${escapeHtml(error)}</li>`).join("");
        const proceed = rows.length > 0 && await foundry.applications.api.DialogV2.confirm({
            window: { title: "Skill import problems" },
            content: `<p>${errors.length} line(s) are invalid and will be skipped:</p><ul>${list}</ul><p>Import the ${rows.length} valid line(s)?</p>`,
            yes: { label: "Import" },
            no: { label: "Cancel" },
            modal: true,
            rejectClose: false,
        });
        if (!proceed) {
            if (rows.length === 0) ui.notifications.error(errors[0] ?? "Nothing to import.");
            return false;
        }
    }
    const summary = await importSkillRows(rows);
    ui.notifications.info(`Skill import: ${summary.created} created, ${summary.updated} updated, ${summary.unchanged} unchanged.`);
    if (summary.failed.length > 0) {
        console.warn("SR3E | Skill import failures", summary.failed);
        ui.notifications.warn(`${summary.failed.length} skill(s) could not be imported. See the console.`);
    }
    return true;
}

export class SkillCatalogApp extends foundry.applications.api.ApplicationV2 {
    #app?: Record<string, unknown>;

    static open(): void {
        const appId = "sr3e-skill-catalog";
        const existing = Object.values(ui.windows as unknown as Record<string, foundry.applications.api.ApplicationV2>)
            .find((app) => app.id === appId);
        if (existing) {
            existing.bringToTop();
            return;
        }
        new SkillCatalogApp().render(true);
    }

    static override get DEFAULT_OPTIONS(): DeepPartial<foundry.applications.api.ApplicationV2.Configuration> {
        return {
            ...super.DEFAULT_OPTIONS,
            id: "sr3e-skill-catalog",
            classes: ["sr3e", "sheet", "skill-catalog"],
            window: { title: "Skill Catalog", resizable: true },
            position: { width: 1500, height: 700 },
        };
    }

    protected async _renderHTML(): Promise<unknown> {
        return "";
    }

    protected _replaceHTML(_result: unknown, windowContent: HTMLElement): void {
        if (this.#app) unmount(this.#app);
        this.#app = mount(SkillCatalogContent, {
            target: windowContent,
        }) as Record<string, unknown>;
        this.#addHeaderButtons();
    }

    #addHeaderButtons(): void {
        const header = this.element?.querySelector(".window-header");
        if (!header || header.querySelector("[data-sr3e-skill-tsv]")) return;
        const anchor = header.querySelector(".window-title")?.nextSibling ?? null;
        const make = (icon: string, label: string, handler: () => void): HTMLButtonElement => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "header-control icon fa-solid " + icon;
            button.dataset.sr3eSkillTsv = "true";
            button.title = label;
            button.ariaLabel = label;
            button.addEventListener("click", handler);
            return button;
        };
        header.insertBefore(make("fa-file-export", "Export Markdown", () => exportMarkdown()), anchor);
        header.insertBefore(make("fa-file-import", "Import TSV or Markdown", () => void this.#pickAndImport()), anchor);
    }

    async #pickAndImport(): Promise<void> {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".tsv,.txt,.md,text/tab-separated-values,text/markdown";
        input.addEventListener("change", async () => {
            const file = input.files?.[0];
            if (!file) return;
            if (await importTsvText(await file.text())) void this.render();
        });
        input.click();
    }

    protected async _tearDown(options: DeepPartial<RenderOptions>): Promise<void> {
        if (this.#app) {
            await unmount(this.#app);
            this.#app = undefined;
        }
        await super._tearDown(options);
    }
}

export function registerSkillCatalogDirectoryButton(): void {
    const addButton = (_app: unknown, html: unknown): void => {
        if (!((game.user as unknown as { isGM?: boolean } | undefined)?.isGM ?? false)) return;
        const root = html instanceof HTMLElement
            ? html
            : (html as { 0?: HTMLElement })[0];
        if (!root || root.querySelector("[data-sr3e-skill-catalog]")) return;

        const directoryContent =
            root.querySelector(".directory-header")
            ?? root.querySelector(".directory-list")
            ?? root;

        const button = document.createElement("button");
        button.type = "button";
        button.dataset.sr3eSkillCatalog = "true";
        button.className = "sr3e-skill-catalog-menu";
        button.innerHTML = '<i class="fa-solid fa-list" aria-hidden="true"></i> Skill Catalog';
        button.addEventListener("click", () => SkillCatalogApp.open());
        directoryContent.prepend(button);
    };

    Hooks.on("renderItemDirectory", addButton);
    Hooks.on("renderApplicationV2", (app: unknown, html: unknown) => {
        const application = app as { id?: string; constructor?: { name?: string } };
        if (
            application.id === "items"
            || application.constructor?.name === "ItemDirectory"
        ) {
            addButton(app, html);
        }
    });
}
