// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { closeMatrixEditorMenu, showMatrixEditorMenu } from "./matrixEditorContextMenu";

afterEach(async () => { await closeMatrixEditorMenu(); vi.unstubAllGlobals(); });

describe("Matrix native context menu", () => {
    it("opens at the pointer, invokes actions and removes its anchor on close", async () => {
        const action = vi.fn();
        let activated = false;
        class FakeContextMenu {
            constructor(
                element: HTMLElement,
                selector: string,
                entries: Array<{ onClick: () => void }>,
                private options: { onClose: () => void },
            ) {
                expect(selector).toBe(".sr3e-matrix-context-anchor");
                element.addEventListener("contextmenu", (event) => {
                    activated = true;
                    expect((event as MouseEvent).clientX).toBe(120);
                    entries[0]!.onClick();
                });
            }
            async close() { this.options.onClose(); }
        }
        vi.stubGlobal("foundry", { applications: { ux: { ContextMenu: FakeContextMenu } } });
        await showMatrixEditorMenu(new MouseEvent("click", { clientX: 120, clientY: 220 }), [{ label: "Host", icon: "fa-solid fa-server", action }]);
        expect(activated).toBe(true);
        expect(action).toHaveBeenCalledOnce();
        expect(document.querySelector(".sr3e-matrix-context-anchor")).not.toBeNull();
        await closeMatrixEditorMenu();
        expect(document.querySelector(".sr3e-matrix-context-anchor")).toBeNull();
    });
});
