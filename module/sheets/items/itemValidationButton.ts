import { itemProvenance, setItemValidation } from "../../services/items/itemProvenance";

export function injectItemValidationButton(item: Item, header: HTMLElement): void {
    const isGM = (game.user as unknown as { isGM?: boolean } | undefined)?.isGM ?? false;
    if (!isGM || header.querySelector('[data-action="sr3e-validate-item"]')) return;

    const validated = itemProvenance(item).validation === "validated";
    const button = document.createElement("button");
    button.type = "button";
    button.classList.add("header-control", "icon", "fa-solid", validated ? "fa-check" : "fa-shield-halved");
    button.dataset.action = "sr3e-validate-item";
    button.disabled = validated;
    button.setAttribute("aria-label", validated ? "Item is validated" : "Validate and add to Item library");
    button.title = validated ? "Item is validated" : "Validate and add to Item library";
    button.addEventListener("click", async (event) => {
        event.preventDefault();
        button.disabled = true;
        try {
            await setItemValidation(item, "validated");
            button.classList.replace("fa-shield-halved", "fa-check");
            button.setAttribute("aria-label", "Validated and added to Item library");
            button.title = "Validated and added to Item library";
        } catch (error) {
            console.error("Failed to validate Item.", error);
            ui.notifications.error("Could not validate Item. See the console for details.");
            button.disabled = false;
        }
    });

    const closeButton = header.querySelector('button[data-action="close"]');
    if (closeButton) header.insertBefore(button, closeButton);
    else header.appendChild(button);
}
