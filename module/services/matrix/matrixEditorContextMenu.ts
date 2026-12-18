export type MatrixMenuAction = { label: string; icon: string; action: () => void };

type NativeContextMenu = {
    close(options?: { animate?: boolean }): Promise<void>;
};

let openMenu: NativeContextMenu | undefined;

export async function closeMatrixEditorMenu(): Promise<void> {
    if (openMenu) await openMenu.close({ animate: false });
}

export async function showMatrixEditorMenu(event: MouseEvent, actions: MatrixMenuAction[]): Promise<void> {
    await closeMatrixEditorMenu();
    const anchor = document.createElement("span");
    anchor.className = "sr3e-matrix-context-anchor";
    anchor.style.position = "fixed";
    anchor.style.left = `${event.clientX}px`;
    anchor.style.top = `${event.clientY}px`;
    document.body.append(anchor);
    const ContextMenu = (foundry.applications as unknown as {
        ux: { ContextMenu: new (
            element: HTMLElement,
            selector: string,
            entries: Array<{ label: string; icon: string; onClick: () => void }>,
            options: { fixed: boolean; jQuery: boolean; onClose: () => void },
        ) => NativeContextMenu };
    }).ux.ContextMenu;
    const menu = new ContextMenu(anchor, ".sr3e-matrix-context-anchor", actions.map((action) => ({
        label: action.label, icon: action.icon, onClick: action.action,
    })), {
        fixed: true, jQuery: false,
        onClose: () => { anchor.remove(); if (openMenu === menu) openMenu = undefined; },
    });
    openMenu = menu;
    anchor.dispatchEvent(new MouseEvent("contextmenu", {
        bubbles: true, cancelable: true, clientX: event.clientX, clientY: event.clientY,
    }));
}
