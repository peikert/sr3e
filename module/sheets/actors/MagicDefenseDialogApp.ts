import { mount } from "svelte";
import MagicDefenseDialog from "../../ui/dialogs/MagicDefenseDialog.svelte";
import { SvelteDialogApp } from "../../foundry/applications/SvelteDialogApp";
import type { MagicDefenseState } from "../../services/spells/magicDefense";
import { saveMagicDefense } from "../../services/spells/magicDefenseManager";

export class MagicDefenseDialogApp extends SvelteDialogApp {
    #actor: Actor;

    constructor(actor: Actor) {
        super();
        this.#actor = actor;
    }

    static override DEFAULT_OPTIONS = {
        id: "sr3e-magic-defense-dialog",
        tag: "form",
        window: { title: "Spruchabwehr / Abschirmung", resizable: true },
        position: { width: 520, height: "auto" },
    };

    protected mountSvelteApp(target: HTMLElement) {
        return mount(MagicDefenseDialog, {
            target,
            props: {
                actor: this.#actor,
                onconfirm: (state: MagicDefenseState) => {
                    void saveMagicDefense(this.#actor as never, state)
                        .then(() => this.close())
                        .catch(error => {
                            console.error("SR3E | Could not save magic defense", error);
                            ui.notifications.error("Magische Verteidigung konnte nicht gespeichert werden. Details stehen in der Konsole.");
                        });
                },
                oncancel: () => this.close(),
            },
        });
    }
}
