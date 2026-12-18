<script lang="ts">
import { onDestroy, onMount } from "svelte";
import { localize } from "../../services/utilities";
import { deckMemoryUsage, memoryAdmission, programSize, type DeckProgram } from "../../services/matrix/deckMemory";
import { MATRIX_OPERATION_TARGETS, MATRIX_OPERATIONS, matrixOperationsForTarget, type MatrixOperationTarget } from "../../services/matrix/deckOperations";
import { MATRIX_SUBSYSTEMS, type MatrixSubsystem } from "../../services/matrix/matrixTypes";
import { buildCyberdeckStatSetup, buildSkillSetup } from "../../services/combat/procedures/simpleSetups";
import { hasComposerForActor, openComposer } from "../../services/combat/procedures/composerService.svelte";
import { totalNumber } from "../../models/common/modifiableNumber";
import { programTargetNumberModifier } from "../../services/matrix/programModifier";
import { matrixUtilityMetadata } from "../../services/matrix/matrixUtilityMetadata";
import { deckDetectionFactor } from "../items/cyberdeckCalculations";
import { serializeByKey } from "../../services/writeQueue";
import { isDirectHostEntry, reachableHosts, type MatrixTargetSelection } from "../../services/matrix/matrixNavigation";
import {
    clearMatrixMove, readMoveRequest, readPlayerView, requestMatrixMove, targetedMatrixHost,
    targetedMatrixSelection,
} from "../../services/matrix/matrixPlayerAccess";

const p = $props<{ actor: Actor; deck: Item }>();
const text = (key: string) => localize(`sr3e.deckConsole.${key}`);
const personaStats = ["bod", "evasion", "sensor", "masking"] as const;
const skillFlag = "matrixConsoleSkill";
function readSkillSelection(): { skillId: string; specialization: string } {
    const saved = p.actor.getFlag("sr3e", skillFlag) as { skillId?: unknown; specialization?: unknown } | undefined;
    if (!saved || typeof saved.skillId !== "string" || typeof saved.specialization !== "string") {
        return { skillId: "", specialization: "" };
    }
    const skill = (Array.from(p.actor.items) as Item[]).find((item) =>
        item.id === saved.skillId && item.type === "skill"
        && (item.system as Record<string, any>).skillType === "active");
    if (!skill) return { skillId: "", specialization: "" };
    const specializations = ((skill.system as Record<string, any>).activeSkill?.specializations ?? []) as Array<{ name: string }>;
    return {
        skillId: saved.skillId,
        specialization: specializations.some((entry) => entry.name === saved.specialization) ? saved.specialization : "",
    };
}
const savedSkill = readSkillSelection();
let version = $state(0);
let operationId = $state(MATRIX_OPERATIONS[0].id);
let operationTarget = $state<MatrixOperationTarget>(MATRIX_OPERATIONS[0].target);
let skillId = $state(savedSkill.skillId);
let specialization = $state(savedSkill.specialization);
let targetNumber = $state(4);
let utilityId = $state("");
let busy = $state(false);
let actorVersion = $state(0);
let selectedHostId = $state("");
let selectedMatrixTarget = $state<MatrixTargetSelection | null>(null);
let searchCategory = $state<"file" | "device">("file");
let searchQuery = $state("");

function refresh(item: Item): void {
    if (item.parent?.uuid === p.actor.uuid) version++;
}
const hooks = ["createItem", "updateItem", "deleteItem"].map((name) => [name, Hooks.on(name, refresh)] as const);
function refreshTargetSelection(): void {
    try {
        const view = readPlayerView(p.actor);
        selectedMatrixTarget = view
            ? targetedMatrixSelection(view.runId)
            : null;
    } catch (error) {
        console.error("SR3E | Matrix target selection failed", error);
        ui.notifications.warn(error instanceof Error ? error.message : String(error));
        selectedMatrixTarget = null;
    }
}
function handleTargetToken(): void {
    refreshTargetSelection();
}
const actorHook = Hooks.on("updateActor", (actor: Actor) => {
    if (actor.uuid === p.actor.uuid) {
        actorVersion++;
        refreshTargetSelection();
    }
});
const targetHook = Hooks.on("targetToken", handleTargetToken);
onMount(refreshTargetSelection);
onDestroy(() => {
    hooks.forEach(([name, id]) => Hooks.off(name, id));
    Hooks.off("updateActor", actorHook);
    Hooks.off("targetToken", targetHook);
});

