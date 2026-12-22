import { localize } from "../../services/utilities";

interface MinimizableApplication {
    element: HTMLElement;
    minimized: boolean;
    options: { window?: { minimizable?: boolean } };
    minimize(): Promise<void>;
    maximize(): Promise<void>;
}

function isMinimizableApplication(value: unknown): value is MinimizableApplication {
    if (!value || typeof value !== "object") return false;

    const application = value as Partial<MinimizableApplication>;
    return application.element instanceof HTMLElement
        && application.element.classList.contains("sr3e")
        && application.options?.window?.minimizable !== false
        && typeof application.minimize === "function"
        && typeof application.maximize === "function";
}

function updateMinimizeControl(application: MinimizableApplication, button: HTMLButtonElement): void {
    const minimized = application.minimized;
    const label = localize(minimized ? "sr3e.common.restoreWindow" : "sr3e.common.minimizeWindow");

    button.classList.toggle("fa-window-minimize", !minimized);
    button.classList.toggle("fa-window-maximize", minimized);
    button.title = label;
    button.setAttribute("aria-label", label);
}

function updateMinimizedWidth(application: MinimizableApplication, header: HTMLElement): void {
    const element = application.element;
    const measurement = element.cloneNode(false) as HTMLElement;
    const headerCopy = header.cloneNode(true) as HTMLElement;
    measurement.removeAttribute("id");
    measurement.classList.add("minimized");
    measurement.style.cssText = "position: fixed; left: -10000px; top: 0; max-width: none; min-width: 0; height: auto; visibility: hidden; transform: none; transition: none;";
    measurement.style.setProperty("width", "max-content", "important");
    measurement.append(headerCopy);
    element.parentElement?.append(measurement);

    const width = measurement.offsetWidth;
    measurement.remove();
    if (width > 0) element.style.setProperty("--minimized-width", `${width}px`);
}

export function addWindowMinimizeControl(value: unknown): void {
    if (!isMinimizableApplication(value)) return;

    const application = value;
    const header = application.element.querySelector<HTMLElement>(".window-header");
    if (!header) return;

    const existingButton = header.querySelector<HTMLButtonElement>("[data-sr3e-minimize-control]");
    const button = existingButton ?? document.createElement("button");
    if (!existingButton) {
        button.type = "button";
        button.className = "header-control icon fa-solid fa-window-minimize";
        button.dataset.sr3eMinimizeControl = "true";
        button.addEventListener("click", async (event) => {
            event.preventDefault();
            event.stopPropagation();

            if (application.element.matches(".minimizing, .maximizing")) return;
            if (application.minimized) {
                await application.maximize();
            } else {
                updateMinimizedWidth(application, header);
                await application.minimize();
            }
            updateMinimizeControl(application, button);
        });
        button.addEventListener("dblclick", (event) => event.stopPropagation());

        const closeControl = header.querySelector('[data-action="close"]');
        if (closeControl) {
            header.insertBefore(button, closeControl);
        } else {
            header.append(button);
        }

        header.addEventListener("dblclick", (event) => {
            if (application.element.matches(".minimizing, .maximizing")) {
                event.stopImmediatePropagation();
                return;
            }
            if (event.target instanceof Element && event.target.closest("button, [data-action]")) return;
            if (!application.minimized) updateMinimizedWidth(application, header);
            queueMicrotask(() => updateMinimizeControl(application, button));
        }, true);
    }

    updateMinimizeControl(application, button);
}

export function registerWindowMinimizeControls(): void {
    Hooks.on("renderApplicationV2", (application: unknown) => addWindowMinimizeControl(application));
}
