import { addNetworkNode, createMatrixHost, createMatrixHostRunState, createMatrixRun, linkMatrixHosts, unlinkMatrixHost } from "./matrixData";
import { findMatrixEditorLayout, saveMatrixEditorLayout, type MatrixEditorLayout, type MatrixEditorPosition } from "./matrixEditorStorage";
import { editorPositionKey, publishMatrixEditorLayout } from "./matrixEditorPublish";
import { matrixIcon, matrixTokenFolder } from "./matrixIcons";
import { rebindMatrixMap, syncConfiguredMatrixMaps } from "./matrixMapScene";
import { forgetNetworkNode, isNetworkNodeKnown, revealHost, revealLink, revealNetworkNode } from "./matrixNavigation";
import { publishPlayerViews } from "./matrixPlayerAccess";
import { createMatrixHostDocument, createMatrixRunDocument, listMatrixHosts, listMatrixRuns, updateMatrixHostDocument, updateMatrixRunDocument } from "./matrixStorage";
import type { MatrixHost, MatrixNetworkNode, MatrixRun } from "./matrixTypes";
import { escapeHtml } from "../utilities";
import { MatrixHostManagerApp } from "../../sheets/MatrixHostManagerApp";
import { MatrixRunMonitorApp } from "../../sheets/MatrixRunMonitorApp";
import { drawMatrixConnection } from "./matrixConnectionRendering";
import { closeMatrixEditorMenu, showMatrixEditorMenu, type MatrixMenuAction } from "./matrixEditorContextMenu";

type Point = { x: number; y: number };
type DialogInput = Record<string, unknown> | null;
type EditorScene = Parameters<typeof publishMatrixEditorLayout>[3];

const t = (key: string) => game.i18n.localize(`sr3e.matrixEditor.${key}`);
const manager = (key: string) => game.i18n.localize(`sr3e.matrixHostManager.${key}`);
const h = (value: string) => escapeHtml(value);

function currentLayout(): MatrixEditorLayout {
    if (!canvas.scene?.id) throw new Error(t("noScene"));
    return findMatrixEditorLayout(canvas.scene.id)?.data ?? { sceneId: canvas.scene.id, runId: "", positions: [] };
}

function hostRecord(id: string) {
    const record = listMatrixHosts().find((entry) => entry.data.id === id);
    if (!record) throw new Error(t("missingHost"));
    return record;
}

function currentRun(layout: MatrixEditorLayout) {
    const record = listMatrixRuns().find((entry) => entry.data.id === layout.runId && entry.data.status === "active");
    if (!record) throw new Error(t("chooseRunFirst"));
    return record;
}

function text(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
}

async function input(title: string, content: string): Promise<DialogInput> {
    const dialog = foundry.applications.api.DialogV2 as unknown as {
        input(config: { window: { title: string }; content: string }): Promise<DialogInput>;
    };
    return dialog.input({ window: { title }, content });
}

function options(values: string[], label: (value: string) => string): string {
    return values.map((value) => `<option value="${h(value)}">${h(label(value))}</option>`).join("");
}

function hostPositions(layout: MatrixEditorLayout): MatrixEditorPosition[] {
    return layout.positions.filter((position) => !position.nodeId);
}

async function publish(layout: MatrixEditorLayout, run: MatrixRun): Promise<void> {
    if (!canvas.scene || canvas.scene.id !== layout.sceneId) throw new Error(t("noScene"));
    const hosts = listMatrixHosts().map((entry) => entry.data);
    await publishPlayerViews(run, hosts);
    await publishMatrixEditorLayout(layout, run, hosts, canvas.scene as unknown as EditorScene);
}

async function saveHost(record: ReturnType<typeof hostRecord>, host: MatrixHost, layout: MatrixEditorLayout): Promise<void> {
    await updateMatrixHostDocument(record.document, host);
    await refreshHostUses(host.id, layout);
}

async function refreshHostUses(hostId: string, layout: MatrixEditorLayout): Promise<void> {
    const hosts = listMatrixHosts().map((entry) => entry.data);
    for (const record of listMatrixRuns().filter((entry) => entry.data.status === "active" && entry.data.hostIds.includes(hostId))) {
        const nav = record.data.navigation;
        const links = nav?.knownLinks.filter((edge) => hosts.some((host) => host.id === edge.from && host.linkedHostIds.includes(edge.to)));
        const run = nav && links && links.length !== nav.knownLinks.length
            ? { ...record.data, navigation: { ...nav, knownLinks: links } }
            : record.data;
        if (run !== record.data) await updateMatrixRunDocument(record.document, run);
        await publishPlayerViews(run, hosts);
        await syncConfiguredMatrixMaps(run, hosts);
        if (run.id === layout.runId) {
            if (!canvas.scene || canvas.scene.id !== layout.sceneId) throw new Error(t("noScene"));
            await publishMatrixEditorLayout(layout, run, hosts, canvas.scene as unknown as EditorScene);
        }
    }
}

async function addHostAt(layout: MatrixEditorLayout, host: MatrixHost, point: Point): Promise<void> {
    const next = { ...layout, positions: [...layout.positions, { hostId: host.id, ...point }] };
    await saveMatrixEditorLayout(next);
    if (layout.runId) {
        const record = currentRun(layout);
        const present = record.data.hostIds.includes(host.id);
        const run = present ? record.data : {
            ...record.data, hostIds: [...record.data.hostIds, host.id],
            hostStates: { ...record.data.hostStates, [host.id]: createMatrixHostRunState() },
        };
        if (!present) await updateMatrixRunDocument(record.document, run);
        await publish(next, run);
    }
}