const items = $derived.by(() => { void version; return Array.from(p.actor.items) as Item[]; });
const deckExists = $derived(items.some((item) => item.id === p.deck.id));
const system = $derived.by(() => { void version; return p.deck.system as Record<string, any>; });
const programs = $derived(items.filter((item) => item.type === "matrixprogram"));
const skills = $derived(items.filter((item) => item.type === "skill" && (item.system as Record<string, any>).skillType === "active"));
const selectedSkill = $derived(skills.find((item) => item.id === skillId));
const specs = $derived(((selectedSkill?.system as Record<string, any> | undefined)?.activeSkill?.specializations ?? []) as Array<{ name: string }>);
const deckPrograms = $derived(programs.filter((item) => (item.system as Record<string, any>).deckId === p.deck.id));
const availablePrograms = $derived(programs.filter((item) => !(item.system as Record<string, any>).deckId || !items.some((deck) => deck.type === "cyberdeck" && deck.id === (item.system as Record<string, any>).deckId)));
const activePrograms = $derived(deckPrograms.filter((item) => (item.system as Record<string, any>).loaded));
function snapshot(item: Item): DeckProgram {
    const data = item.system as Record<string, any>;
    return { id: item.id, system: { deckId: data.deckId, loaded: data.loaded, size: data.size } };
}
const usage = $derived(deckMemoryUsage(programs.map(snapshot), p.deck.id));
const operation = $derived(MATRIX_OPERATIONS.find((entry) => entry.id === operationId) ?? MATRIX_OPERATIONS[0]);
const matchingUtilities = $derived(activePrograms.filter((item) =>
    operation.utility !== "none" && (item.system as Record<string, any>).utilityType === operation.utility));
const unclassifiedPrograms = $derived(programs.filter((item) =>
    !(item.system as Record<string, any>).utilityType
    && !(item.system as Record<string, any>).isSleaze
    && !matrixUtilityMetadata(item)));
const targetOperations = $derived(matrixOperationsForTarget(operationTarget));
const storageMax = $derived(Number(system.memory?.storage?.max ?? 0));
const activeMax = $derived(Number(system.memory?.active?.max ?? 0));
const matrixView = $derived.by(() => { void actorVersion; return readPlayerView(p.actor); });
const pendingMove = $derived.by(() => { void actorVersion; return readMoveRequest(p.actor); });
const reachable = $derived(matrixView ? reachableHosts(matrixView) : []);
const currentHost = $derived(matrixView?.hosts.find((host) => host.id === matrixView.currentHostId));
const selectedMatrixNode = $derived(
    matrixView?.nodes?.find((node) =>
        selectedMatrixTarget?.kind === "node"
        && node.hostId === selectedMatrixTarget.hostId && node.nodeId === selectedMatrixTarget.nodeId),
);
const selectedMatrixHost = $derived(
    matrixView?.hosts.find((host) =>
        selectedMatrixTarget?.kind === "host" && host.id === selectedMatrixTarget.hostId),
);
const selectedMatrixNodeHostName = $derived(
    selectedMatrixNode?.hostName
        ?? matrixView?.hosts.find((host) => host.id === selectedMatrixNode?.hostId)?.name,
);
function isMatrixSubsystem(value: string): value is MatrixSubsystem {
    return MATRIX_SUBSYSTEMS.some((subsystem) => subsystem === value);
}
const selectedTargetType = $derived.by((): MatrixOperationTarget | null => {
    if (selectedMatrixHost) return "host";
    if (!selectedMatrixNode) return null;
    switch (selectedMatrixNode.kind) {
        case "file":
        case "database": return "file";
        case "device": return "device";
        case "access": return "access";
        case "subsystem": return "subsystem";
        default: return "icon";
    }
});
const operationHost = $derived.by(() => {
    if (operation.id === "logonHost" && selectedHostId) {
        return reachable.find((host) => host.id === selectedHostId);
    }
    if (selectedMatrixNode) {
        return matrixView?.hosts.find((host) => host.id === selectedMatrixNode.hostId) ?? selectedMatrixNode;
    }
    if (selectedMatrixHost) return selectedMatrixHost;
    return operation.target === "grid" ? undefined : currentHost;
});
const automaticTargetNumber = $derived.by(() => {
    if (!isMatrixSubsystem(operation.subsystem)) return null;
    const rating = operationHost?.subsystems?.[operation.subsystem]
        ?? selectedMatrixNode?.subsystems?.[operation.subsystem];
    const subsystemBonus = operationHost?.subsystemBonus ?? selectedMatrixNode?.subsystemBonus ?? 0;
    return typeof rating === "number" && Number.isInteger(rating)
        ? rating + subsystemBonus
        : null;
});
const resolvedTargetNumber = $derived(automaticTargetNumber ?? targetNumber);

