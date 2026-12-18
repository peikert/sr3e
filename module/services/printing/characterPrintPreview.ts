import { buildCharacterPrint, type PrintSheet } from "./characterPrint";
import { isCombatActive } from "../combat/combatState";

const printStyle = `
@page { size: A4; margin: 12mm; }
* { box-sizing: border-box; }
body { margin: 0 auto; padding: 1.5rem; max-width: 210mm; color: #000; background: #fff; font: 10pt/1.35 Arial, sans-serif; }
h1 { margin: 0 0 .7rem; font-size: 19pt; }
.print-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 8mm; }
.token-image { display: block; width: 32mm; height: 32mm; object-fit: contain; flex: none; }
h2 { font-size: 12pt; border-bottom: 1px solid #000; margin: 1rem 0 .25rem; break-after: avoid; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: .2rem .3rem; text-align: left; vertical-align: top; border-bottom: 1px solid #bbb; }
th { width: 24%; overflow-wrap: anywhere; }
td { overflow-wrap: anywhere; white-space: pre-wrap; }
tr { break-inside: avoid; }
button { padding: .4rem .8rem; cursor: pointer; }
.small-section { break-inside: avoid; }
@media print {
  body { max-width: none; padding: 0; font-size: 9pt; }
  thead { display: table-header-group; }
  .page-break { break-before: page; }
}
`;

