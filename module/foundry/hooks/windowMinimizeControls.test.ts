// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { addWindowMinimizeControl } from "./windowMinimizeControls";

describe("window minimize controls", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it("adds a minimize and restore control to minimizable SR3E windows", async () => {
        vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });

        const element = document.createElement("div");
        element.className = "application sr3e";
        element.innerHTML = '<header class="window-header"><h1 class="window-title"></h1><button data-action="close"></button></header>';

        const application = {
            element,
            minimized: false,
            options: { window: { minimizable: true } },
            minimize: vi.fn(async () => { application.minimized = true; }),
            maximize: vi.fn(async () => { application.minimized = false; }),
        };

        addWindowMinimizeControl(application);
        addWindowMinimizeControl(application);

        const button = element.querySelector<HTMLButtonElement>("[data-sr3e-minimize-control]");
        expect(button).not.toBeNull();
        expect(element.querySelectorAll("[data-sr3e-minimize-control]")).toHaveLength(1);
        expect(button?.getAttribute("aria-label")).toBe("sr3e.common.minimizeWindow");

        button?.click();
        await Promise.resolve();
        expect(application.minimize).toHaveBeenCalledOnce();
        expect(button?.classList.contains("fa-window-maximize")).toBe(true);

        button?.click();
        await Promise.resolve();
        expect(application.maximize).toHaveBeenCalledOnce();
        expect(button?.classList.contains("fa-window-minimize")).toBe(true);
    });

    it("does not add controls to non-minimizable or non-SR3E windows", () => {
        const createApplication = (className: string, minimizable = true) => {
            const element = document.createElement("div");
            element.className = className;
            element.innerHTML = '<header class="window-header"></header>';
            return {
                element,
                minimized: false,
                options: { window: { minimizable } },
                minimize: vi.fn(async () => undefined),
                maximize: vi.fn(async () => undefined),
            };
        };

        const nonMinimizable = createApplication("application sr3e", false);
        const nonSr3e = createApplication("application");
        addWindowMinimizeControl(nonMinimizable);
        addWindowMinimizeControl(nonSr3e);

        expect(nonMinimizable.element.querySelector("[data-sr3e-minimize-control]")).toBeNull();
        expect(nonSr3e.element.querySelector("[data-sr3e-minimize-control]")).toBeNull();
    });

    it("measures each minimized title and updates the control after a header double-click", async () => {
        vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });

        const element = document.createElement("div");
        element.className = "application sr3e";
        element.innerHTML = '<header class="window-header"><h1 class="window-title">Long name</h1></header>';
        document.body.append(element);
        const measure = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(345);
        const application = {
            element,
            minimized: false,
            options: { window: { minimizable: true } },
            minimize: vi.fn(async () => undefined),
            maximize: vi.fn(async () => undefined),
        };
        addWindowMinimizeControl(application);

        const header = element.querySelector(".window-header");
        header?.addEventListener("dblclick", () => { application.minimized = true; });
        header?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
        await Promise.resolve();

        const button = element.querySelector("[data-sr3e-minimize-control]");
        expect(element.style.getPropertyValue("--minimized-width")).toBe("345px");
        expect(button?.classList.contains("fa-window-maximize")).toBe(true);
        expect(button?.getAttribute("aria-label")).toBe("sr3e.common.restoreWindow");
        measure.mockRestore();
        element.remove();
    });

    it("prevents overlapping transitions and ignores button double-clicks", () => {
        vi.stubGlobal("game", { i18n: { localize: (key: string) => key } });
        const element = document.createElement("div");
        element.className = "application sr3e";
        element.innerHTML = '<header class="window-header"><h1 class="window-title">Name</h1></header>';
        const application = {
            element,
            minimized: true,
            options: { window: { minimizable: true } },
            minimize: vi.fn(async () => undefined),
            maximize: vi.fn(async () => undefined),
        };
        addWindowMinimizeControl(application);
        const header = element.querySelector(".window-header");
        const foundryDoubleClick = vi.fn();
        header?.addEventListener("dblclick", foundryDoubleClick);
        const button = element.querySelector<HTMLButtonElement>("[data-sr3e-minimize-control]");

        element.classList.add("minimizing");
        button?.click();
        header?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
        expect(application.maximize).not.toHaveBeenCalled();
        expect(foundryDoubleClick).not.toHaveBeenCalled();

        element.classList.remove("minimizing");
        button?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
        expect(foundryDoubleClick).not.toHaveBeenCalled();
    });
});