async function createHostAt(layout: MatrixEditorLayout, point: Point): Promise<void> {
    const answer = await input(t("createHost"), `
        <label>${h(manager("hostName"))}<input name="name" required></label>
        <label>${h(manager("entryClass"))}<select name="entryClass">${options(["easy", "average", "difficult"], manager)}</select></label>
        <label>${h(manager("securityCode"))}<select name="securityCode">${options(["blue", "green", "orange", "red"], manager)}</select></label>`);
    if (!answer) return;
    const entryClass = text(answer.entryClass);
    const securityCode = text(answer.securityCode);
    if (!["easy", "average", "difficult"].includes(entryClass) || !["blue", "green", "orange", "red"].includes(securityCode)) throw new Error(t("invalidInput"));
    const host = createMatrixHost(foundry.utils.randomID(), text(answer.name), entryClass as MatrixHost["entryClass"], securityCode as MatrixHost["securityCode"]);
    await createMatrixHostDocument(host);
    await addHostAt(layout, host, point);
}

async function addExistingHostAt(layout: MatrixEditorLayout, point: Point): Promise<void> {
    const placed = new Set(hostPositions(layout).map((position) => position.hostId));
    const hosts = listMatrixHosts().filter((entry) => !placed.has(entry.data.id));
    if (!hosts.length) throw new Error(t("noAvailableHost"));
    const answer = await input(t("existingHost"), `<label>${h(manager("hostName"))}<select name="hostId">${
        hosts.map((record) => `<option value="${h(record.data.id)}">${h(record.data.name)}</option>`).join("")
    }</select></label>`);
    if (!answer) return;
    const record = hosts.find((entry) => entry.data.id === text(answer.hostId));
    if (!record) throw new Error(t("missingHost"));
    await addHostAt(layout, record.data, point);
}

async function createResourceAt(layout: MatrixEditorLayout, point: Point): Promise<void> {
    const hosts = listMatrixHosts().map((entry) => entry.data);
    const existingHostIds = new Set(hosts.map((host) => host.id));
    const positions = hostPositions(layout).filter((position) => existingHostIds.has(position.hostId));
    if (!positions.length) throw new Error(t("placeHostFirst"));
    const kinds: MatrixNetworkNode["kind"][] = ["subsystem", "file", "database", "access", "slave", "device", "other"];
    const answer = await input(t("createResource"), `
        <label>${h(manager("nodeName"))}<input name="name" required></label>
        <label>${h(t("host"))}<select name="hostId">${positions.map((position) => {
            const host = hosts.find((entry) => entry.id === position.hostId);
            return `<option value="${h(position.hostId)}">${h(host?.name ?? position.hostId)}</option>`;
        }).join("")}</select></label>
        <label>${h(t("kind"))}<select name="kind">${options(kinds, (kind) => manager(`node${kind.charAt(0).toUpperCase()}${kind.slice(1)}`))}</select></label>`);
    if (!answer) return;
    const kind = text(answer.kind);
    if (!kinds.includes(kind as MatrixNetworkNode["kind"])) throw new Error(t("invalidInput"));
    const record = hostRecord(text(answer.hostId));
    const node: MatrixNetworkNode = { id: foundry.utils.randomID(), name: text(answer.name), kind: kind as MatrixNetworkNode["kind"], description: "", securityNotes: "", hiddenFromPlayers: true };
    await updateMatrixHostDocument(record.document, addNetworkNode(record.data, node));
    const position = { hostId: record.data.id, nodeId: node.id, ...point };
    const key = editorPositionKey(position);
    await saveMatrixEditorLayout({
        ...layout,
        positions: [...layout.positions, position],
        excludedNodeKeys: (layout.excludedNodeKeys ?? []).filter((excluded) => excluded !== key),
    });
}

async function bindRun(layout: MatrixEditorLayout): Promise<void> {
    const positions = hostPositions(layout);
    if (!positions.length) throw new Error(t("placeHostFirst"));
    const scene = canvas.scene;
    if (!scene || scene.id !== layout.sceneId) throw new Error(t("noScene"));
    const runs = listMatrixRuns().filter((record) => record.data.status === "active");
    const answer = await input(t("bindRun"), `
        <label>${h(t("existingRun"))}<select name="runId"><option value="">${h(t("newRun"))}</option>${runs.map((record) => `<option value="${h(record.data.id)}"${record.data.id === layout.runId ? " selected" : ""}>${h(record.data.name)}</option>`).join("")}</select></label>
        <label>${h(t("newRunName"))}<input name="name"></label>`);
    if (!answer) return;
    if (canvas.scene !== scene) throw new Error(t("noScene"));
    const sceneMap = scene.getFlag("sr3e", "matrixMap") as { runId?: string } | undefined;
    const selected = text(answer.runId);
    const record = selected ? runs.find((entry) => entry.data.id === selected) : undefined;
    if (selected && !record) throw new Error(t("chooseRunFirst"));
    const newRun = selected ? undefined : createMatrixRun(foundry.utils.randomID(), text(answer.name), positions.map((position) => position.hostId));
    if ((layout.runId && layout.runId !== selected) || (sceneMap?.runId && sceneMap.runId !== selected)) {
        const dialog = foundry.applications.api.DialogV2 as unknown as { confirm(config: { window: { title: string }; content: string }): Promise<boolean | null> };
        if (!(await dialog.confirm({ window: { title: t("bindRun") }, content: `<p>${h(t("confirmRebindRun"))}</p>` }))) return;
        if (canvas.scene !== scene) throw new Error(t("noScene"));
    }
    let run: MatrixRun;
    if (record) {
        const hostIds = [...new Set([...record.data.hostIds, ...positions.map((position) => position.hostId)])];
        const hostStates = { ...record.data.hostStates };
        for (const id of hostIds) hostStates[id] ??= createMatrixHostRunState();
        run = { ...record.data, hostIds, hostStates };
        await updateMatrixRunDocument(record.document, run);
    } else {
        if (!newRun) throw new Error(t("chooseRunFirst"));
        run = newRun;
        await createMatrixRunDocument(run);
    }
    await rebindMatrixMap(scene as unknown as Parameters<typeof rebindMatrixMap>[0], run.id, layout.runId);
    const next = { ...layout, runId: run.id };
    await saveMatrixEditorLayout(next);
    await publish(next, run);
}

