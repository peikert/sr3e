<script lang="ts">
    import { onDestroy, onMount } from "svelte";
    import { localize } from "../../services/utilities";
    import {
        confirmMatrixSecurityReaction,
        fireMatrixTrigger,
        matrixSecurityAccounts,
        recordMatrixSecurityEvent,
        setMatrixAccountOverride,
        setMatrixAlarmStateOverride,
        setMatrixIcActive,
        setCurrentMatrixHost,
    } from "../../services/matrix/matrixData";
    import { listMatrixHosts, listMatrixRuns, updateMatrixRunDocument, type MatrixHostRecord, type MatrixRunRecord } from "../../services/matrix/matrixStorage";
    import { publishPlayerViews } from "../../services/matrix/matrixPlayerAccess";
    import { syncConfiguredMatrixMaps } from "../../services/matrix/matrixMapScene";
    import type { MatrixAlarmState, MatrixRun } from "../../services/matrix/matrixTypes";

    const t = (key: string) => localize(`sr3e.matrixRunMonitor.${key}`);
    const WIDTH = 520;
    const HEIGHT = 380;

    let hostRecords = $state<MatrixHostRecord[]>([]);
    let runRecords = $state<MatrixRunRecord[]>([]);
    let selectedRunId = $state("");
    let selectedHostId = $state("");
    let error = $state("");
    let loading = $state(false);
    let busy = $state(false);

    const run = $derived(runRecords.find((record) => record.data.id === selectedRunId));
    const runHosts = $derived(run ? run.data.hostIds
        .map((id) => hostRecords.find((record) => record.data.id === id)?.data)
        .filter((host): host is NonNullable<typeof host> => !!host) : []);
    const positions = $derived.by(() => {
        const map = new Map<string, { x: number; y: number }>();
        const count = runHosts.length;
        runHosts.forEach((host, index) => {
            if (count === 1) { map.set(host.id, { x: WIDTH / 2, y: HEIGHT / 2 }); return; }
            const angle = -Math.PI / 2 + index * Math.PI * 2 / count;
            map.set(host.id, { x: WIDTH / 2 + Math.cos(angle) * (WIDTH / 2 - 80), y: HEIGHT / 2 + Math.sin(angle) * (HEIGHT / 2 - 55) });
        });
        return map;
    });
    const edges = $derived(runHosts.flatMap((host) => host.linkedHostIds
        .filter((to) => positions.has(to))
        .map((to) => ({ from: host.id, to }))));
    const selectedHost = $derived(runHosts.find((host) => host.id === selectedHostId));
    const selectedState = $derived(run && selectedHost ? run.data.hostStates[selectedHost.id] : undefined);
    const unresolvedHostIds = $derived(run?.data.hostIds.filter(
        (id) => !hostRecords.some((record) => record.data.id === id),
    ) ?? []);

    function refresh(): void {
        loading = true;
        error = "";
        try {
            hostRecords = listMatrixHosts();
            runRecords = listMatrixRuns().filter((record) => record.data.status === "active");
            if (!runRecords.some((record) => record.data.id === selectedRunId)) selectedRunId = runRecords[0]?.data.id ?? "";
            const hosts = runRecords.find((record) => record.data.id === selectedRunId)?.data.hostIds ?? [];
            if (!hosts.includes(selectedHostId)) selectedHostId = runRecords.find((record) => record.data.id === selectedRunId)?.data.currentHostId ?? hosts[0] ?? "";
        } catch (caught) {
            error = caught instanceof Error ? caught.message : String(caught);
            console.error("SR3E | Matrix Run Monitor failed to load data", caught);
        } finally {
            loading = false;
        }
    }

    const hooks = ["updateJournalEntry", "createJournalEntry", "deleteJournalEntry", "updateItem"].map((name) => ({ name, id: Hooks.on(name, refresh) }));
    onMount(refresh);
    onDestroy(() => hooks.forEach((hook) => Hooks.off(hook.name, hook.id)));

    async function apply(change: (current: MatrixRun) => MatrixRun): Promise<void> {
        if (!run || busy) return;
        busy = true;
        try {
            error = "";
            const next = change(run.data);
            const hosts = hostRecords.map((host) => host.data);
            await updateMatrixRunDocument(run.document, next);
            await publishPlayerViews(next, hosts);
            await syncConfiguredMatrixMaps(next, hosts);
            refresh();
        } catch (caught) {
            error = caught instanceof Error ? caught.message : String(caught);
        } finally {
            busy = false;
        }
    }

    function alarmText(state: MatrixAlarmState): string {
        return t(state === "none" ? "noAlarm" : state === "passive" ? "passiveAlarm" : "activeAlarm");
    }

    function nodeAlarm(hostId: string): MatrixAlarmState {
        return run?.data.hostStates[hostId]?.alarmState ?? "none";
    }

    function highestAccount(hostId: string): number {
        const host = runHosts.find((candidate) => candidate.id === hostId);
        return host && run
            ? Math.max(0, ...Object.values(matrixSecurityAccounts(run.data, host)))
            : 0;
    }

    function addAccount(accountKey: string, delta: number): void {
        if (!selectedHost || !selectedState) return;
        const host = selectedHost;
        const current = matrixSecurityAccounts(run!.data, host)[accountKey] ?? 0;
        void apply((value) => delta > 0
            ? recordMatrixSecurityEvent(value, host, {
                id: foundry.utils.randomID(), round: "", accountKey, userName: accountKey,
                matrixAction: "Manual security account override", result: `+${delta}`,
                securityImpact: delta, reaction: "GM override", icId: "", gmNote: "",
            }).run
            : setMatrixAccountOverride(
                value,
                host.id,
                accountKey,
                Math.max(0, current + delta),
                foundry.utils.randomID(),
                host.gridId,
            ));
    }