$effect(() => {
    const nextTarget = selectedTargetType;
    if (!nextTarget || nextTarget === operationTarget) return;
    operationTarget = nextTarget;
    const firstOperation = matrixOperationsForTarget(nextTarget)[0];
    if (firstOperation) operationId = firstOperation.id;
});
$effect(() => {
    if (selectedMatrixHost && reachable.some((host) => host.id === selectedMatrixHost.id)) {
        selectedHostId = selectedMatrixHost.id;
    }
});
$effect(() => {
    if (utilityId && !matchingUtilities.some((item) => item.id === utilityId)) utilityId = "";
});
$effect(() => {
    if (specialization && !specs.some((entry) => entry.name === specialization)) specialization = "";
});

function saveSkillSelection(): void {
    const selection = { skillId, specialization };
    void serializeByKey(`matrix-console-skill:${p.actor.uuid}`, async () => {
        await p.actor.setFlag("sr3e", skillFlag, selection);
    }).catch((error) => {
        console.error("SR3E | Matrix skill selection could not be saved", error);
        ui.notifications.error(text("skillSelectionSaveFailed"));
    });
}

async function navigationAction(action: () => Promise<void>): Promise<void> {
    try { await action(); }
    catch (error) {
        console.error("SR3E | Matrix navigation failed", error);
        ui.notifications.error(error instanceof Error ? error.message : String(error));
    }
}

function chooseTargetedHost(): void {
    try {
        if (!matrixView) throw new Error(text("navigationNoRun"));
        const target = targetedMatrixHost(matrixView.runId);
        if (!target || !reachable.some((host) => host.id === target)) throw new Error(text("navigationInvalidTarget"));
        selectedHostId = target;
        operationId = "logonHost";
    } catch (error) {
        console.error("SR3E | Matrix target selection failed", error);
        ui.notifications.warn(error instanceof Error ? error.message : String(error));
    }
}

async function updateProgram(program: Item, updates: Record<string, unknown>): Promise<void> {
    if (busy) return;
    busy = true;
    try {
        await program.update(updates);
    } catch (error) {
        console.error("SR3E | Cyberdeck program update failed", error);
        ui.notifications.error(text("updateFailed"));
    } finally {
        busy = false;
    }
}

function assign(program: Item): void {
    const result = memoryAdmission(programSize(snapshot(program)), usage.storage, storageMax);
    if (result === "size") { ui.notifications.warn(text("sizeRequired")); return; }
    if (result === "capacity") { ui.notifications.warn(text("storageFull")); return; }
    void updateProgram(program, { "system.deckId": p.deck.id, "system.loaded": false });
}