async function connectHosts(layout: MatrixEditorLayout, from: MatrixEditorPosition, to: MatrixEditorPosition): Promise<void> {
    if (from.nodeId || to.nodeId || from.hostId === to.hostId) throw new Error(t("connectHostsOnly"));
    const fromRecord = hostRecord(from.hostId);
    const toRecord = hostRecord(to.hostId);
    const linked = fromRecord.data.linkedHostIds.includes(to.hostId)
        || toRecord.data.linkedHostIds.includes(from.hostId);
    const dialog = foundry.applications.api.DialogV2 as unknown as { confirm(config: { window: { title: string }; content: string }): Promise<boolean | null> };
    if (linked && !(await dialog.confirm({ window: { title: t("removeLink") }, content: `<p>${h(t("confirmRemoveLink"))}</p>` }))) return;
    const fromHost = linked ? unlinkMatrixHost(fromRecord.data, to.hostId) : linkMatrixHosts(fromRecord.data, to.hostId);
    const toHost = linked ? unlinkMatrixHost(toRecord.data, from.hostId) : linkMatrixHosts(toRecord.data, from.hostId);
    await Promise.all([
        updateMatrixHostDocument(fromRecord.document, fromHost),
        updateMatrixHostDocument(toRecord.document, toHost),
    ]);
    await refreshHostUses(from.hostId, layout);
    await refreshHostUses(to.hostId, layout);
}

async function removeHostConnection(layout: MatrixEditorLayout, from: MatrixEditorPosition, to: MatrixEditorPosition): Promise<void> {
    if (!hostRecord(from.hostId).data.linkedHostIds.includes(to.hostId)) throw new Error(t("missingConnection"));
    await connectHosts(layout, from, to);
}

async function setLinkRevealed(layout: MatrixEditorLayout, from: MatrixEditorPosition, to: MatrixEditorPosition): Promise<void> {
    if (from.nodeId || to.nodeId) throw new Error(t("connectHostsOnly"));
    const record = currentRun(layout);
    const run = revealLink(record.data, listMatrixHosts().map((entry) => entry.data), from.hostId, to.hostId);
    await updateMatrixRunDocument(record.document, run);
    await publish(layout, run);
}

async function toggleResource(layout: MatrixEditorLayout, position: MatrixEditorPosition): Promise<void> {
    if (!position.nodeId) throw new Error(t("chooseResource"));
    const record = hostRecord(position.hostId);
    const node = record.data.networkNodes.find((entry) => entry.id === position.nodeId);
    if (!node) throw new Error(t("missingResource"));
    const host = { ...record.data, networkNodes: record.data.networkNodes.map((entry) =>
        entry.id === node.id ? { ...entry, hiddenFromPlayers: !entry.hiddenFromPlayers } : entry), updatedAt: Date.now() };
    await saveHost(record, host, layout);
}

function selectedPositions(layout: MatrixEditorLayout, keys: Set<string>): MatrixEditorPosition[] {
    return layout.positions.filter((position) => keys.has(editorPositionKey(position)));
}

async function setSelectedHostsRevealed(
    layout: MatrixEditorLayout,
    positions: MatrixEditorPosition[],
    revealed: boolean,
): Promise<void> {
    const record = currentRun(layout);
    const hostIds = new Set(positions.filter((position) => !position.nodeId && record.data.hostIds.includes(position.hostId))
        .map((position) => position.hostId));
    if (!hostIds.size) return;
    let run = record.data;
    if (revealed) {
        for (const hostId of hostIds) run = revealHost(run, hostId);
    } else {
        const navigation = run.navigation ?? { knownHostIds: [], knownLinks: [], locations: {} };
        if (Object.values(navigation.locations).some((hostId) => hostIds.has(hostId))) {
            throw new Error(t("cannotHideOccupiedHost"));
        }
        run = {
            ...run,
            navigation: {
                ...navigation,
                knownHostIds: navigation.knownHostIds.filter((hostId) => !hostIds.has(hostId)),
                knownLinks: navigation.knownLinks.filter((edge) => !hostIds.has(edge.from) && !hostIds.has(edge.to)),
            },
        };
    }
    await updateMatrixRunDocument(record.document, run);
    await publish(layout, run);
}