</script>

<div class="run-monitor">
    {#if runRecords.length === 0}
        <p>{t("noActiveRun")}</p>
    {:else}
        <header>
            <select bind:value={selectedRunId} onchange={refresh} aria-label={t("run")}>
                {#each runRecords as record (record.data.id)}<option value={record.data.id}>{record.data.name}</option>{/each}
            </select>
            <button type="button" disabled={loading || busy} onclick={refresh}>{t("refresh")}</button>
        </header>
        {#if error}<p class="error">{t("loadError")}: {error}</p>{/if}
        {#if loading}
            <p>{t("loading")}</p>
        {:else if unresolvedHostIds.length > 0}
            <section class="diagnostic">
                <strong>{t("unresolvedHosts")}</strong>
                <p>{unresolvedHostIds.join(", ")}</p>
                <small>{t("loadedHostCount")}: {hostRecords.length}</small>
            </section>
        {:else}
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={t("graph")}>
                {#each edges as edge}
                    {@const from = positions.get(edge.from)!}
                    {@const to = positions.get(edge.to)!}
                    <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
                {/each}
                {#each runHosts as host (host.id)}
                    {@const point = positions.get(host.id)!}
                    <g class="node {nodeAlarm(host.id)}" class:selected={host.id === selectedHostId} class:current={host.id === run?.data.currentHostId}
                        role="button" tabindex="0" transform={`translate(${point.x} ${point.y})`}
                        onclick={() => (selectedHostId = host.id)}
                        onkeydown={(event) => { if (event.key === "Enter" || event.key === " ") selectedHostId = host.id; }}>
                        <circle r="34" class={`code-${host.securityCode}`} />
                        <text y="-2" class="name">{host.name.length > 14 ? `${host.name.slice(0, 13)}…` : host.name}</text>
                        <text y="14" class="meta">{host.securityCode} · {highestAccount(host.id)}</text>
                    </g>
                {/each}
            </svg>
        {/if}

        {#if run && selectedHost && selectedState}
            {@const securityAccounts = matrixSecurityAccounts(run.data, selectedHost)}
            <section class="panel">
                <h3>{selectedHost.name} <small>{selectedHost.securityCode} / {t("securityValue")} {selectedHost.ratings.securityValue.value}</small></h3>
                <div class="row">
                    <button type="button" disabled={run.data.currentHostId === selectedHost.id}
                        onclick={() => void apply((value) => setCurrentMatrixHost(value, selectedHost.id))}>{t("setCurrent")}</button>
                    <span>{t("alarm")}:</span>
                    {#each ["none", "passive", "active"] as const as state}
                        <button type="button" class:on={selectedState.alarmState === state}
                            onclick={() => void apply((value) => setMatrixAlarmStateOverride(value, selectedHost.id, state, foundry.utils.randomID()))}>{alarmText(state)}</button>
                    {/each}
                </div>

                <h4>{t("accounts")}</h4>
                {#if Object.keys(securityAccounts).length === 0}<p>{t("noAccounts")}</p>{/if}
                {#each Object.entries(securityAccounts) as [key, account] (key)}
                    <div class="row">
                        <span class="grow">{key}: <strong>{account}</strong></span>
                        <button type="button" aria-label="-1" onclick={() => addAccount(key, -1)}>−</button>
                        <button type="button" aria-label="+1" onclick={() => addAccount(key, 1)}>+</button>
                    </div>
                {/each}

                <h4>{t("pending")}</h4>
                {#if selectedState.pendingReactions.length === 0}<p>{t("nonePending")}</p>{/if}
                {#each selectedState.pendingReactions as pending (`${pending.accountKey}:${pending.triggerId}`)}
                    {@const trigger = selectedHost.triggers.find((candidate) => candidate.id === pending.triggerId)}
                    <div class="row">
                        <span class="grow">{pending.accountKey}: {trigger?.threshold} {trigger?.description}</span>
                        <button type="button"
                            onclick={() => void apply((value) => confirmMatrixSecurityReaction(value, selectedHost, pending.accountKey, pending.triggerId, foundry.utils.randomID()))}>{t("confirm")}</button>
                    </div>
                {/each}

                <h4>{t("triggers")}</h4>
                {#each [...selectedHost.triggers].sort((a, b) => a.threshold - b.threshold) as trigger (trigger.id)}
                    <div class="row">
                        <span class="grow">{trigger.threshold}: {trigger.description || trigger.alarmState || ""}</span>
                        <button type="button"
                            onclick={() => void apply((value) => fireMatrixTrigger(value, selectedHost, trigger.id, foundry.utils.randomID()))}>{t("fire")}</button>
                    </div>
                {/each}

                <h4>{t("ic")}</h4>
                {#if selectedHost.ic.length === 0}<p>{t("noIc")}</p>{/if}
                {#each selectedHost.ic as ic (ic.id)}
                    {@const active = selectedState.activeIcIds.includes(ic.id)}
                    <div class="row">
                        <span class="grow" class:active>{ic.name} {ic.rating}</span>
                        <button type="button" class:on={active}
                            onclick={() => void apply((value) => setMatrixIcActive(value, selectedHost, ic.id, !active, foundry.utils.randomID()))}>{active ? t("deactivate") : t("activate")}</button>
                    </div>
                {/each}
            </section>
        {/if}
    {/if}
</div>

<style>
    .run-monitor { display: flex; flex-direction: column; gap: 0.5rem; padding: 0.5rem; min-height: 100%; overflow: visible; }
    header, .row { display: flex; align-items: center; gap: 0.4rem; }
    .grow { flex: 1; }
    .error { color: #e55; }
    .diagnostic { padding: 1rem; border: 1px solid #e8b923; border-radius: 6px; background: rgba(0, 0, 0, 0.45); }
    .diagnostic p { overflow-wrap: anywhere; }
    svg { display: block; width: 100%; height: 24rem; min-height: 16rem; max-height: 50vh; background: rgba(0, 0, 0, 0.35); border-radius: 6px; flex: none; }
    line { stroke: #7aa; stroke-width: 2; opacity: 0.6; }
    .node { cursor: pointer; }
    .node circle { stroke: #aaa; stroke-width: 3; fill: #223; }
    .node .code-green { fill: #1d4a2a; }
    .node .code-orange { fill: #5a3d12; }
    .node .code-red { fill: #5a1a1a; }
    .node .code-blue { fill: #1a2f5a; }
    .node.passive circle { stroke: #e8b923; }
    .node.active circle { stroke: #e33; animation: pulse 1s infinite alternate; }
    .node.current circle { stroke-dasharray: 6 3; }
    .node.selected circle { stroke-width: 5; stroke: #fff; }
    text { fill: #fff; text-anchor: middle; font-size: 11px; pointer-events: none; }
    .meta { font-size: 10px; opacity: 0.8; }
    .panel { overflow: auto; }
    h3, h4 { margin: 0.4rem 0 0.2rem; }
    .on { outline: 2px solid #e8b923; }
    .active { color: #f66; font-weight: bold; }
    @keyframes pulse { from { stroke-opacity: 1; } to { stroke-opacity: 0.35; } }
</style>