function toggleLoaded(program: Item): void {
    const loaded = Boolean((program.system as Record<string, any>).loaded);
    const result = memoryAdmission(programSize(snapshot(program)), usage.active, activeMax);
    if (!loaded && result === "size") { ui.notifications.warn(text("sizeRequired")); return; }
    if (!loaded && result === "capacity") { ui.notifications.warn(text("activeFull")); return; }
    void updateProgram(program, { "system.loaded": !loaded });
}

function canOpenComposer(): boolean {
    if (!system.jackedIn) { ui.notifications.warn(text("jackInFirst")); return false; }
    if (!hasComposerForActor(p.actor.id)) {
        ui.notifications.warn(text("openActorSheet"));
        p.actor.sheet?.render(true);
        return false;
    }
    return true;
}

function showComposer(setup: Parameters<typeof openComposer>[0]): void {
    openComposer(setup, p.actor);
    p.actor.sheet?.bringToTop();
}

function startPersona(stat: "bod" | "evasion" | "sensor" | "masking"): void {
    if (!canOpenComposer()) return;
    showComposer(buildCyberdeckStatSetup({ system: { persona: system.persona } }, stat, localize(CONFIG.SR3E.CYBERDECK[stat])));
}

function startOperation(): void {
    if (!canOpenComposer()) return;
    if (!selectedSkill || !skillId) { ui.notifications.warn(text("selectSkill")); return; }
    if (!Number.isInteger(resolvedTargetNumber) || resolvedTargetNumber < 2) { ui.notifications.warn(text("invalidTarget")); return; }
    const index = specialization === "" ? null : specs.findIndex((entry) => entry.name === specialization);
    if (index !== null && index < 0) { ui.notifications.warn(text("selectSkill")); return; }
    const hostLogin = ["logonHost", "logonLtg", "logonRtg"].includes(operation.id);
    const accessLogin = operation.id === "logonAccess" || operation.id === "logonDevice";
    if (operation.id === "searchResource") {
        if (!matrixView?.currentHostId || !selectedMatrixHost || selectedMatrixHost.id !== matrixView.currentHostId) {
            ui.notifications.warn(text("resourceSearchCurrentHost"));
            return;
        }
        if (!searchQuery.trim()) { ui.notifications.warn(text("resourceSearchQueryRequired")); return; }
        if (!game.users?.activeGM) { ui.notifications.warn(text("resourceSearchRequiresGM")); return; }
    }
    if (matrixView && hostLogin && !reachable.some((host) => host.id === selectedHostId)) {
        ui.notifications.warn(text("navigationInvalidTarget"));
        return;
    }
    if (accessLogin && (!matrixView || selectedMatrixTarget?.kind !== "node"
        || !selectedMatrixNode || !isDirectHostEntry(selectedMatrixNode)
        || (operation.id === "logonDevice" && selectedMatrixNode.kind !== "device")
        || (operation.id === "logonAccess" && selectedMatrixNode.kind !== "access")
        || (matrixView.loggedIn ?? Boolean(matrixView.currentHostId)))) {
        ui.notifications.warn(text("navigationAccessRequired"));
        return;
    }
    const login = hostLogin || accessLogin;
    const hostName = matrixView ? (login
        ? hostLogin
            ? reachable.find((host) => host.id === selectedHostId)?.name
            : selectedMatrixNode?.name
        : selectedMatrixNode?.name ?? selectedMatrixHost?.name ?? currentHost?.name) : undefined;
    const targetName = hostName ?? text(`targets.${operationTarget}`);
    const title = `${text(`operations.${operation.id}`)} — ${targetName}`;
    const setup = buildSkillSetup(p.actor as Parameters<typeof buildSkillSetup>[0], skillId, index, title, resolvedTargetNumber);
    setup.initialPoolKey = "hacking";
    setup.actionCost = operation.action;
    setup.defenseHint = null;
    if (operation.id === "searchResource" && matrixView) {
        setup.matrixResourceSearch = {
            runId: matrixView.runId, hostId: matrixView.currentHostId, deckId: p.deck.id,
            category: searchCategory, query: searchQuery.trim(),
        };
    }
    if (accessLogin && matrixView && selectedMatrixTarget?.kind === "node" && selectedMatrixNode
        && !(matrixView.loggedIn ?? Boolean(matrixView.currentHostId))) {
        if (!game.users?.activeGM) {
            ui.notifications.warn(text("navigationRequiresGM"));
            return;
        }
        setup.matrixLogin = {
            runId: matrixView.runId,
            hostId: selectedMatrixTarget.hostId,
            nodeId: selectedMatrixTarget.nodeId,
            deckId: p.deck.id,
        };
    } else if (operation.id === "logonHost" && matrixView) {
        if (!game.users?.activeGM) {
            ui.notifications.warn(text("navigationRequiresGM"));
            return;
        }
        setup.matrixLogin = {
            runId: matrixView.runId,
            hostId: selectedHostId,
            fromHostId: matrixView.currentHostId,
            deckId: p.deck.id,
        };
    } else if (operation.id === "locateHost" && matrixView) {
        if (!matrixView.currentHostId) {
            ui.notifications.warn(text("hostSearchRequiresLogin"));
            return;
        }
        if (!game.users?.activeGM) {
            ui.notifications.warn(text("navigationRequiresGM"));
            return;
        }
        setup.matrixHostSearch = {
            runId: matrixView.runId,
            fromHostId: matrixView.currentHostId,
        };
    }
    const utility = matchingUtilities.find((item) => item.id === utilityId);
    if (utilityId && !utility) { ui.notifications.warn(text("utilityUnavailable")); return; }
    if (utility) {
        setup.rollState.modifiers.push({
            id: `program-${utility.id}`,
            name: utility.name,
            value: programTargetNumberModifier((utility.system as Record<string, any>).tnModifier),
        });
    }
    showComposer(setup);
}
</script>

