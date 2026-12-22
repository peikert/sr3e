import { mount, unmount } from "svelte";
import CharacterSheetApp from "../../ui/actors/CharacterSheetApp.svelte";
import EditModeButton from "../../ui/actors/injections/EditModeButton.svelte";
import FinishCharacterCreationButton from "../../ui/actors/injections/FinishCharacterCreationButton.svelte";
import CharacterCreationManager from "../../ui/actors/injections/CharacterCreationManager.svelte";
import { SR3EActorBase } from "./SR3EActorBase";
import { KarmaSpendingService } from "../../services/karma/KarmaSpendingService";
import { persistDossierTab, dossierTabForItem } from "../../ui/actors/actor-components/dossierTabs";
import { actorMagicItems, awakenActor, confirmAwakening, isMagicItem } from "../../services/magic/awakenActor";
import { mutateMetatype } from "../../services/metatype/mutateMetatype";
import { commodityPrice, hasCommodityComponent, hasCommodityProfile } from "../../services/economy/purchase";
import { initiatePurchase } from "../../services/economy/purchaseOfferFlow";
import { getAdeptMagicItem, spendPowerPoints } from "../../services/magic/adeptPowerPoints";
import { wouldBeLethal } from "../../services/magic/essenceGate";
import { typekeys } from "../../../types/configuration-keys";
import { localize } from "../../services/utilities";
import { openCharacterPrint } from "../../services/printing/characterPrintPreview";
import LootChestSheetApp from "../../ui/actors/LootChestSheetApp.svelte";
import { CHEST_FLAG } from "../../services/loot/lootService";
import { requestCreditStickLootTransfer } from "../../services/economy/creditStickLootRelay";

const ESSENCE_COST_TYPES = new Set<string>([typekeys.cyberdeck, typekeys.vehiclecontrolrig, typekeys.augmentation]);

export default class CharacterActorSheet extends SR3EActorBase {
    #app?: SvelteApp;
    #editModeButton?: SvelteApp;
    #finishCharacterCreationButton?: SvelteApp;
    #creationManager?: SvelteApp;

    get title() {
        return this.document.name ?? "";
    }

    static get DEFAULT_OPTIONS() {
        return {
            ...super.DEFAULT_OPTIONS,
            id: `sr3e-character-sheet-${foundry.utils.randomID()}`,
            classes: ["sr3e", "sheet", "actor", "character", "ActorSheetV2"],
            template: null,
            position: { width: 1050, height: 1000 },
            actions: {
                printCharacter(this: CharacterActorSheet) {
                    void openCharacterPrint(this.actorDocument);
                },
            },
            window: {
                resizable: true,
            },
            tag: "form",
            submitOnChange: true,
            closeOnSubmit: false,
        };
    }