async function setSelectedResourcesVisible(
    layout: MatrixEditorLayout,
    positions: MatrixEditorPosition[],
    visible: boolean,
): Promise<void> {
    const grouped = new Map<string, Set<string>>();
    for (const position of positions) {
        if (!position.nodeId) continue;
        const nodeIds = grouped.get(position.hostId) ?? new Set<string>();
        nodeIds.add(position.nodeId);
        grouped.set(position.hostId, nodeIds);
    }
    for (const [hostId, nodeIds] of grouped) {
        const record = hostRecord(hostId);
        const host = {
            ...record.data,
            networkNodes: record.data.networkNodes.map((node) =>
                nodeIds.has(node.id) ? { ...node, hiddenFromPlayers: !visible } : node),
            updatedAt: Date.now(),
        };
        await saveHost(record, host, layout);
    }
}

async function setRunResourcesRevealed(
    layout: MatrixEditorLayout,
    positions: MatrixEditorPosition[],
    revealed: boolean,
): Promise<void> {
    const record = currentRun(layout);
    const hosts = listMatrixHosts().map((entry) => entry.data);
    let run = record.data;
    for (const position of positions) {
        if (!position.nodeId) continue;
        const reference = { hostId: position.hostId, nodeId: position.nodeId };
        if (!run.hostIds.includes(position.hostId)
            || !hosts.some((host) => host.id === position.hostId && host.networkNodes.some((node) => node.id === position.nodeId))) continue;
        const known = isNetworkNodeKnown(run, reference);
        if (revealed && !known) run = revealNetworkNode(run, hosts, reference);
        else if (!revealed && known) run = forgetNetworkNode(run, reference);
    }
    if (run === record.data) return;
    await updateMatrixRunDocument(record.document, run);
    await publishPlayerViews(run, hosts);
    await syncConfiguredMatrixMaps(run, hosts);
    if (!canvas.scene || canvas.scene.id !== layout.sceneId) throw new Error(t("noScene"));
    await publishMatrixEditorLayout(layout, run, hosts, canvas.scene as unknown as EditorScene);
}

async function removeSelectedFromLayout(layout: MatrixEditorLayout, positions: MatrixEditorPosition[]): Promise<void> {
    const keys = new Set(positions.map((position) => editorPositionKey(position)));
    const excludedNodeKeys = new Set(layout.excludedNodeKeys ?? []);
    for (const position of positions) {
        if (position.nodeId) excludedNodeKeys.add(editorPositionKey(position));
    }
    const next = {
        ...layout,
        positions: layout.positions.filter((position) => !keys.has(editorPositionKey(position))),
        excludedNodeKeys: [...excludedNodeKeys],
    };
    await saveMatrixEditorLayout(next);
    if (next.runId) await publish(next, currentRun(next).data);
}

function findPosition(layout: MatrixEditorLayout, point: Point): MatrixEditorPosition | undefined {
    const radius = (canvas.scene?.grid.size ?? 100) * 0.6;
    return [...layout.positions].reverse().find((position) => Math.hypot(position.x - point.x, position.y - point.y) <= radius);
}

function findConnection(layout: MatrixEditorLayout, point: Point): { from: MatrixEditorPosition; to: MatrixEditorPosition } | undefined {
    const positions = hostPositions(layout);
    const hosts = listMatrixHosts().map((entry) => entry.data);
    let best: { from: MatrixEditorPosition; to: MatrixEditorPosition; distance: number } | undefined;
    for (const from of positions) {
        const host = hosts.find((entry) => entry.id === from.hostId);
        for (const to of positions) {
            if (!host?.linkedHostIds.includes(to.hostId)) continue;
            const dx = to.x - from.x, dy = to.y - from.y;
            const length = Math.hypot(dx, dy);
            if (length < 1) continue;
            const reverse = hosts.find((entry) => entry.id === to.hostId)?.linkedHostIds.includes(from.hostId);
            const offset = reverse ? 8 : 0;
            const x = from.x - dy / length * offset, y = from.y + dx / length * offset;
            const along = ((point.x - x) * dx + (point.y - y) * dy) / (length * length);
            if (along < 0 || along > 1) continue;
            const distance = Math.hypot(point.x - x - along * dx, point.y - y - along * dy);
            if (distance <= 8 && (!best || distance < best.distance)) best = { from, to, distance };
        }
    }
    return best;
}

function eventPosition(event: PIXI.FederatedEvent): Point {
    return (event as unknown as { getLocalPosition(target: PIXI.Container): Point }).getLocalPosition(canvas.stage);
}

function report(error: unknown): void {
    console.error("SR3E | Matrix scene editor failed", error);
    ui.notifications.error(error instanceof Error ? error.message : String(error));
}