{#if !deckExists}
    <p class="deck-console-warning">{text("deckDeleted")}</p>
{:else}
<div class="deck-console">
    <header class="deck-console-header">
        <div><small>SR3E // MATRIX INTERFACE</small><h2>{p.deck.name}</h2></div>
        <span class:deck-console-online={system.jackedIn}>{system.jackedIn ? text("online") : text("offline")}</span>
    </header>
    <div class="deck-console-stats">
        {#each [
            ["MPCP", system.mpcp], [localize(CONFIG.SR3E.CYBERDECK.bod), system.persona?.bod],
            [localize(CONFIG.SR3E.CYBERDECK.evasion), system.persona?.evasion],
            [localize(CONFIG.SR3E.CYBERDECK.masking), system.persona?.masking],
            [localize(CONFIG.SR3E.CYBERDECK.sensor), system.persona?.sensor],
            [localize(CONFIG.SR3E.CYBERDECK.detectionFactor), deckDetectionFactor(p.deck, items)],
            [localize(CONFIG.SR3E.CYBERDECK.hardening), system.stats?.hardening],
            [localize(CONFIG.SR3E.CYBERDECK.ioSpeed), system.stats?.ioSpeed],
            [localize(CONFIG.SR3E.CYBERDECK.responseIncrease), system.stats?.responseIncrease],
            [text("hackingPool"), system.derived?.hackingPool],
        ] as stat}
            <div><small>{stat[0]}</small><strong>{stat[1] ?? 0}</strong></div>
        {/each}
    </div>
    <section>
        <h3>{text("navigationTitle")}</h3>
        {#if matrixView}
            <p>{matrixView.runName} · {text("navigationCurrent")}: <strong>
                {currentHost?.name ?? ((matrixView.loggedIn ?? Boolean(matrixView.currentHostId))
                    ? text("navigationHiddenHost") : text("navigationNotLoggedIn"))}
            </strong></p>
            <label>{text("navigationTarget")}
                <select bind:value={selectedHostId}>
                    <option value="">{text("choose")}</option>
                    {#each reachable as host}<option value={host.id}>{host.name}</option>{/each}
                </select>
            </label>
            <div class="deck-console-row">
                <button type="button" onclick={chooseTargetedHost}>{text("navigationUseTarget")}</button>
                <button type="button" onclick={() => { operationId = "logonHost"; }}>{text("navigationLogin")}</button>
                <button type="button" disabled={!selectedHostId || !!pendingMove || !system.jackedIn}
                    onclick={() => void navigationAction(async () => requestMatrixMove(p.actor, matrixView, selectedHostId))}>{text("navigationRequest")}</button>
            </div>
            {#if pendingMove}
                <p>{text("navigationPending")}: {matrixView.hosts.find((host) => host.id === pendingMove.to)?.name ?? pendingMove.to}</p>
                <button type="button" onclick={() => void navigationAction(() => clearMatrixMove(p.actor))}>{text("navigationCancel")}</button>
            {/if}
            <p class="deck-console-hint">{text("navigationHelp")}</p>
        {:else}
            <p>{text("navigationNoRun")}</p>
        {/if}
    </section>
    <section>
        <h3>{text("memory")}</h3>
        <div class="deck-console-memory">
            <div class:deck-console-warning={usage.storage > storageMax}>{text("storage")}: {usage.storage} / {storageMax} Mp</div>
            <div class:deck-console-warning={usage.active > activeMax}>{text("active")}: {usage.active} / {activeMax} Mp</div>
        </div>
        <p class="deck-console-hint">{text("memoryHint")}</p>
        {#each deckPrograms as program (program.id)}
            <div class="deck-console-row">
                <button type="button" class="deck-console-name" onclick={() => program.sheet?.render(true)}>{program.name}</button>
                <span>{programSize(snapshot(program))} Mp</span>
                <button type="button" disabled={busy} onclick={() => toggleLoaded(program)}>{activePrograms.includes(program) ? text("unload") : text("load")}</button>
                <button type="button" disabled={busy} onclick={() => updateProgram(program, { "system.deckId": "", "system.loaded": false })}>{text("remove")}</button>
            </div>
        {:else}
            <p>{text("noPrograms")}</p>
        {/each}
        {#if availablePrograms.length}
            <h4>{text("availablePrograms")}</h4>
            {#each availablePrograms as program (program.id)}
                <div class="deck-console-row">
                    <button type="button" class="deck-console-name" onclick={() => program.sheet?.render(true)}>{program.name}</button>
                    <span>{programSize(snapshot(program))} Mp</span>
                    <button type="button" disabled={busy} onclick={() => assign(program)}>{text("assign")}</button>
                </div>
            {/each}
        {/if}
    </section>
    <section>
        <h3>{text("operationsTitle")}</h3>
        <label>{text("operationTarget")}
            <select
                bind:value={operationTarget}
                onchange={(event) => {
                    operationTarget = event.currentTarget.value as MatrixOperationTarget;
                    const next = matrixOperationsForTarget(operationTarget)[0];
                    if (next) operationId = next.id;
                }}
            >
                {#each MATRIX_OPERATION_TARGETS as target}<option value={target}>{text(`targets.${target}`)}</option>{/each}
            </select>
        </label>
        <label>{text("operation")}
            <select bind:value={operationId}>
                {#each targetOperations as entry}<option value={entry.id}>{text(`operations.${entry.id}`)}</option>{/each}
            </select>
        </label>
        <p class="deck-console-hint">{text(`subsystems.${operation.subsystem}`)} · {text(`utilities.${operation.utility}`)} · {text(`actions.${operation.action}`)}{operation.source === "navigation" ? ` · ${text("navigationExtension")}` : ""}</p>
        {#if operation.id === "searchResource"}
            <label>{text("resourceSearchCategory")}
                <select bind:value={searchCategory}>
                    <option value="file">{text("resourceSearchFile")}</option>
                    <option value="device">{text("resourceSearchDevice")}</option>
                </select>
            </label>
            <label>{text("resourceSearchQuery")}
                <input type="text" maxlength="160" bind:value={searchQuery} />
            </label>
            <p class="deck-console-hint">{text("resourceSearchHint")}</p>
        {/if}
        {#if operation.subsystem === "none"}
            <p>{text("swapHint")}</p>
        {:else}
            {#if operation.subsystem === "special" || operation.target === "subsystem"}<p class="deck-console-hint">{text("specialHint")}</p>{/if}
            {#if selectedMatrixNode}
                <p class="deck-console-hint">{text("selectedMatrixTarget")}: <strong>{selectedMatrixNode.name}</strong>{selectedMatrixNodeHostName ? ` · ${selectedMatrixNodeHostName}` : ""}</p>
            {:else if selectedMatrixHost}
                <p class="deck-console-hint">{text("selectedMatrixTarget")}: <strong>{selectedMatrixHost.name}</strong></p>
            {/if}
            <div class="deck-console-form">
                <label>{text("skill")}
                    <select value={skillId} onchange={(event) => {
                        skillId = event.currentTarget.value;
                        specialization = "";
                        saveSkillSelection();
                    }}>
                        <option value="">{text("choose")}</option>
                        {#each skills as skill}<option value={skill.id}>{skill.name}</option>{/each}
                    </select>
                </label>
                <label>{text("specialization")}
                    <select value={specialization} onchange={(event) => {
                        specialization = event.currentTarget.value;
                        saveSkillSelection();
                    }}>
                        <option value="">{text("baseSkill")}</option>
                        {#each specs as spec}<option value={spec.name}>{spec.name}</option>{/each}
                    </select>
                </label>
                <label>{text("target")}
                    <input type="number" min="2" step="1" value={resolvedTargetNumber}
                        disabled={automaticTargetNumber !== null}
                        oninput={(event) => { targetNumber = Number(event.currentTarget.value); }} />
                </label>
                <label>{text("utility")}
                    <select bind:value={utilityId}>
                        <option value="">{text("none")}</option>
                        {#each matchingUtilities as program}<option value={program.id}>{program.name} ({programTargetNumberModifier((program.system as Record<string, any>).tnModifier)})</option>{/each}
                    </select>
                </label>
            </div>
            {#if operation.utility !== "none"}
                <p class="deck-console-hint">
                    <strong>{text("requiredUtility")}: {text(`utilities.${operation.utility}`)}</strong>
                    · {matchingUtilities.length ? text("utilityReady") : text("utilityNotLoaded")}
                </p>
                {#if !matchingUtilities.length && unclassifiedPrograms.length}
                    <div class="deck-console-hint">
                        {text("utilityUnclassifiedPrograms")}
                        {#each unclassifiedPrograms as program (program.id)}
                            <button type="button" class="deck-console-name" onclick={() => program.sheet?.render(true)}>{program.name}</button>
                        {/each}
                    </div>
                {/if}
            {/if}
            <p class="deck-console-hint">{text("utilityClassificationHint")}</p>
            <p class="deck-console-hint">{automaticTargetNumber !== null ? text("targetNumberFromHost") : text("targetNumberManual")}</p>
            <button type="button" onclick={startOperation}>{text("roll")}</button>
            <p class="deck-console-hint">{text("rollHint")}</p>
        {/if}
    </section>
    <section>
        <h3>{text("personaTests")}</h3>
        <div class="matrix-roll-buttons">
            {#each personaStats as stat}
                <button type="button" onclick={() => startPersona(stat)}>{localize(CONFIG.SR3E.CYBERDECK[stat])}</button>
            {/each}
        </div>
    </section>
</div>
{/if}
