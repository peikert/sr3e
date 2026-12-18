import { afterEach, describe, expect, it, vi } from "vitest";
import { drawMatrixConnection } from "./matrixConnectionRendering";

afterEach(() => vi.unstubAllGlobals());

describe("Matrix connection bands", () => {
    it("renders binary bands and direction arrows, offsetting opposite links", () => {
        const labels: Array<{
            text: string;
            style: { fontFamily: string; fontSize: number; fill: string };
            resolution: number;
            rotation: number;
            eventMode: string;
            anchor: { set: ReturnType<typeof vi.fn> };
            position: { set: ReturnType<typeof vi.fn> };
        }> = [];
        class Text {
            rotation = 0;
            eventMode = "";
            resolution = 1;
            anchor = { set: vi.fn() };
            position = { set: vi.fn() };
            constructor(public text: string, public style: { fontFamily: string; fontSize: number; fill: string }) {
                labels.push(this);
            }
        }
        vi.stubGlobal("PIXI", { Text });
        vi.stubGlobal("window", { devicePixelRatio: 1 });
        const graphics = { lineStyle: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn() };
        graphics.lineStyle.mockReturnValue(graphics);
        graphics.moveTo.mockReturnValue(graphics);
        graphics.lineTo.mockReturnValue(graphics);
        const container = { addChild: vi.fn() };
        const line = graphics as unknown as PIXI.Graphics;
        const layer = container as unknown as PIXI.Container;
        drawMatrixConnection(layer, line, { x: 0, y: 0 }, { x: 100, y: 0 }, { revealed: true, directed: true, offset: 8 });
        drawMatrixConnection(layer, line, { x: 100, y: 0 }, { x: 0, y: 0 }, { revealed: true, directed: true, offset: 8 });
        expect(graphics.moveTo).toHaveBeenCalledWith(0, 8);
        expect(graphics.moveTo).toHaveBeenCalledWith(100, -8);
        expect(labels).toHaveLength(2);
        expect(labels[0]!.text).toMatch(/^[01]+$/);
        expect(labels[0]!.style.fontFamily).toContain("Consolas");
        expect(labels[0]!.style.fontSize).toBe(8);
        expect(labels[0]!.style.fill).toBe("#ffffff");
        expect(labels[0]!.resolution).toBe(2);
        expect(labels[0]!.position.set).toHaveBeenCalledWith(50, 8);
        expect(labels[1]!.position.set).toHaveBeenCalledWith(50, -8);
        expect(graphics.lineTo).toHaveBeenCalledTimes(6);
    });

    it("omits arrows for resources and ignores zero-length connections", () => {
        const graphics = { lineStyle: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn() };
        graphics.lineStyle.mockReturnValue(graphics);
        graphics.moveTo.mockReturnValue(graphics);
        graphics.lineTo.mockReturnValue(graphics);
        const container = { addChild: vi.fn() };
        const labels: Array<{ style: { fontSize: number } }> = [];
        vi.stubGlobal("PIXI", {
            Text: class {
                anchor = { set() {} };
                position = { set() {} };
                resolution = 1;
                constructor(_text: string, public style: { fontSize: number }) { labels.push(this); }
            },
        });
        vi.stubGlobal("window", { devicePixelRatio: 1 });
        const layer = container as unknown as PIXI.Container;
        const line = graphics as unknown as PIXI.Graphics;
        drawMatrixConnection(layer, line, { x: 5, y: 5 }, { x: 5, y: 5 }, { revealed: false, directed: true });
        expect(graphics.lineTo).not.toHaveBeenCalled();
        drawMatrixConnection(layer, line, { x: 0, y: 0 }, { x: 40, y: 0 }, { revealed: false, directed: false });
        expect(graphics.lineStyle).toHaveBeenCalledTimes(1);
        expect(graphics.lineStyle).toHaveBeenCalledWith(12, 0x35283f, 1);
        expect(graphics.lineTo).toHaveBeenCalledTimes(1);
        expect(labels[0]!.style.fontSize).toBe(8);
        drawMatrixConnection(layer, line, { x: 0, y: 0 }, { x: 40, y: 0 }, {
            revealed: false, directed: false, tokenSize: 50,
        });
        expect(labels[1]!.style.fontSize).toBe(4);
    });
});