    protected _replaceHTML(_result: unknown, windowContent: HTMLElement, _options: DeepPartial<RenderOptions>): void {
        if (this.#app) return;

        const form = this.form as HTMLFormElement;

        if (this.actorDocument.getFlag("sr3e", CHEST_FLAG)) {
            this.#app = mount(LootChestSheetApp, {
                target: windowContent,
                props: { actor: this.actorDocument },
            });
            this.apps.push(this.#app);
            return;
        }

        this.#app = mount(CharacterSheetApp, {
            target: windowContent,
            props: {
                actor: this.actorDocument,
                form,
            },
        });
        this.apps.push(this.#app);

        const header = form.querySelector("header.window-header");
        this._injectPrototypeLabel(header);
        this._injectEditModeButton(header);
        this._injectFinishCharacterCreationButton(header);
        this._injectCreationManager(windowContent);
    }

    // A prototype is a compendium actor or one whose token is unlinked (template for NPC tokens).
    _injectPrototypeLabel(header: Element | null): void {
        const actor = this.actorDocument;
        if (!header || actor.isToken) return;
        if (!actor.pack && actor.prototypeToken?.actorLink) return;

        const label = document.createElement("button");
        label.type = "button";
        label.classList.add("sr3e-prototype-label");
        label.textContent = "Prototype";
        label.title = game.i18n.localize(CONFIG.SR3E.PROTOTYPE.revert);
        label.addEventListener("click", async (event) => {
            event.preventDefault();
            if (actor.pack) {
                ui.notifications?.warn(game.i18n.localize(CONFIG.SR3E.PROTOTYPE.revertCompendium));
                return;
            }
            await actor.update({ "prototypeToken.actorLink": true });
            label.remove();
        });
        header.appendChild(label);
    }

    protected override _getHeaderControls() {
        const label = this.actorDocument.prototypeToken?.actorLink
            ? "Token"
            : "Prototype";
        const controls = super._getHeaderControls().map((control) =>
            control.action === "configurePrototypeToken" ? { ...control, label } : control,
        );
        controls.push({
            action: "printCharacter",
            icon: "fa-solid fa-print",
            label: "sr3e.print.preview",
        });
        return controls;
    }

    _injectEditModeButton(header: Element | null) {
        if (!header) return;

        let editModeSlot = header.querySelector(".edit-mode-position");

        if (!editModeSlot) {
            editModeSlot = document.createElement("div");
            editModeSlot.classList.add("edit-mode-position");
            header.appendChild(editModeSlot);
        }

        if (editModeSlot.childNodes.length === 0) {
            this.#editModeButton = mount(EditModeButton, {
                target: editModeSlot,
                props: { actor: this.actorDocument },
            });
        }
    }

    _injectFinishCharacterCreationButton(header: Element | null) {
        if (!header) return;

        const slot = document.createElement("div");
        slot.classList.add("creation-finish-position");
        header.appendChild(slot);
        this.#finishCharacterCreationButton = mount(FinishCharacterCreationButton, {
            target: slot,
            props: { actor: this.actorDocument },
        });
    }

    _injectCreationManager(_content: Element | null) {
        const header = this.element.querySelector("header.window-header");
        if (!header?.parentElement) return;

        let creationManagerSlot = header.parentElement.querySelector(".points-position");

        if (!creationManagerSlot) {
            creationManagerSlot = document.createElement("div");
            creationManagerSlot.classList.add("points-position");
            header.parentElement.insertBefore(creationManagerSlot, header);
        }

        if (creationManagerSlot.childNodes.length === 0) {
            this.#creationManager = mount(CharacterCreationManager, {
                target: creationManagerSlot,
                props: { actor: this.actorDocument },
            });
        }
    }

    protected async _onDropItem(event: DragEvent, data: Record<string, unknown>): Promise<unknown> {
        const actor = this.actorDocument;
        if (data.sr3eCreditStick === true
            && typeof data.sourceActorId === "string"
            && typeof data.itemId === "string"
        ) {
            await requestCreditStickLootTransfer(data.sourceActorId, data.itemId, actor.id!);
            return false;
        }
        if ((game.user as { isGM?: boolean } | null)?.isGM && actor.getFlag("sr3e", CHEST_FLAG)) {
            // @ts-expect-error — Foundry v13 _onDropItem signature not fully typed
            return super._onDropItem(event, data);
        }
        const item = await (Item as any).fromDropData(data) as Item | null;
        if (item?.type === "metatype") {
            return mutateMetatype(actor, item);
        }

        if (isMagicItem(item)) {
            if (actorMagicItems(actor).length > 0) {
                ui.notifications?.warn(localize(CONFIG.SR3E.MODAL.existingmagic).replace("{name}", actor.name ?? ""));
                return;
            }
            if (!await confirmAwakening(actor, item)) return;

            const created = await actor.createEmbeddedDocuments("Item", [item.toObject()]);
            await awakenActor(actor);
            await persistDossierTab(actor, "grimoire");
            return created;
        }

        if (item && ESSENCE_COST_TYPES.has(item.type)) {
            const essenceCost = Number((item.system as any)?.essenceCost ?? 0);
            if (wouldBeLethal(actor as any, essenceCost)) {
                ui.notifications?.warn(localize(CONFIG.SR3E.MODAL.essencewouldbelethal));
                return;
            }
        }

        if (item?.type === "spell" && getAdeptMagicItem(actor as any)) {
            ui.notifications?.warn(localize(CONFIG.SR3E.MODAL.adeptscannotlearnspells));
            return;
        }

        if (item?.type === "adeptpower") {
            if (!getAdeptMagicItem(actor as any)) {
                ui.notifications?.warn(localize(CONFIG.SR3E.MODAL.notanadept));
                return;
            }
            const cost = Number((item.system as any)?.powerPointCost ?? 0);
            const spent = await spendPowerPoints(actor as any, cost);
            if (!spent) {
                ui.notifications?.warn(localize(CONFIG.SR3E.MODAL.insufficientpowerpoints));
                return;
            }
            await persistDossierTab(actor, "grimoire");
            if (actor !== this.document) {
                return actor.createEmbeddedDocuments("Item", [item.toObject()]);
            }
            // @ts-expect-error — Foundry v13 _onDropItem signature not fully typed
            return super._onDropItem(event, data);
        }

        if (item?.type === "skill") {
            if (actor.items.getName(item.name!)) {
                ui.notifications?.warn(`"${item.name}" is already on this sheet.`);
                return;
            }
        }

        const seller = item?.parent instanceof Actor && item.parent.id !== actor.id
            ? item.parent as Actor
            : undefined;

        if (hasCommodityProfile(item as any) || (seller && hasCommodityComponent(item as any))) {
            await initiatePurchase(seller, actor, item as Item, commodityPrice(item as any));
            return;
        }

        if (item) {
            const tab = dossierTabForItem(item);
            if (tab) await persistDossierTab(actor, tab);
        }
        if (actor !== this.document && item) {
            return actor.createEmbeddedDocuments("Item", [item.toObject()]);
        }
        // @ts-expect-error — Foundry v13 _onDropItem signature not fully typed
        return super._onDropItem(event, data);
    }

    protected _tearDown(options: DeepPartial<RenderOptions>): void {
        KarmaSpendingService.Instance().cancelAttrSession(this.actorDocument);
        this._unmountAllApps();
        this.#app = undefined;
        if (this.#editModeButton) { unmount(this.#editModeButton); this.#editModeButton = undefined; }
        if (this.#finishCharacterCreationButton) {
            unmount(this.#finishCharacterCreationButton);
            this.#finishCharacterCreationButton = undefined;
        }
        if (this.#creationManager) { unmount(this.#creationManager); this.#creationManager = undefined; }
        super._tearDown(options);
    }

    /**
     * Override _updatePosition to allow the window to be dragged freely
     * without being constrained to the viewport bounds.
     */
    protected _updatePosition(position: foundry.applications.api.ApplicationV2.Position): foundry.applications.api.ApplicationV2.Position {
        // Store the requested position values before parent processing
        const requestedTop = position.top;
        const requestedLeft = position.left;

        // Call parent to handle all normal position processing (scaling, z-index, etc.)
        const processed = super._updatePosition(position);

        // Override the constrained top/left with our unrestricted values
        if (requestedTop !== undefined) processed.top = requestedTop;
        if (requestedLeft !== undefined) processed.left = requestedLeft;

        return processed;
    }
}