export function registerMatrixEditor(): void {
    const Base = (foundry.canvas as unknown as { layers: { InteractionLayer: typeof InteractionLayer } }).layers.InteractionLayer;
    class MatrixEditorLayer extends Base {
        private first?: MatrixEditorPosition;
        private dragging?: MatrixEditorPosition;
        private dragOffset?: Point;
        private dragPreview?: Point;
        private selectionBox?: { start: Point; current: Point; additive: boolean };
        private selectedKeys = new Set<string>();
        private renderedLayout?: MatrixEditorLayout;
        private renderedHosts: MatrixHost[] = [];
        private renderedKnown = new Set<string>();
        private renderedKnownNodes = new Set<string>();
        private renderedLinks = new Set<string>();
        private connectionLayer?: PIXI.Container;
        private connectionGraphics?: PIXI.Graphics;
        private selectionGraphics?: PIXI.Graphics;
        private visuals = new Map<string, { sprite: PIXI.Sprite; label: PIXI.Text; labelOffset: number }>();
        private busy = false;

        static get layerOptions() {
            return { ...super.layerOptions, name: "sr3eMatrix", zIndex: 900 };
        }

        static prepareSceneControls() {
            if (!(game.user as { isGM?: boolean } | null)?.isGM) return null;
            const tool = (name: string, order: number, icon: string, button = false, onChange?: () => void) => ({
                name, order, icon, title: `sr3e.matrixEditor.${name}`, button, onChange,
            });
            return {
                name: "sr3eMatrix", order: 11, title: "sr3e.matrixEditor.title", icon: "fa-solid fa-network-wired",
                onChange: (_event: Event, active: boolean) => { if (active) (canvas as unknown as { sr3eMatrix: MatrixEditorLayer }).sr3eMatrix.activate(); },
                onToolChange: () => {
                    const layer = (canvas as unknown as { sr3eMatrix: MatrixEditorLayer }).sr3eMatrix;
                    layer.first = undefined;
                    layer.cancelDrag();
                    layer.selectionBox = undefined;
                    void closeMatrixEditorMenu().catch(report);
                    layer.redraw();
                },
                tools: {
                    actions: tool("actions", 1, "fa-solid fa-list"),
                    bindRun: tool("bindRun", 9, "fa-solid fa-play", true, () => { void this.instance.run(() => bindRun(currentLayout())); }),
                    manager: tool("manager", 10, "fa-solid fa-gear", true, () => MatrixHostManagerApp.open()),
                    monitor: tool("monitor", 11, "fa-solid fa-diagram-project", true, () => MatrixRunMonitorApp.open()),
                },
                activeTool: "actions",
            };
        }

        static get instance(): MatrixEditorLayer {
            return (canvas as unknown as { sr3eMatrix: MatrixEditorLayer }).sr3eMatrix;
        }

        protected _activate(): void { this.redraw(); }
        protected _deactivate(): void {
            this.first = undefined;
            this.cancelDrag();
            this.selectionBox = undefined;
            this.selectedKeys.clear();
            void closeMatrixEditorMenu().catch(report);
            this.removeChildren().forEach((child) => child.destroy({ children: true }));
        }

        async run(action: () => Promise<void>): Promise<void> {
            if (this.busy) return;
            this.busy = true;
            try { await action(); this.redraw(); } catch (error) { report(error); } finally { this.busy = false; }
        }

        redraw(): void {
            this.removeChildren().forEach((child) => child.destroy({ children: true }));
            this.visuals.clear();
            this.connectionLayer = undefined;
            this.connectionGraphics = undefined;
            this.selectionGraphics = undefined;
            if (!this.active || !(game.user as { isGM?: boolean } | null)?.isGM || !canvas.scene) return;
            try {
                const layout = currentLayout();
                const hosts = listMatrixHosts().map((entry) => entry.data);
                const run = layout.runId ? listMatrixRuns().find((entry) => entry.data.id === layout.runId)?.data : undefined;
                const known = new Set(run?.navigation?.knownHostIds ?? []);
                const runHostIds = new Set(run?.hostIds ?? []);
                const knownNetworkNodes = new Set((run?.navigation?.knownNetworkNodes ?? []).map(({ hostId, nodeId }) =>
                    JSON.stringify([hostId, nodeId])));
                this.renderedLinks = new Set(run?.navigation?.knownLinks.map((edge) => JSON.stringify([edge.from, edge.to])) ?? []);
                this.renderedLayout = layout;
                this.renderedHosts = hosts;
                this.renderedKnown = known;
                this.renderedKnownNodes = knownNetworkNodes;
                this.connectionLayer = new PIXI.Container();
                this.connectionLayer.eventMode = "none";
                this.addChild(this.connectionLayer);
                this.redrawConnections();
                const size = canvas.scene.grid.size;
                for (const position of layout.positions) {
                    const host = hosts.find((entry) => entry.id === position.hostId);
                    const node = position.nodeId ? host?.networkNodes.find((entry) => entry.id === position.nodeId) : undefined;
                    if (!host || (position.nodeId && !node)) continue;
                    const sprite = PIXI.Sprite.from(matrixIcon(node?.kind ?? "host", matrixTokenFolder(), node ? node.image : host.image));
                    const point = this.previewPosition(position);
                    const spriteSize = size * (node ? 0.65 : 1);
                    sprite.anchor.set(0.5); sprite.position.set(point.x, point.y);
                    sprite.width = sprite.height = spriteSize;
                    sprite.eventMode = "none";
                    this.addChild(sprite);
                    const nodeKnown = node && knownNetworkNodes.has(JSON.stringify([host.id, node.id]));
                    const visibleNode = node && (!node.hiddenFromPlayers || nodeKnown)
                        && (known.has(host.id) || ((node.kind === "access" || node.kind === "device") && runHostIds.has(host.id)));
                    const revealed = node ? Boolean(visibleNode) : known.has(host.id);
                    const label = new PIXI.Text(`${revealed ? "●" : "○"} ${node?.name ?? host.name}`, { fontSize: Math.max(14, size * 0.18), fill: revealed ? "#80ffbd" : "white", stroke: "black", strokeThickness: 4, align: "center" });
                    label.resolution = Math.max(2, window.devicePixelRatio);
                    label.anchor.set(0.5, 0); label.position.set(point.x, point.y + size * 0.5);
                    label.eventMode = "none";
                    this.addChild(label);
                    this.visuals.set(editorPositionKey(position), { sprite, label, labelOffset: size * 0.5 });
                }
                this.drawSelectionOverlay();
            } catch (error) { report(error); }
        }

        private previewPosition(position: MatrixEditorPosition): Point {
            return this.dragging && this.dragPreview
                && editorPositionKey(position) === editorPositionKey(this.dragging)
                ? this.dragPreview
                : position;
        }

        private redrawConnections(): void {
            if (!this.connectionLayer || !this.renderedLayout) return;
            const tokenSize = canvas.scene?.grid.size ?? 100;
            let graphics = this.connectionGraphics;
            if (!graphics) {
                graphics = new PIXI.Graphics();
                graphics.eventMode = "none";
                this.connectionGraphics = graphics;
                this.connectionLayer.addChild(graphics);
            } else {
                graphics.clear();
                for (const child of [...this.connectionLayer.children]) {
                    if (child === graphics) continue;
                    this.connectionLayer.removeChild(child);
                    child.destroy({ children: true });
                }
            }
            const positions = new Map(this.renderedLayout.positions.map((position) => [
                editorPositionKey(position), this.previewPosition(position),
            ]));
            for (const host of this.renderedHosts) {
                const from = positions.get(editorPositionKey({ hostId: host.id }));
                if (!from) continue;
                for (const id of host.linkedHostIds) {
                    const to = positions.get(editorPositionKey({ hostId: id }));
                    if (!to) continue;
                    const revealed = this.renderedLinks.has(JSON.stringify([host.id, id]));
                    const reverse = this.renderedHosts.find((entry) => entry.id === id)?.linkedHostIds.includes(host.id);
                    drawMatrixConnection(this.connectionLayer, graphics, from, to, {
                        revealed: Boolean(revealed), directed: true, offset: reverse ? 8 : 0, tokenSize,
                    });
                }
                for (const node of host.networkNodes) {
                    const to = positions.get(editorPositionKey({ hostId: host.id, nodeId: node.id }));
                    if (to) drawMatrixConnection(this.connectionLayer, graphics, from, to, {
                        revealed: this.renderedKnown.has(host.id)
                            && (!node.hiddenFromPlayers || this.renderedKnownNodes.has(JSON.stringify([host.id, node.id]))),
                        directed: false, tokenSize: tokenSize * 0.65,
                    });
                }
            }
        }

        private cancelDrag(): void {
            this.dragging = undefined;
            this.dragOffset = undefined;
            this.dragPreview = undefined;
        }

        private drawSelectionOverlay(): void {
            if (!this.selectionGraphics) {
                this.selectionGraphics = new PIXI.Graphics();
                this.selectionGraphics.eventMode = "none";
                this.addChild(this.selectionGraphics);
            }
            const graphics = this.selectionGraphics;
            graphics.clear();
            const size = canvas.scene?.grid.size ?? 100;
            for (const position of this.renderedLayout?.positions ?? []) {
                if (!this.selectedKeys.has(editorPositionKey(position))) continue;
                const point = this.previewPosition(position);
                graphics.lineStyle(3, 0x54d6ff, 0.95).drawCircle(point.x, point.y, size * (position.nodeId ? 0.43 : 0.58));
            }
            if (this.selectionBox) {
                const { start, current } = this.selectionBox;
                graphics.lineStyle(2, 0x54d6ff, 0.9)
                    .drawRect(Math.min(start.x, current.x), Math.min(start.y, current.y),
                        Math.abs(start.x - current.x), Math.abs(start.y - current.y));
            }
        }

        protected _onClickLeft(event: PIXI.FederatedEvent): void {
            const first = this.first;
            const point = eventPosition(event);
            if (!first) {
                const position = findPosition(currentLayout(), point);
                const key = position && editorPositionKey(position);
                const additive = Boolean((event as unknown as { nativeEvent?: MouseEvent }).nativeEvent?.shiftKey);
                if (position && key) {
                    if (additive) {
                        const next = new Set(this.selectedKeys);
                        if (next.has(key)) next.delete(key);
                        else next.add(key);
                        this.selectedKeys = next;
                    } else if (!this.selectedKeys.has(key)) this.selectedKeys = new Set([key]);
                    this.drawSelectionOverlay();
                } else if (!position && !this.selectionBox) {
                    this.selectedKeys.clear();
                    this.drawSelectionOverlay();
                }
                return;
            }
            void this.run(async () => {
                const layout = currentLayout();
                const selected = findPosition(layout, point);
                if (!selected || selected.nodeId || selected.hostId === first.hostId) throw new Error(t("connectHostsOnly"));
                this.first = undefined;
                await connectHosts(layout, first, selected);
            });
        }

        protected _onClickRight(event: PIXI.FederatedEvent): void {
            const nativeEvent = (event as unknown as { nativeEvent: MouseEvent }).nativeEvent;
            nativeEvent.preventDefault();
            if (this.first) {
                this.first = undefined;
                void closeMatrixEditorMenu().catch(report);
                ui.notifications.info(t("connectionCancelled"));
                return;
            }
            const point = eventPosition(event);
            void this.run(async () => {
                const layout = currentLayout();
                const selected = findPosition(layout, point);
                const sceneId = layout.sceneId;
                const action = (label: string, icon: string, operation: (fresh: MatrixEditorLayout) => Promise<void>): MatrixMenuAction => ({
                    label: t(label), icon, action: () => {
                        void this.run(async () => {
                            const fresh = currentLayout();
                            if (fresh.sceneId !== sceneId) throw new Error(t("noScene"));
                            await operation(fresh);
                        });
                    },
                });
                let actions: MatrixMenuAction[];
                const selectedGroup = selectedPositions(layout, this.selectedKeys);
                const onSelection = selectedGroup.length > 1
                    && (!selected || this.selectedKeys.has(editorPositionKey(selected)));
                if (onSelection) {
                    const keys = new Set(selectedGroup.map((position) => editorPositionKey(position)));
                    const selectedHosts = selectedGroup.filter((position) => !position.nodeId);
                    const selectedResources = selectedGroup.filter((position) => Boolean(position.nodeId));
                    const groupAction = (
                        label: string,
                        icon: string,
                        operation: (fresh: MatrixEditorLayout, positions: MatrixEditorPosition[]) => Promise<void>,
                    ): MatrixMenuAction => ({
                        label: t(label), icon, action: () => {
                            void this.run(async () => {
                                const fresh = currentLayout();
                                if (fresh.sceneId !== sceneId) throw new Error(t("noScene"));
                                await operation(fresh, selectedPositions(fresh, keys));
                                this.selectedKeys.clear();
                            });
                        },
                    });
                    actions = [groupAction("removeSelected", "fa-solid fa-trash", removeSelectedFromLayout)];
                    if (selectedHosts.length && layout.runId) {
                        const run = listMatrixRuns().find((record) => record.data.id === layout.runId)?.data;
                        if (run?.status === "active") {
                            const known = new Set(run.navigation?.knownHostIds ?? []);
                            const runHostIds = new Set(run.hostIds);
                            if (selectedHosts.some((position) => runHostIds.has(position.hostId) && !known.has(position.hostId))) {
                                actions.push(groupAction("revealSelectedHosts", "fa-solid fa-eye", (fresh, positions) =>
                                    setSelectedHostsRevealed(fresh, positions, true)));
                            }
                            if (selectedHosts.some((position) => runHostIds.has(position.hostId) && known.has(position.hostId))) {
                                actions.push(groupAction("hideSelectedHosts", "fa-solid fa-eye-slash", (fresh, positions) =>
                                    setSelectedHostsRevealed(fresh, positions, false)));
                            }
                        }
                    }
                    if (selectedResources.length) {
                        const nodes = selectedResources.flatMap((position) => {
                            const host = listMatrixHosts().find((record) => record.data.id === position.hostId)?.data;
                            const node = host?.networkNodes.find((entry) => entry.id === position.nodeId);
                            return node ? [node] : [];
                        });
                        if (nodes.some((node) => node.hiddenFromPlayers)) {
                            actions.push(groupAction("revealSelectedResources", "fa-solid fa-eye", (fresh, positions) =>
                                setSelectedResourcesVisible(fresh, positions, true)));
                        }
                        if (nodes.some((node) => !node.hiddenFromPlayers)) {
                            actions.push(groupAction("hideSelectedResources", "fa-solid fa-eye-slash", (fresh, positions) =>
                                setSelectedResourcesVisible(fresh, positions, false)));
                        }
                        const run = layout.runId ? listMatrixRuns().find((record) => record.data.id === layout.runId)?.data : undefined;
                        if (run?.status === "active") {
                            const eligible = selectedResources.flatMap((position) => position.nodeId && run.hostIds.includes(position.hostId)
                                ? [{ hostId: position.hostId, nodeId: position.nodeId }] : []);
                            if (eligible.some((reference) => !isNetworkNodeKnown(run, reference))) {
                                actions.push(groupAction("revealSelectedRunResources", "fa-solid fa-eye", (fresh, positions) =>
                                    setRunResourcesRevealed(fresh, positions, true)));
                            }
                            if (eligible.some((reference) => isNetworkNodeKnown(run, reference))) {
                                actions.push(groupAction("forgetSelectedRunResources", "fa-solid fa-eye-slash", (fresh, positions) =>
                                    setRunResourcesRevealed(fresh, positions, false)));
                            }
                        }
                    }
                } else if (selected?.nodeId) {
                    actions = [action("resourceVisibility", "fa-solid fa-eye", (fresh) => toggleResource(fresh, selected))];
                    const run = layout.runId ? listMatrixRuns().find((record) => record.data.id === layout.runId)?.data : undefined;
                    if (run?.status === "active" && run.hostIds.includes(selected.hostId)) {
                        const isKnown = isNetworkNodeKnown(run, { hostId: selected.hostId, nodeId: selected.nodeId });
                        actions.unshift(action(isKnown ? "forgetRunResource" : "revealRunResource", isKnown ? "fa-solid fa-eye-slash" : "fa-solid fa-eye",
                            (fresh) => setRunResourcesRevealed(fresh, [selected], !isKnown)));
                    }
                } else if (selected) {
                    actions = [
                        { label: t("connect"), icon: "fa-solid fa-arrow-right", action: () => { this.first = selected; ui.notifications.info(t("chooseDestination")); } },
                        { label: t("editHost"), icon: "fa-solid fa-pen", action: () => MatrixHostManagerApp.open(selected.hostId) },
                    ];
                    const run = layout.runId
                        ? listMatrixRuns().find((record) => record.data.id === layout.runId)?.data
                        : undefined;
                    if (run?.status === "active" && run.hostIds.includes(selected.hostId)
                        && run.navigation?.knownHostIds.includes(selected.hostId)) {
                        actions.splice(1, 0, action("hideHost", "fa-solid fa-eye-slash", (fresh) =>
                            setSelectedHostsRevealed(fresh, [selected], false)));
                    } else {
                        actions.splice(1, 0, action("revealHost", "fa-solid fa-eye", (fresh) =>
                            setSelectedHostsRevealed(fresh, [selected], true)));
                    }
                } else {
                    const connection = findConnection(layout, point);
                    if (connection) {
                        const direction = `${hostRecord(connection.from.hostId).data.name} → ${hostRecord(connection.to.hostId).data.name}`;
                        actions = [
                            action("revealLink", "fa-solid fa-eye", (fresh) => setLinkRevealed(fresh, connection.from, connection.to)),
                            action("removeLink", "fa-solid fa-link-slash", (fresh) => removeHostConnection(fresh, connection.from, connection.to)),
                        ].map((entry) => ({ ...entry, label: `${entry.label}: ${direction}` }));
                    } else {
                        actions = [
                            action("host", "fa-solid fa-server", (fresh) => createHostAt(fresh, point)),
                            action("existingHost", "fa-solid fa-folder-open", (fresh) => addExistingHostAt(fresh, point)),
                            action("resource", "fa-solid fa-file-circle-plus", (fresh) => createResourceAt(fresh, point)),
                        ];
                    }
                }
                await showMatrixEditorMenu(nativeEvent, actions);
            });
        }

        protected _onClickLeft2(event: PIXI.FederatedEvent): void {
            void this.run(async () => {
                const selected = findPosition(currentLayout(), eventPosition(event));
                if (!selected) return;
                const record = hostRecord(selected.hostId);
                MatrixHostManagerApp.open(record.data.id);
            });
        }

        protected _onDragLeftStart(event: PIXI.FederatedEvent): void {
            if (game.activeTool !== "actions" || this.busy) return;
            const point = eventPosition(event);
            const selected = findPosition(currentLayout(), point);
            const additive = Boolean((event as unknown as { nativeEvent?: MouseEvent }).nativeEvent?.shiftKey);
            if (!selected) {
                this.selectionBox = { start: point, current: point, additive };
                this.drawSelectionOverlay();
                return;
            }
            const key = editorPositionKey(selected);
            if (!this.selectedKeys.has(key)) this.selectedKeys = new Set([key]);
            this.dragging = selected;
            this.dragOffset = { x: point.x - selected.x, y: point.y - selected.y };
            this.dragPreview = { x: selected.x, y: selected.y };
        }

        protected _onDragLeftMove(event: PIXI.FederatedEvent): void {
            if (this.selectionBox) {
                this.selectionBox.current = eventPosition(event);
                this.drawSelectionOverlay();
                return;
            }
            if (!this.dragging || !this.dragOffset) return;
            const pointer = eventPosition(event);
            this.dragPreview = { x: pointer.x - this.dragOffset.x, y: pointer.y - this.dragOffset.y };
            const visual = this.visuals.get(editorPositionKey(this.dragging));
            if (!visual) return;
            visual.sprite.position.set(this.dragPreview.x, this.dragPreview.y);
            visual.label.position.set(this.dragPreview.x, this.dragPreview.y + visual.labelOffset);
            this.redrawConnections();
            this.drawSelectionOverlay();
        }

        protected _onDragLeftDrop(event: PIXI.FederatedEvent): void {
            if (this.selectionBox) {
                const { start, additive } = this.selectionBox;
                const end = eventPosition(event);
                const left = Math.min(start.x, end.x), right = Math.max(start.x, end.x);
                const top = Math.min(start.y, end.y), bottom = Math.max(start.y, end.y);
                const layout = currentLayout();
                const enclosed = layout.positions.filter((position) =>
                    position.x >= left && position.x <= right && position.y >= top && position.y <= bottom);
                this.selectedKeys = additive
                    ? new Set([...this.selectedKeys, ...enclosed.map((position) => editorPositionKey(position))])
                    : new Set(enclosed.map((position) => editorPositionKey(position)));
                this.selectionBox = undefined;
                this.drawSelectionOverlay();
                return;
            }
            const selected = this.dragging;
            const offset = this.dragOffset;
            if (!selected || !offset) return;
            const pointer = eventPosition(event);
            const point = { x: pointer.x - offset.x, y: pointer.y - offset.y };
            void this.run(async () => {
                try {
                    const layout = currentLayout();
                    const key = editorPositionKey(selected);
                    const next = { ...layout, positions: layout.positions.map((position) => editorPositionKey(position) === key ? { ...position, x: point.x, y: point.y } : position) };
                    await saveMatrixEditorLayout(next);
                    if (next.runId) await publish(next, currentRun(next).data);
                } finally {
                    this.cancelDrag();
                }
            });
        }

        protected _onDragLeftCancel(): void {
            this.cancelDrag();
            this.selectionBox = undefined;
            this.redraw();
        }
    }

    const layers = CONFIG.Canvas.layers as unknown as Record<string, { layerClass: typeof MatrixEditorLayer; group: string }>;
    layers.sr3eMatrix = { layerClass: MatrixEditorLayer, group: "interface" };
    const refresh = () => {
        if (!(game.user as { isGM?: boolean } | null)?.isGM) return;
        const layer = (canvas as unknown as { sr3eMatrix?: MatrixEditorLayer }).sr3eMatrix;
        if (layer?.active) layer.redraw();
    };
    for (const hook of ["updateItem", "deleteItem", "updateJournalEntry", "deleteJournalEntry", "updateSetting", "sr3eMatrixIconsReady"]) {
        Hooks.on(hook, refresh);
    }
}
