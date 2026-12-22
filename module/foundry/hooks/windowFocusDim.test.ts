// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { registerWindowFocusDimHook } from "./windowFocusDim";

function pointerEvent(type: string, button: number, pointerId: number): PointerEvent {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, {
        button: { value: button },
        pointerId: { value: pointerId },
    });
    return event as PointerEvent;
}

describe("window resize pointer handling", () => {
    it("allows only left-button resizing and transfers capture to the window before Foundry releases it", () => {
        registerWindowFocusDimHook();

        const application = document.createElement("form");
        application.className = "application";
        const resizeHandle = document.createElement("div");
        resizeHandle.className = "window-resize-handle";
        application.append(resizeHandle);
        document.body.append(application);

        let captured = false;
        const setPointerCapture = vi.fn(() => { captured = true; });
        const hasPointerCapture = vi.fn(() => captured);
        const releasePointerCapture = vi.fn(() => { captured = false; });
        Object.defineProperties(application, {
            setPointerCapture: { value: setPointerCapture },
            hasPointerCapture: { value: hasPointerCapture },
            releasePointerCapture: { value: releasePointerCapture },
        });

        const nonLeftDown = pointerEvent("pointerdown", 2, 1);
        resizeHandle.dispatchEvent(nonLeftDown);
        expect(nonLeftDown.defaultPrevented).toBe(true);

        application.addEventListener("pointerup", (event) => {
            application.releasePointerCapture((event as PointerEvent).pointerId);
        });
        resizeHandle.dispatchEvent(pointerEvent("pointerdown", 0, 2));
        application.dispatchEvent(pointerEvent("pointerup", 0, 2));

        expect(setPointerCapture).toHaveBeenCalledWith(2);
        expect(releasePointerCapture).toHaveBeenCalledWith(2);
        expect(captured).toBe(false);
        document.body.replaceChildren();
    });
});
