// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMatrixHost, createMatrixRun } from "../../services/matrix/matrixData";
import MatrixRunMonitor from "./MatrixRunMonitor.svelte";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Matrix run monitor", () => {
    it("renders the selected run graph and host controls", async () => {
        const host = createMatrixHost("host-1", "Research Host", "easy", "blue", () => 1);
        const run = createMatrixRun("run-1", "Research Run", [host.id]);
        const journal = {
            id: "journal-1",
            name: run.name,
            getFlag: (_scope: string, key: string) => key === "matrixRun" ? run : undefined,
            update: vi.fn(),
        };
        const item = {
            id: "item-1",
            name: host.name,
            type: "matrixhost",
            system: { host },
        };
        vi.stubGlobal("Hooks", { on: vi.fn(() => 1), off: vi.fn() });
        vi.stubGlobal("game", {
            user: { isGM: true, id: "gm" },
            items: { contents: [item] },
            journal: { contents: [journal] },
            i18n: { localize: (key: string) => key },
        });

        render(MatrixRunMonitor);

        await waitFor(() => expect(screen.getByRole("heading", { name: /Research Host/ })).toBeTruthy());
        expect(screen.getByRole("img", { name: "sr3e.matrixRunMonitor.graph" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "sr3e.matrixRunMonitor.setCurrent" })).toBeTruthy();
    });

    it("explains when a run references hosts that are not in the world", async () => {
        const host = createMatrixHost("other-host", "Other Host", "easy", "blue", () => 1);
        const run = createMatrixRun("run-1", "Research Run", ["missing-host"]);
        const journal = {
            id: "journal-1",
            name: run.name,
            getFlag: (_scope: string, key: string) => key === "matrixRun" ? run : undefined,
            update: vi.fn(),
        };
        const item = { id: "item-1", name: host.name, type: "matrixhost", system: { host } };
        vi.stubGlobal("Hooks", { on: vi.fn(() => 1), off: vi.fn() });
        vi.stubGlobal("game", {
            user: { isGM: true, id: "gm" },
            items: { contents: [item] },
            journal: { contents: [journal] },
            i18n: { localize: (key: string) => key },
        });

        render(MatrixRunMonitor);

        await waitFor(() => expect(screen.getByText("missing-host")).toBeTruthy());
        expect(screen.getByText("sr3e.matrixRunMonitor.unresolvedHosts")).toBeTruthy();
        expect(screen.getByText("sr3e.matrixRunMonitor.loadedHostCount: 1")).toBeTruthy();
    });
});
