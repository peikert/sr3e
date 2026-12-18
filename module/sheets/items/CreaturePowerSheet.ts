import { mount } from "svelte";
import CreaturePowerApp from "../../ui/items/CreaturePowerApp.svelte";
import { SR3EItemBase } from "./SR3EItemBase";

export default class CreaturePowerSheet extends SR3EItemBase {
   get title() {
      return `${game.i18n.localize("sr3e.itemTypes.creaturepower")}: ${this.item.name}`;
   }

   static get DEFAULT_OPTIONS() {
      return {
         ...super.DEFAULT_OPTIONS,
         id: `sr3e-item-sheet-${foundry.utils.randomID()}`,
         classes: ["sr3e", "sheet", "staticlayout", "creaturepower"],
         template: null,
         position: { width: 480, height: 360 },
         window: { resizable: true },
         tag: "form",
         submitOnChange: true,
         closeOnSubmit: false,
      };
   }

   protected _replaceHTML(_result: unknown, windowContent: HTMLElement, _options: DeepPartial<RenderOptions>): void {
      this._unmountAllApps();
      this.apps.push(mount(CreaturePowerApp, {
         target: windowContent,
         props: { item: this.document as Item },
      }));
   }
}