export function journalHtmlToText(html: string): string {
    const template = document.createElement("template");
    template.innerHTML = html;
    const content = template.content;
    content.querySelectorAll("script, style, iframe, object, embed").forEach(element => element.remove());
    content.querySelectorAll("br").forEach(element => element.replaceWith("\n"));
    content.querySelectorAll("p, div, li, tr, h1, h2, h3, h4, h5, h6").forEach(element => element.append("\n"));
    content.querySelectorAll("td, th").forEach(element => element.append("\t"));
    return (content.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
}

export function renderPrintSheet(doc: Document, sheet: PrintSheet, tokenImage?: string | null, onImageError?: () => void): void {
    const style = doc.createElement("style");
    style.textContent = printStyle;
    const charset = doc.createElement("meta");
    charset.setAttribute("charset", "utf-8");
    doc.head.replaceChildren(charset, style);
    doc.title = sheet.title;
    doc.body.replaceChildren();

    const title = doc.createElement("h1");
    title.textContent = sheet.title;
    const header = doc.createElement("header");
    header.className = "print-header";
    header.append(title);
    if (tokenImage) {
        const image = doc.createElement("img");
        image.className = "token-image";
        image.alt = sheet.title;
        image.addEventListener("error", () => onImageError?.());
        image.src = tokenImage;
        image.src = image.src;
        header.append(image);
    }
    doc.body.append(header);
    for (const section of sheet.sections) {
        const container = doc.createElement("section");
        if (section.pageBreakBefore) container.classList.add("page-break");
        if (section.rows.length <= 4 && section.rows.every(row => row.details.join(" ").length < 240)) {
            container.classList.add("small-section");
        }
        const heading = doc.createElement("h2");
        heading.textContent = section.title;
        const table = doc.createElement("table");
        const body = doc.createElement("tbody");
        for (const row of section.rows) {
            const tr = doc.createElement("tr");
            const name = doc.createElement("th");
            name.scope = "row";
            name.textContent = row.name;
            const values = doc.createElement("td");
            values.textContent = row.details.map(value => /<\/?[a-z][^>]*>/i.test(value) ? journalHtmlToText(value) : value).join(" · ");
            tr.append(name, values);
            body.append(tr);
        }
        table.append(body);
        container.append(heading, table);
        doc.body.append(container);
    }
}

function downloadPrintSheet(doc: Document): void {
    const blob = new Blob([`<!doctype html>\n${doc.documentElement.outerHTML}`], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${doc.title.replace(/[\\/:*?"<>|]/g, "_") || "runner"}.html`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function mountPrintPreview(root: HTMLElement, sheet: PrintSheet, localize: (key: string) => string, tokenImage?: string | null): void {
    const controls = document.createElement("div");
    controls.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin-bottom:.5rem";
    const print = document.createElement("button");
    print.type = "button";
    print.textContent = localize("sr3e.print.print");
    const download = document.createElement("button");
    download.type = "button";
    download.textContent = localize("sr3e.print.download");
    const imageLabel = document.createElement("label");
    imageLabel.style.cssText = "display:inline-flex;align-items:center;gap:.3rem";
    const imageOption = document.createElement("input");
    imageOption.type = "checkbox";
    imageOption.disabled = !tokenImage;
    if (!tokenImage) imageLabel.title = localize("sr3e.print.tokenImageUnavailable");
    imageLabel.append(imageOption, document.createTextNode(localize("sr3e.print.includeTokenImage")));
    controls.append(print, download, imageLabel);

    const frame = document.createElement("iframe");
    frame.title = localize("sr3e.print.preview");
    frame.style.cssText = "display:block;width:100%;height:65vh;border:1px solid #777;background:white";
    root.replaceChildren(controls, frame);
    const frameDocument = frame.contentDocument;
    if (!frameDocument) throw new Error("Print preview document is unavailable");
    const render = () => renderPrintSheet(frameDocument, sheet, imageOption.checked ? tokenImage : null, () => {
        console.error("SR3E | Could not load token image for character print preview", tokenImage);
        ui.notifications?.error(localize("sr3e.print.tokenImageFailed"));
    });
    imageOption.addEventListener("change", render);
    render();
    print.addEventListener("click", () => {
        try {
            if (!frame.contentWindow || typeof frame.contentWindow.print !== "function") {
                throw new Error("Printing is unavailable");
            }
            frame.contentWindow.focus();
            frame.contentWindow.print();
        } catch (error) {
            console.error("SR3E | Could not print character preview", error);
            ui.notifications?.error(localize("sr3e.print.printFailed"));
        }
    });
    download.addEventListener("click", () => {
        try {
            downloadPrintSheet(frameDocument);
        } catch (error) {
            console.error("SR3E | Could not download character preview", error);
            ui.notifications?.error(localize("sr3e.print.downloadFailed"));
        }
    });
}

export async function openCharacterPrint(actor: Actor): Promise<void> {
    const l = (key: string) => game.i18n.localize(key);
    try {
        const sheet = await buildCharacterPrint(actor, {
            localize: l,
            resolve: (uuid) => fromUuid(uuid),
            user: game.user,
            combatActive: isCombatActive(),
            htmlToText: journalHtmlToText,
            onError: (error) => console.error("SR3E | Incomplete character print data", error),
        });
        await foundry.applications.api.DialogV2.wait({
            window: { title: l("sr3e.print.preview"), resizable: true },
            position: { width: 900 },
            content: '<div class="sr3e-print-preview"></div>',
            render: (_event: Event, dialog: HTMLDialogElement) => {
                try {
                    const element: unknown = dialog instanceof HTMLElement ? dialog : Reflect.get(dialog, "element");
                    const root = element instanceof HTMLElement
                        ? element.querySelector<HTMLElement>(".sr3e-print-preview")
                        : null;
                    if (!root) throw new Error("Print preview container is unavailable");
                    mountPrintPreview(root, sheet, l, actor.token?.texture?.src ?? actor.prototypeToken?.texture?.src);
                } catch (error) {
                    console.error("SR3E | Could not render character print preview", error);
                    ui.notifications?.error(l("sr3e.print.failed"));
                }
            },
            buttons: [{ action: "close", label: l("sr3e.print.close") }],
            rejectClose: false,
        });
    } catch (error) {
        console.error("SR3E | Could not create character print preview", error);
        ui.notifications?.error(l("sr3e.print.failed"));
    }
}
