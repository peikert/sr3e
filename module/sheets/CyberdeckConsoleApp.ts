import { mount, unmount } from "svelte";
import CyberdeckConsole from "../ui/matrix/CyberdeckConsole.svelte";
import { localize } from "../services/utilities";

export class CyberdeckConsoleApp extends foundry.applications.api.ApplicationV2 {
    #app?: Record<string, unknown>;
    #actor: Actor;
    #deck: Item;

    constructor(actor: Actor, deck: Item) {
        super({ id: `sr3e-deck-console-${foundry.utils.randomID()}` });
        this.#actor = actor;
        this.#deck = deck;
    }

    static open(actor: Actor, deck: Item): void {
        new CyberdeckConsoleApp(actor, deck).render(true);
    }

    static override get DEFAULT_OPTIONS(): DeepPartial<foundry.applications.api.ApplicationV2.Configuration> {
        return {
            ...super.DEFAULT_OPTIONS,
            classes: ["sr3e", "sheet", "cyberdeck-console"],
            window: { title: localize("sr3e.deckConsole.title"), resizable: true },
            position: { width: 850, height: 760 },
        };
    }

    protected async _renderHTML(): Promise<unknown> { return ""; }

    protected _replaceHTML(_result: unknown, windowContent: HTMLElement): void {
        if (this.#app) void unmount(this.#app);
        this.#app = mount(CyberdeckConsole, {
            target: windowContent,
            props: { actor: this.#actor, deck: this.#deck },
        }) as Record<string, unknown>;
    }

    protected async _tearDown(options: DeepPartial<RenderOptions>): Promise<void> {
        if (this.#app) {
            await unmount(this.#app);
            this.#app = undefined;
        }
        await super._tearDown(options);
    }
}
