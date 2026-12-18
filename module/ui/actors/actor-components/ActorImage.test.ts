// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ActorImage from "./ActorImage.svelte";

const picker = vi.hoisted(() => vi.fn());
const popoutRender = vi.hoisted(() => vi.fn());
const popoutConstructor = vi.hoisted(() => vi.fn());
vi.mock("../../../services/utilities", () => ({
    localize: (key: string) => key,
    pickImagePath: picker,
}));

const hooks = new Map<number, { event: string; callback: (...args: any[]) => void }>();
let nextId = 0;

function notify(actor: object): void {
    for (const { event, callback } of hooks.values()) {
        if (event === "updateActor") callback(actor, {});
    }
}

function makeActor(tokenImage = "portrait.png") {
    const actor = {
        id: "image-test",
        uuid: "Actor.image-test",
        documentName: "Actor",
        name: "Vehicle",
        img: "portrait.png",
        prototypeToken: { texture: { src: tokenImage } },
        update: vi.fn(async (changes: Record<string, string>) => {
            if (changes.img) actor.img = changes.img;
            if (changes["prototypeToken.texture.src"]) actor.prototypeToken.texture.src = changes["prototypeToken.texture.src"];
            notify(actor);
        }),
    };
    return actor;
}

beforeEach(() => {
    hooks.clear();
    nextId = 0;
    picker.mockReset();
    popoutRender.mockReset();
    popoutConstructor.mockReset();
    vi.stubGlobal("Hooks", {
        on: (event: string, callback: (...args: any[]) => void) => {
            const id = ++nextId;
            hooks.set(id, { event, callback });
            return id;
        },
        off: (_event: string, id: number) => hooks.delete(id),
    });
    vi.stubGlobal("foundry", {
        utils: { getProperty: (object: any, path: string) => path.split(".").reduce((value, key) => value?.[key], object) },
        applications: {
            apps: {
                ImagePopout: class {
                    constructor(options: object) {
                        popoutConstructor(options);
                    }
                    render = popoutRender;
                },
            },
        },
    });
    vi.stubGlobal("CONFIG", { SR3E: { PROFILE: {
        imageHint: "hint",
        imageMenu: "Image options",
        imageUpdateError: "Error",
        profileImage: "Profile image",
        tokenImage: "Token image",
    } } });
    vi.stubGlobal("ui", { notifications: { error: vi.fn() } });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("actor image options", () => {
    it("sets profile and prototype token separately and reflects external image updates", async () => {
        const actor = makeActor();
        picker.mockResolvedValueOnce("new-portrait.png").mockResolvedValueOnce("token.png");
        render(ActorImage, { props: { actor: actor as never } });

        await fireEvent.contextMenu(screen.getByRole("button", { name: "hint" }));
        await fireEvent.click(screen.getByRole("menuitem", { name: "Profile image" }));
        await waitFor(() => expect(actor.update).toHaveBeenCalledWith({ img: "new-portrait.png" }));
        expect(picker).toHaveBeenNthCalledWith(1, "portrait.png", "tiles");
        expect((screen.getByRole("img", { name: "Vehicle" }) as HTMLImageElement).getAttribute("src")).toBe("new-portrait.png");
        expect(actor.prototypeToken.texture.src).toBe("portrait.png");

        await fireEvent.contextMenu(screen.getByRole("button", { name: "hint" }));
        await fireEvent.click(screen.getByRole("menuitem", { name: "Token image" }));
        await waitFor(() => expect(actor.update).toHaveBeenCalledWith({ "prototypeToken.texture.src": "token.png" }));
        expect(picker).toHaveBeenNthCalledWith(2, "portrait.png", "tiles");

        actor.img = "external.png";
        notify(actor);
        await tick();
        expect((screen.getByRole("img", { name: "Vehicle" }) as HTMLImageElement).getAttribute("src")).toBe("external.png");
    });

    it("opens the profile image on left-click without changing profile or token images", async () => {
        const actor = makeActor();
        render(ActorImage, { props: { actor: actor as never } });
        const image = screen.getByRole("button", { name: "hint" });
        await fireEvent.click(image);
        expect(popoutConstructor).toHaveBeenCalledWith({
            src: "portrait.png",
            uuid: "Actor.image-test",
            window: { title: "Vehicle" },
        });
        expect(popoutRender).toHaveBeenCalledWith({ force: true });
        expect(picker).not.toHaveBeenCalled();
        expect(actor.update).not.toHaveBeenCalled();
    });

    it("opens by keyboard and dismisses on Escape or an outside click", async () => {
        render(ActorImage, { props: { actor: makeActor() as never } });
        const image = screen.getByRole("button", { name: "hint" });
        await fireEvent.keyDown(image, { key: "F10", shiftKey: true });
        expect(screen.getByRole("menu")).toBeTruthy();
        expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Profile image" }));
        await fireEvent.keyDown(window, { key: "Escape" });
        expect(screen.queryByRole("menu")).toBeNull();
        expect(document.activeElement).toBe(image);
        await fireEvent.contextMenu(image);
        await fireEvent.pointerDown(document.body);
        expect(screen.queryByRole("menu")).toBeNull();
    });
});
