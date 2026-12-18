import { mount } from "svelte";
import MetamagicApp from "../../ui/items/MetamagicApp.svelte";
import { SR3EItemBase } from "./SR3EItemBase";

export default class MetamagicSheet extends SR3EItemBase {
   get title() {
      return `${game.i18n.localize("sr3e.itemTypes.metamagic")}: ${this.item.name}`;
   }

   static get DEFAULT_OPTIONS() {
      return {
         ...super.DEFAULT_OPTIONS,
         id: `sr3e-item-sheet-${foundry.utils.randomID()}`,
         classes: ["sr3e", "sheet", "staticlayout", "metamagic"],
         template: null,
         position: { width: "auto" as unknown as number, height: "auto" as unknown as number },
         window: { resizable: false },
         tag: "form",
         submitOnChange: true,
         closeOnSubmit: false,
      };
   }

   protected _replaceHTML(_result: unknown, windowContent: HTMLElement, _options: DeepPartial<RenderOptions>): void {
      this._unmountAllApps();
      this.apps.push(mount(MetamagicApp, {
         target: windowContent,
         props: { item: this.document as Item },
      }));
   }
}

export class CatalogMetamagicSheet extends MetamagicSheet {}
