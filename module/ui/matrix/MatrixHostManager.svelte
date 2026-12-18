<script lang="ts">
    import { onDestroy, onMount } from "svelte";
    import { localize, pickImagePath } from "../../services/utilities";
    import {
        addNetworkNode,
        applyMatrixSecurityProfile,
        cloneMatrixData,
        completeMatrixRun,
        confirmMatrixSecurityReaction,
        createMatrixGrid,
        createMatrixHost,
        createMatrixRunDraft,
        createMatrixSecurityProfile,
        linkMatrixHosts,
        recordMatrixSecurityEvent,
        removeNetworkNode,
        resetMatrixHostRunState,
        matrixSecurityAccounts,
        setCurrentMatrixHost,
        setMatrixAlarmStateOverride,
        setMatrixIcActive,
        setMatrixReactionMode,
        setMatrixRunHosts,
        startMatrixRun,
        unlinkMatrixHost,
    } from "../../services/matrix/matrixData";
    import {
        recalculateAutomaticRatings,
    } from "../../services/matrix/matrixRules";
    import {
        createMatrixHostDocument,
        createMatrixGridDocument,
        createMatrixRunDocument,
        createMatrixSecurityProfileDocument,
        deleteMatrixHostDocument,
        deleteMatrixGridDocument,
        deleteMatrixRunDocument,
        deleteMatrixSecurityProfileDocument,
        listMatrixHosts,
        listMatrixGrids,
        listMatrixRuns,
        listMatrixSecurityProfiles,
        updateMatrixHostDocument,
        updateMatrixGridDocument,
        updateMatrixRunDocument,
        updateMatrixSecurityProfileDocument,
        type MatrixHostRecord,
        type MatrixGridRecord,
        type MatrixProfileRecord,
        type MatrixRunRecord,
    } from "../../services/matrix/matrixStorage";
    import { MATRIX_SUBSYSTEMS, type MatrixAlarmState, type MatrixEntryClass, type MatrixHost, type MatrixIcConfiguration, type MatrixNetworkNode, type MatrixReactionMode, type MatrixSecurityCode, type MatrixSecurityProfile } from "../../services/matrix/matrixTypes";
    import { addRunParticipant, approveMove, emptyNavigation, forgetNetworkNode, readMatrixFile, revealHost, revealLink, revealNetworkNode } from "../../services/matrix/matrixNavigation";
    import { clearMatrixMove, publishPlayerViews, readMoveRequest, readPlayerView, resetMatrixRunAndPublish } from "../../services/matrix/matrixPlayerAccess";
    import { moveMatrixPersona, placeMatrixHost, placeMatrixPersona } from "../../services/matrix/matrixScene";
    import { syncConfiguredMatrixMaps, syncCurrentMatrixMap } from "../../services/matrix/matrixMapScene";
    import { matrixTokenFolder, saveMatrixTokenFolder } from "../../services/matrix/matrixIcons";

    let { initialHostId = "" }: { initialHostId?: string } = $props();
    const t = (key: string) => localize(`sr3e.matrixHostManager.${key}`);

    async function confirmAction(message: string): Promise<boolean> {
        const result = await (foundry.applications.api.DialogV2 as any).confirm({
            window: { title: t("confirmTitle") },
            content: `<p>${foundry.utils.escapeHTML?.(message) ?? message}</p>`,
            rejectClose: false,
            modal: true,
        });
        return result === true;
    }
    const nodeKinds: MatrixNetworkNode["kind"][] = ["host", "subsystem", "file", "database", "access", "slave", "device", "other"];
    const subsystems = MATRIX_SUBSYSTEMS;

    let activeTab = $state<"hosts" | "grids" | "runs" | "profiles">("hosts");
    let loading = $state(true);
    let hostRecords = $state<MatrixHostRecord[]>([]);
    let runRecords = $state<MatrixRunRecord[]>([]);
    let profileRecords = $state<MatrixProfileRecord[]>([]);
    let gridRecords = $state<MatrixGridRecord[]>([]);
    let selectedHostId = $state("");
    let hostDraft = $state<MatrixHost | null>(null);
    let selectedRunId = $state("");
    let runDraft = $state<MatrixRunRecord["data"] | null>(null);
    let navigationHost = $state("");
    let navigationNode = $state("");
    let navigationFile = $state("");
    let navigationFrom = $state("");
    let navigationTo = $state("");
    let navigationActor = $state("");
    let actorVersion = $state(0);
    let tokenFolder = $state("");
    const actorHook = Hooks.on("updateActor", () => { actorVersion++; });
    const selectHostHook = Hooks.on("sr3eMatrixSelectHost", (hostId: string) => {
        void runSafely(async () => { await refresh(); selectHostById(hostId); });
    });
    onDestroy(() => { Hooks.off("updateActor", actorHook); Hooks.off("sr3eMatrixSelectHost", selectHostHook); });
    const characters = $derived.by(() => {
        void actorVersion;
        return (game.actors?.contents ?? []).filter((actor) => actor.type === "character");
    });
    let selectedProfileId = $state("");
    let profileDraft = $state<MatrixSecurityProfile | null>(null);
    let selectedGridId = $state("");
    let gridDraft = $state<MatrixGridRecord["data"] | null>(null);

    let newHostName = $state("");
    let newHostClass = $state<MatrixEntryClass | "">("");
    let newHostSecurityCode = $state<MatrixSecurityCode | "">("");
    let newProfileName = $state("");
    let newProfileDescription = $state("");
    let newGridName = $state("");
    let selectedRunHostIds = $state<string[]>([]);
    let newRunName = $state("");
    let newRunMode = $state<MatrixReactionMode>("manual");

    let nodeKind = $state<MatrixNetworkNode["kind"]>("host");
    let nodeName = $state("");
    let nodeDescription = $state("");
    let nodeSecurityNotes = $state("");
    let nodeHidden = $state(false);
    let nodeDirectHostEntry = $state(false);
    let nodeFileLinkTarget = $state("");
    let connectionFrom = $state("");
    let connectionTo = $state("");
    let connectionLabel = $state("");
    let linkedHostTarget = $state("");
    let icName = $state("");
    let icRating = $state("");
    let icCategory = $state<MatrixIcConfiguration["category"] | "">("");
    let icActivation = $state("");
    let icNotes = $state("");
    let triggerThreshold = $state("");
    let triggerDescription = $state("");
    let triggerAlarm = $state<MatrixAlarmState>("none");
    let selectedTriggerIcIds = $state<string[]>([]);
    let manualIcSelection = $state("");
    const fileLinkTargets = $derived.by(() => {
        const hosts = hostRecords.map((record) => record.data.id === selectedHostId && hostDraft
            ? hostDraft
            : record.data);
        return hosts.flatMap((host) => host.networkNodes
            .filter((node) => node.kind === "file")
            .map((node) => ({
                hostId: host.id,
                nodeId: node.id,
                label: `${host.name} · ${node.name}`,
            })));
    });

    let eventAccountKey = $state("");
    let eventUserName = $state("");
    let eventRound = $state("");
    let eventAction = $state("");
    let eventResult = $state("");
    let eventSecurityImpact = $state("0");
    let eventReaction = $state("");
    let eventIcId = $state("");
    let eventGmNote = $state("");

    function errorMessage(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }

    function parseNetworkNodeReference(value: string): { hostId: string; nodeId: string } {
        if (!value) throw new Error(t("navigationChooseNode"));
        const parsed: unknown = JSON.parse(value);
        if (!Array.isArray(parsed) || parsed.length !== 2
            || typeof parsed[0] !== "string" || typeof parsed[1] !== "string") {
            throw new Error(t("navigationChooseNode"));
        }
        return { hostId: parsed[0], nodeId: parsed[1] };
    }

    async function revealRunNode(): Promise<void> {
        if (!runDraft) throw new Error(t("noRunSelected"));
        runDraft = revealNetworkNode(
            runDraft,
            hostRecords.map((host) => host.data),
            parseNetworkNodeReference(navigationNode),
        );
        await saveRun();
        navigationNode = "";
    }

    async function forgetRunNode(reference: { hostId: string; nodeId: string }): Promise<void> {
        if (!runDraft) throw new Error(t("noRunSelected"));
        runDraft = forgetNetworkNode(runDraft, reference);
        await saveRun();
    }

    async function revealRunFile(): Promise<void> {
        if (!runDraft) throw new Error(t("noRunSelected"));
        runDraft = readMatrixFile(
            runDraft,
            hostRecords.map((host) => host.data),
            parseNetworkNodeReference(navigationFile),
        );
        await saveRun();
        navigationFile = "";
    }

    async function runSafely(action: () => Promise<void>): Promise<void> {
        try {
            await action();
        } catch (error) {
            console.error("SR3E | Matrix Host Manager operation failed", error);
            ui.notifications.error(errorMessage(error));
        }
    }

    async function refresh(): Promise<void> {
        loading = true;
        try {
            hostRecords = listMatrixHosts();
            runRecords = listMatrixRuns();
            profileRecords = listMatrixSecurityProfiles();
            gridRecords = listMatrixGrids();
            const host = hostRecords.find((record) => record.data.id === selectedHostId);
            if (!host && hostDraft) {
                selectedHostId = "";
                hostDraft = null;
            }
            const run = runRecords.find((record) => record.data.id === selectedRunId);
            if (!run && runDraft) {
                selectedRunId = "";
                runDraft = null;
            }
            const profile = profileRecords.find((record) => record.data.id === selectedProfileId);
            if (!profile && profileDraft) {
                selectedProfileId = "";
                profileDraft = null;
            }
            const grid = gridRecords.find((record) => record.data.id === selectedGridId);
            if (!grid && gridDraft) {
                selectedGridId = "";
                gridDraft = null;
            }
        } finally {
            loading = false;
        }
    }

    onMount(() => {
        tokenFolder = matrixTokenFolder();
        void runSafely(async () => { await refresh(); if (initialHostId) selectHostById(initialHostId); });
    });

    async function saveTokenFolder(): Promise<void> {
        await saveMatrixTokenFolder(tokenFolder);
        tokenFolder = matrixTokenFolder();
        for (const run of runRecords.filter((record) => record.data.status === "active")) {
            await syncConfiguredMatrixMaps(run.data, hostRecords.map((host) => host.data));
        }
        ui.notifications.info(t("iconFolderSaved"));
    }

    async function chooseHostImage(): Promise<void> {
        if (!hostDraft) return;
        hostDraft.image = await pickImagePath(hostDraft.image || tokenFolder);
    }

    async function chooseNodeImage(node: MatrixNetworkNode): Promise<void> {
        node.image = await pickImagePath(node.image || tokenFolder);
    }

    function selectHost(record: MatrixHostRecord): void {
        selectedHostId = record.data.id;
        hostDraft = cloneMatrixData(record.data);
    }

    async function selectHostById(hostId: string): Promise<void> {
        const record = hostRecords.find((entry) => entry.data.id === hostId);
        if (!record) throw new Error(t("noHostSelected"));
        const current = hostRecords.find((entry) => entry.data.id === selectedHostId);
        if (hostDraft && selectedHostId !== hostId && current
            && JSON.stringify(hostDraft) !== JSON.stringify(current.data)
            && !(await confirmAction(t("confirmDiscardHostChanges")))) return;
        activeTab = "hosts";
        selectHost(record);
    }

    function selectedHostRecord(): MatrixHostRecord | undefined {
        return hostRecords.find((record) => record.data.id === selectedHostId);
    }

    async function createHost(): Promise<void> {
        if (!newHostClass || !newHostSecurityCode) {
            throw new Error(t("chooseHostValues"));
        }
        const host = createMatrixHost(
            foundry.utils.randomID(),
            newHostName,
            newHostClass,
            newHostSecurityCode,
        );
        const document = await createMatrixHostDocument(host);
        await refresh();
        const record = hostRecords.find((candidate) => candidate.document.id === document.id);
        if (record) selectHost(record);
        newHostName = "";
        newHostClass = "";
        newHostSecurityCode = "";
    }

    async function saveHost(): Promise<void> {
        if (!hostDraft) return;
        const record = selectedHostRecord();
        if (!record) throw new Error(t("noHostSelected"));
        const hostId = hostDraft.id;
        const networkNodesChanged = JSON.stringify(record.data.networkNodes) !== JSON.stringify(hostDraft.networkNodes);
        hostDraft.updatedAt = Date.now();
        await updateMatrixHostDocument(record.document, hostDraft);
        await refresh();
        for (const run of runRecords.filter((candidate) => candidate.data.status === "active" && candidate.data.hostIds.includes(hostId))) {
            const navigation = run.data.navigation;
            const validLinks = navigation?.knownLinks.filter((link) =>
                hostRecords.some((host) => host.data.id === link.from && host.data.linkedHostIds.includes(link.to)));
            const validKnownNodes = navigation?.knownNetworkNodes?.filter((reference) =>
                hostRecords.some((host) => host.data.id === reference.hostId
                    && host.data.networkNodes.some((node) => node.id === reference.nodeId)));
            const validReadFiles = navigation?.readFiles?.filter((reference) =>
                (!networkNodesChanged || reference.hostId !== hostId)
                && hostRecords.some((host) => host.data.id === reference.hostId
                    && host.data.networkNodes.some((node) => node.id === reference.nodeId && node.kind === "file")));
            const next = navigation && validLinks
                ? {
                    ...run.data,
                    navigation: {
                        ...navigation,
                        knownLinks: validLinks,
                        ...(navigation.knownNetworkNodes ? { knownNetworkNodes: validKnownNodes ?? [] } : {}),
                        ...(navigation.readFiles ? { readFiles: validReadFiles ?? [] } : {}),
                    },
                }
                : run.data;
            await updateMatrixRunDocument(run.document, next);
            await publishPlayerViews(next, hostRecords.map((host) => host.data));
            await syncConfiguredMatrixMaps(next, hostRecords.map((host) => host.data));
        }

        await refresh();
        const selected = runRecords.find((run) => run.data.id === selectedRunId);
        if (selected) selectRun(selected);
        const updated = hostRecords.find((candidate) => candidate.data.id === hostDraft?.id);
        if (updated) selectHost(updated);
    }

    async function createGrid(): Promise<void> {
        const grid = createMatrixGrid(foundry.utils.randomID(), newGridName);
        const document = await createMatrixGridDocument(grid);
        await refresh();
        const record = gridRecords.find((candidate) => candidate.document.id === document.id);
        if (record) selectGrid(record);
        newGridName = "";
    }

    function selectGrid(record: MatrixGridRecord): void {
        selectedGridId = record.data.id;
        gridDraft = cloneMatrixData(record.data);
    }

    async function saveGrid(): Promise<void> {
        if (!gridDraft) return;
        const record = gridRecords.find((candidate) => candidate.data.id === selectedGridId);
        if (!record) throw new Error(t("noGridSelected"));
        await updateMatrixGridDocument(record.document, gridDraft);
        await refresh();
        const updated = gridRecords.find((candidate) => candidate.data.id === gridDraft?.id);
        if (updated) selectGrid(updated);
    }

    async function deleteGrid(): Promise<void> {
        if (!gridDraft || !(await confirmAction(t("confirmDeleteGrid")))) return;
        const record = gridRecords.find((candidate) => candidate.data.id === selectedGridId);
        if (!record) throw new Error(t("noGridSelected"));
        await deleteMatrixGridDocument(record.document, gridDraft.id);
        selectedGridId = "";
        gridDraft = null;
        await refresh();
    }

    async function deleteHost(): Promise<void> {
        if (!hostDraft) return;
        if (!(await confirmAction(t("confirmDeleteHost")))) return;
        const record = selectedHostRecord();
        if (!record) throw new Error(t("noHostSelected"));
        await deleteMatrixHostDocument(record.document, hostDraft.id);
        selectedHostId = "";
        hostDraft = null;
        await refresh();
    }

    function setEntryClass(value: string): void {
        if (!hostDraft || !["easy", "average", "difficult"].includes(value)) return;
        hostDraft.entryClass = value as MatrixEntryClass;
        hostDraft.ratings = recalculateAutomaticRatings(hostDraft.entryClass, hostDraft.ratings);
    }

    function setSecurityCode(value: string): void {
        if (!hostDraft || !["blue", "green", "orange", "red"].includes(value)) return;
        hostDraft.securityCode = value as MatrixSecurityCode;
    }

    function setManualRating(value: { value: number; source: "rolled" | "manual"; formula: string }): void {
        value.source = "manual";
        value.formula = "Manual";
    }

    function addHostLink(): void {
        if (!hostDraft) return;
        hostDraft = linkMatrixHosts(hostDraft, linkedHostTarget);
        linkedHostTarget = "";
    }

    function removeHostLink(hostId: string): void {
        if (hostDraft) hostDraft = unlinkMatrixHost(hostDraft, hostId);
    }

    function addNode(): void {
        if (!hostDraft) return;
        const target = nodeKind === "file" && nodeFileLinkTarget
            ? JSON.parse(nodeFileLinkTarget) as { hostId: string; nodeId: string }
            : undefined;
        hostDraft = addNetworkNode(hostDraft, {
            id: foundry.utils.randomID(),
            kind: nodeKind,
            name: nodeName.trim(),
            description: nodeDescription,
            securityNotes: nodeSecurityNotes,
            hiddenFromPlayers: nodeHidden,
            ...(nodeKind === "device" && nodeDirectHostEntry ? { directHostEntry: true } : {}),
            ...(target ? { fileLinkTarget: target } : {}),
        });
        nodeName = "";
        nodeDescription = "";
        nodeSecurityNotes = "";
        nodeFileLinkTarget = "";
        nodeDirectHostEntry = false;
    }

    function removeNode(nodeId: string): void {
        if (hostDraft) hostDraft = removeNetworkNode(hostDraft, nodeId);
    }

    function nodePosition(nodeId: string): { x: number; y: number } {
        const index = hostDraft?.networkNodes.findIndex((node) => node.id === nodeId) ?? -1;
        if (index < 0) return { x: 0, y: 0 };
        return { x: 35 + (index % 4) * 185, y: 35 + Math.floor(index / 4) * 90 };
    }

    function graphHeight(): number {
        return Math.max(100, Math.ceil((hostDraft?.networkNodes.length ?? 0) / 4) * 90);
    }

    function addConnection(): void {
        if (!hostDraft) return;
        if (!connectionFrom || !connectionTo || connectionFrom === connectionTo) {
            throw new Error(t("validConnectionRequired"));
        }
        if (hostDraft.networkConnections.some((connection) => (
            (connection.fromNodeId === connectionFrom && connection.toNodeId === connectionTo)
            || (connection.fromNodeId === connectionTo && connection.toNodeId === connectionFrom)
        ))) {
            throw new Error(t("connectionExists"));
        }
        hostDraft.networkConnections = [...hostDraft.networkConnections, {
            id: foundry.utils.randomID(),
            fromNodeId: connectionFrom,
            toNodeId: connectionTo,
            label: connectionLabel,
        }];
        connectionLabel = "";
    }

    function removeConnection(connectionId: string): void {
        if (!hostDraft) return;
        hostDraft.networkConnections = hostDraft.networkConnections.filter((connection) => connection.id !== connectionId);
    }

    function addIc(): void {
        if (!hostDraft) return;
        const rating = Number(icRating);
        if (!icName.trim() || !icCategory || !Number.isInteger(rating) || rating < 0) {
            throw new Error(t("validIcRequired"));
        }
        hostDraft.ic = [...hostDraft.ic, {
            id: foundry.utils.randomID(),
            name: icName.trim(),
            rating,
            category: icCategory,
            activation: icActivation,
            notes: icNotes,
        }];
        icName = "";
        icRating = "";
        icCategory = "";
        icActivation = "";
        icNotes = "";
    }

    function removeIc(icId: string): void {
        if (!hostDraft) return;
        hostDraft.ic = hostDraft.ic.filter((ic) => ic.id !== icId);
        hostDraft.triggers = hostDraft.triggers.map((trigger) => ({
            ...trigger,
            activateIcIds: trigger.activateIcIds.filter((id) => id !== icId),
        }));
    }

    function addTrigger(): void {
        if (!hostDraft) return;
        const threshold = Number(triggerThreshold);
        if (!Number.isInteger(threshold) || threshold < 1) throw new Error(t("validThresholdRequired"));
        if (hostDraft.triggers.some((trigger) => trigger.threshold === threshold)) {
            throw new Error(t("uniqueThresholdRequired"));
        }
        hostDraft.triggers = [...hostDraft.triggers, {
            id: foundry.utils.randomID(),
            threshold,
            alarmState: triggerAlarm === "none" ? undefined : triggerAlarm,
            activateIcIds: [...selectedTriggerIcIds],
            description: triggerDescription,
        }].sort((left, right) => left.threshold - right.threshold);
        triggerThreshold = "";
        triggerDescription = "";
        triggerAlarm = "none";
        selectedTriggerIcIds = [];
    }

    function removeTrigger(triggerId: string): void {
        if (!hostDraft) return;
        hostDraft.triggers = hostDraft.triggers.filter((trigger) => trigger.id !== triggerId);
    }

    async function createProfileFromHost(): Promise<void> {
        if (!hostDraft) throw new Error(t("requiresHost"));
        const profile: MatrixSecurityProfile = {
            ...createMatrixSecurityProfile(foundry.utils.randomID(), newProfileName, newProfileDescription),
            securityCode: hostDraft.securityCode,
            entryClass: hostDraft.entryClass,
            triggers: cloneMatrixData(hostDraft.triggers),
            ic: cloneMatrixData(hostDraft.ic),
        };
        const document = await createMatrixSecurityProfileDocument(profile);
        await refresh();
        const record = profileRecords.find((candidate) => candidate.document.id === document.id);
        if (record) selectProfile(record);
        newProfileName = "";
        newProfileDescription = "";
    }

    function selectProfile(record: MatrixProfileRecord): void {
        selectedProfileId = record.data.id;
        profileDraft = cloneMatrixData(record.data);
    }

    async function saveProfile(): Promise<void> {
        if (!profileDraft) return;
        const record = profileRecords.find((candidate) => candidate.data.id === selectedProfileId);
        if (!record) throw new Error(t("noProfileSelected"));
        await updateMatrixSecurityProfileDocument(record.document, profileDraft);
        await refresh();
        const updated = profileRecords.find((candidate) => candidate.data.id === profileDraft?.id);
        if (updated) selectProfile(updated);
    }

    async function deleteProfile(): Promise<void> {
        if (!profileDraft || !(await confirmAction(t("confirmDeleteProfile")))) return;
        const record = profileRecords.find((candidate) => candidate.data.id === selectedProfileId);
        if (!record) throw new Error(t("noProfileSelected"));
        await deleteMatrixSecurityProfileDocument(record.document, profileDraft.id);
        selectedProfileId = "";
        profileDraft = null;
        await refresh();
    }

    async function updateProfileFromHost(): Promise<void> {
        if (!profileDraft || !hostDraft) throw new Error(t("requiresHost"));
        profileDraft = {
            ...profileDraft,
            securityCode: hostDraft.securityCode,
            entryClass: hostDraft.entryClass,
            triggers: cloneMatrixData(hostDraft.triggers),
            ic: cloneMatrixData(hostDraft.ic),
        };
        await saveProfile();
    }

    async function applyProfile(): Promise<void> {
        if (!hostDraft || !profileDraft) throw new Error(t("requiresHost"));
        hostDraft = applyMatrixSecurityProfile(hostDraft, profileDraft);
        await saveHost();
    }

    async function createRun(): Promise<void> {
        const run = createMatrixRunDraft(foundry.utils.randomID(), newRunName, newRunMode);
        const document = await createMatrixRunDocument(run);
        await refresh();
        const record = runRecords.find((candidate) => candidate.document.id === document.id);
        if (record) selectRun(record);
        newRunName = "";
    }

    async function saveDraftHosts(): Promise<void> {
        if (!runDraft || runDraft.status !== "draft") throw new Error(t("noRunSelected"));
        const record = selectedRunRecord();
        if (!record) throw new Error(t("noRunSelected"));
        const updatedRun = setMatrixRunHosts(runDraft, selectedRunHostIds);
        await updateMatrixRunDocument(record.document, updatedRun);
        await refresh();
        const updated = runRecords.find((candidate) => candidate.data.id === updatedRun.id);
        if (updated) selectRun(updated);
    }

    async function startSelectedRun(): Promise<void> {
        if (!runDraft) throw new Error(t("noRunSelected"));
        const record = selectedRunRecord();
        if (!record) throw new Error(t("noRunSelected"));
        const startedRun = startMatrixRun(runDraft);
        const hosts = hostRecords.map((host) => host.data);
        await updateMatrixRunDocument(record.document, startedRun);
        await publishPlayerViews(startedRun, hosts);
        await syncConfiguredMatrixMaps(startedRun, hosts);
        await refresh();
        const updated = runRecords.find((candidate) => candidate.data.id === startedRun.id);
        if (updated) selectRun(updated);
    }

    async function deleteRun(): Promise<void> {
        if (!runDraft || !(await confirmAction(t("confirmDeleteRun")))) return;
        const record = selectedRunRecord();
        if (!record) throw new Error(t("noRunSelected"));
        await deleteMatrixRunDocument(record.document, runDraft.id);
        selectedRunId = "";
        runDraft = null;
        await refresh();
    }

    function selectRun(record: MatrixRunRecord): void {
        selectedRunId = record.data.id;
        runDraft = cloneMatrixData(record.data);
        selectedRunHostIds = record.data.hostIds.slice();
    }

    function selectedRunRecord(): MatrixRunRecord | undefined {
        return runRecords.find((record) => record.data.id === selectedRunId);
    }

    function navigationParticipantIds(): string[] {
        const navigation = runDraft?.navigation ?? emptyNavigation();
        return [...new Set([
            ...Object.keys(navigation.locations),
            ...(navigation.participantActorIds ?? []),
        ])];
    }

    function currentRunHost(): MatrixHostRecord | undefined {
        const hostId = runDraft?.currentHostId;
        return hostRecords.find((record) => record.data.id === hostId);
    }

    async function saveRun(): Promise<void> {
        if (!runDraft) return;
        const record = selectedRunRecord();
        if (!record) throw new Error(t("noRunSelected"));
        await updateMatrixRunDocument(record.document, runDraft);
        await publishPlayerViews(runDraft, hostRecords.map((host) => host.data));
        await syncConfiguredMatrixMaps(runDraft, hostRecords.map((host) => host.data));
        await refresh();
        const updated = runRecords.find((candidate) => candidate.data.id === runDraft?.id);
        if (updated) selectRun(updated);
    }

    async function revealRunHost(): Promise<void> {
        if (!runDraft) throw new Error(t("noRunSelected"));
        runDraft = revealHost(runDraft, navigationHost);
        await saveRun();
        navigationHost = "";
    }

    async function syncNavigation(): Promise<void> {
        const record = listMatrixRuns().find((candidate) => candidate.data.id === selectedRunId);
        if (!record) throw new Error(t("noRunSelected"));
        await publishPlayerViews(record.data, listMatrixHosts().map((host) => host.data));
        await refresh();
        selectRun(record);
    }

    async function revealRunLink(): Promise<void> {
        if (!runDraft) throw new Error(t("noRunSelected"));
        runDraft = revealLink(runDraft, hostRecords.map((host) => host.data), navigationFrom, navigationTo);
        await saveRun();
        navigationFrom = "";
        navigationTo = "";
    }

    async function addRunDecker(): Promise<void> {
        if (!runDraft) throw new Error(t("noRunSelected"));
        const actor = game.actors?.get(navigationActor);
        if (!actor || actor.type !== "character") throw new Error(t("navigationChooseActor"));
        const existing = readPlayerView(actor);
        if (existing && existing.runId !== runDraft.id) throw new Error(t("navigationAlreadyInRun"));
        if (navigationParticipantIds().includes(actor.id)) throw new Error(t("navigationAlreadyInRun"));
        runDraft = addRunParticipant(runDraft, actor.id);
        await saveRun();
        navigationActor = "";
    }

    async function resolveRunMove(actorId: string, approve: boolean): Promise<void> {
        if (!runDraft) throw new Error(t("noRunSelected"));
        const actor = game.actors?.get(actorId);
        if (!actor) throw new Error(t("navigationChooseActor"));
        const request = readMoveRequest(actor);
        if (!request) throw new Error(t("navigationNoRequest"));
        if (approve) {
            const next = approveMove(runDraft, hostRecords.map((host) => host.data), actor.id, request);
            runDraft = next;
            await saveRun();
            await clearMatrixMove(actor);
            await moveMatrixPersona(runDraft.id, actor.id, request.to);
            return;
        }
        await clearMatrixMove(actor);
    }

    async function changeCurrentHost(hostId: string): Promise<void> {
        if (!runDraft) return;
        runDraft = setCurrentMatrixHost(runDraft, hostId);
        await saveRun();
    }

    async function changeReactionMode(mode: string): Promise<void> {
        if (!runDraft || !["manual", "supported", "automatic"].includes(mode)) return;
        runDraft = setMatrixReactionMode(runDraft, mode as MatrixReactionMode);
        await saveRun();
    }

    async function logEvent(): Promise<void> {
        if (!runDraft || runDraft.status !== "active") throw new Error(t("runMustBeActive"));
        const hostRecord = currentRunHost();
        if (!hostRecord) throw new Error(t("noHostSelected"));
        if (!eventAccountKey.trim() || !eventUserName.trim() || !eventAction.trim()) {
            throw new Error(t("eventRequiredFields"));
        }
        const result = recordMatrixSecurityEvent(runDraft, hostRecord.data, {
            id: foundry.utils.randomID(),
            round: eventRound,
            accountKey: eventAccountKey.trim(),
            userName: eventUserName.trim(),
            matrixAction: eventAction.trim(),
            result: eventResult,
            securityImpact: Number(eventSecurityImpact),
            reaction: eventReaction,
            icId: eventIcId,
            gmNote: eventGmNote,
        });
        if (result.triggeredThresholds.length > 0 && runDraft.reactionMode === "automatic" && !eventReaction.trim()) {
            result.event.reaction = `${t("automaticTriggered")}: ${result.triggeredThresholds.join(", ")}`;
        }
        runDraft = result.run;
        await saveRun();
        eventRound = "";
        eventAction = "";
        eventResult = "";
        eventSecurityImpact = "0";
        eventReaction = "";
        eventIcId = "";
        eventGmNote = "";
    }

    async function confirmReaction(accountKey: string, triggerId: string): Promise<void> {
        if (!runDraft) return;
        const hostRecord = currentRunHost();
        const state = hostRecord ? runDraft.hostStates[hostRecord.data.id] : undefined;
        if (!hostRecord || !state) throw new Error(t("noHostSelected"));
        runDraft = confirmMatrixSecurityReaction(
            runDraft,
            hostRecord.data,
            accountKey,
            triggerId,
            foundry.utils.randomID(),
        );
        await saveRun();
    }

    async function resetHostState(): Promise<void> {
        if (!runDraft || !currentRunHost()) throw new Error(t("noHostSelected"));
        if (!(await confirmAction(t("confirmResetState")))) return;
        runDraft = resetMatrixHostRunState(
            runDraft,
            runDraft.currentHostId,
            foundry.utils.randomID(),
            currentRunHost()?.data.gridId,
        );
        await saveRun();
    }

    async function overrideAlarmState(value: string): Promise<void> {
        if (!runDraft || !currentRunHost() || !["none", "passive", "active"].includes(value)) {
            throw new Error(t("noHostSelected"));
        }
        runDraft = setMatrixAlarmStateOverride(
            runDraft,
            runDraft.currentHostId,
            value as MatrixAlarmState,
            foundry.utils.randomID(),
        );
        await saveRun();
    }

    async function overrideIcState(icId: string, active: boolean): Promise<void> {
        const hostRecord = currentRunHost();
        if (!runDraft || !hostRecord) throw new Error(t("noHostSelected"));
        runDraft = setMatrixIcActive(runDraft, hostRecord.data, icId, active, foundry.utils.randomID());
        await saveRun();
    }

    async function endRun(): Promise<void> {
        if (!runDraft) return;
        runDraft = completeMatrixRun(runDraft);
        await saveRun();
    }

    async function resetRun(): Promise<void> {
        if (!runDraft || runDraft.status !== "active") throw new Error(t("noRunSelected"));
        if (!(await confirmAction(t("confirmResetRun")))) return;
        const runId = runDraft.id;
        await resetMatrixRunAndPublish(runId);
        await refresh();
        const updated = runRecords.find((candidate) => candidate.data.id === runId);
        if (updated) selectRun(updated);
    }

    function alarmsText(state: MatrixAlarmState): string {
        return t(state === "none" ? "noAlarm" : state === "passive" ? "passiveAlarm" : "activeAlarm");
    }

    function eventHostName(hostId: string): string {
        return hostRecords.find((record) => record.data.id === hostId)?.data.name ?? hostId;
    }
</script>

<div class="matrix-manager">
    <nav class="matrix-manager__tabs" aria-label={t("title")}>
        <button type="button" class:active={activeTab === "hosts"} onclick={() => (activeTab = "hosts")}>{t("hosts")}</button>
        <button type="button" class:active={activeTab === "grids"} onclick={() => (activeTab = "grids")}>{t("grids")}</button>
        <button type="button" class:active={activeTab === "runs"} onclick={() => (activeTab = "runs")}>{t("runs")}</button>
        <button type="button" class:active={activeTab === "profiles"} onclick={() => (activeTab = "profiles")}>{t("profiles")}</button>
        <button type="button" class="matrix-manager__refresh" onclick={() => void runSafely(refresh)}>{t("refresh")}</button>
    </nav>

    {#if loading}
        <p>{t("loading")}</p>
    {:else if activeTab === "hosts"}
        <div class="matrix-manager__layout">
            <aside class="matrix-manager__sidebar">
                <h2>{t("hosts")}</h2>
                {#if hostRecords.length === 0}<p>{t("noHosts")}</p>{/if}
                {#each hostRecords as record (record.data.id)}
                    <button
                        type="button"
                        class:active={selectedHostId === record.data.id}
                        class="matrix-manager__list-item"
                        onclick={() => selectHost(record)}
                    >
                        <strong>{record.data.name} ({t(record.data.securityCode)} - {t(record.data.entryClass)})</strong>
                        {#if record.data.gridId}<small>{gridRecords.find((grid) => grid.data.id === record.data.gridId)?.data.name ?? ""}</small>{/if}
                    </button>
                {/each}
                <form class="matrix-manager__form" onsubmit={(event) => { event.preventDefault(); void runSafely(createHost); }}>
                    <h3>{t("newHost")}</h3>
                    <label class="wide">{t("hostName")}<input bind:value={newHostName} required /></label>
                    <div class="matrix-manager__host-security wide">
                        <label>
                            {t("entryClass")}
                            <select bind:value={newHostClass} required>
                                <option value="">{t("chooseEntryClass")}</option>
                                <option value="easy">{t("easy")}</option>
                                <option value="average">{t("average")}</option>
                                <option value="difficult">{t("difficult")}</option>
                            </select>
                        </label>
                        <label>
                            {t("securityCode")}
                            <select bind:value={newHostSecurityCode} required>
                                <option value="">{t("chooseSecurityCode")}</option>
                                <option value="blue">{t("blue")}</option>
                                <option value="green">{t("green")}</option>
                                <option value="orange">{t("orange")}</option>
                                <option value="red">{t("red")}</option>
                            </select>
                        </label>
                    </div>
                    <button type="submit">{t("createHost")}</button>
                </form>
            </aside>

            {#if hostDraft}
                <section class="matrix-manager__content">
                    <div class="matrix-manager__heading">
                        <h2>{t("title")}: {hostDraft.name} ({t(hostDraft.securityCode)} - {t(hostDraft.entryClass)})</h2>
                        <div>
                            <button type="button" onclick={() => void runSafely(saveHost)}>{t("save")}</button>
                            <button type="button" onclick={() => void runSafely(deleteHost)}>{t("delete")}</button>
                        </div>
                    </div>
                    <div class="matrix-manager__grid">
                        <label>{t("hostName")}<input bind:value={hostDraft.name} /></label>
                        <label>
                            {t("grid")}
                            <select value={hostDraft.gridId ?? ""} onchange={(event) => { if (hostDraft) hostDraft.gridId = event.currentTarget.value; }}>
                                <option value="">{t("noGrid")}</option>
                                {#each gridRecords as grid (grid.data.id)}
                                    <option value={grid.data.id}>{grid.data.name}</option>
                                {/each}
                            </select>
                        </label>
                        <label>{t("iconImage")}<input value={hostDraft.image ?? ""} onchange={(event) => { if (hostDraft) hostDraft.image = event.currentTarget.value; }} placeholder={t("iconDefault")} /></label>
                        <button type="button" onclick={() => void runSafely(chooseHostImage)}>{t("iconChoose")}</button>
                        <div class="matrix-manager__host-security wide">
                            <label>
                                {t("entryClass")}
                                <select value={hostDraft.entryClass} onchange={(event) => setEntryClass(event.currentTarget.value)}>
                                    <option value="easy">{t("easy")}</option>
                                    <option value="average">{t("average")}</option>
                                    <option value="difficult">{t("difficult")}</option>
                                </select>
                            </label>
                            <label>
                                {t("securityCode")}
                                <select value={hostDraft.securityCode} onchange={(event) => setSecurityCode(event.currentTarget.value)}>
                                    <option value="blue">{t("blue")}</option>
                                    <option value="green">{t("green")}</option>
                                    <option value="orange">{t("orange")}</option>
                                    <option value="red">{t("red")}</option>
                                </select>
                            </label>
                        </div>
                        <label>{t("operator")}<input bind:value={hostDraft.operator} /></label>
                        <label>{t("location")}<input bind:value={hostDraft.location} /></label>
                        <label>{t("purpose")}<input bind:value={hostDraft.purpose} /></label>
                        <label class="wide">{t("description")}<textarea bind:value={hostDraft.description}></textarea></label>
                        <label class="wide">{t("gmNotes")}<textarea bind:value={hostDraft.gmNotes}></textarea></label>
                    </div>

                    <section class="matrix-manager__section">
                        <div class="matrix-manager__heading">
                            <h3>{t("ratings")}</h3>
                            <button type="button" onclick={() => {
                                if (hostDraft) hostDraft.ratings = recalculateAutomaticRatings(hostDraft.entryClass, hostDraft.ratings);
                            }}>{t("rollRatings")}</button>
                        </div>
                        <div class="matrix-manager__ratings">
                            <label>
                                {t("securityValue")}
                                <input type="number" min="0" bind:value={hostDraft.ratings.securityValue.value} oninput={() => setManualRating(hostDraft.ratings.securityValue)} />
                                <small>{t(hostDraft.ratings.securityValue.source)} · {hostDraft.ratings.securityValue.formula}</small>
                            </label>
                            {#each subsystems as subsystem}
                                <label>
                                    {t(subsystem)}
                                    <input type="number" min="0" bind:value={hostDraft.ratings.subsystems[subsystem].value} oninput={() => setManualRating(hostDraft.ratings.subsystems[subsystem])} />
                                    <small>{t(hostDraft.ratings.subsystems[subsystem].source)} · {hostDraft.ratings.subsystems[subsystem].formula}</small>
                                </label>
                            {/each}
                        </div>
                    </section>

                    <section class="matrix-manager__section">
                        <h3>{t("network")}</h3>
                        <h4>{t("linkedHosts")}</h4>
                        <div class="matrix-manager__host-links">
                            <strong>{hostDraft.name}</strong>
                            {#each hostDraft.linkedHostIds as hostId (hostId)}
                                <span aria-hidden="true">→</span>
                                <span>{hostRecords.find((record) => record.data.id === hostId)?.data.name ?? hostId}</span>
                                <button type="button" class="danger" onclick={() => removeHostLink(hostId)}>{t("remove")}</button>
                            {/each}
                        </div>
                        <div class="matrix-manager__grid">
                            <label>
                                {t("connectHost")}
                                <select bind:value={linkedHostTarget}>
                                    <option value="">—</option>
                                    {#each hostRecords.filter((record) => record.data.id !== hostDraft?.id) as record}
                                        <option value={record.data.id}>{record.data.name}</option>
                                    {/each}
                                </select>
                            </label>
                            <button type="button" disabled={!linkedHostTarget} onclick={() => void runSafely(async () => { addHostLink(); })}>{t("connectHost")}</button>
                        </div>
                        {#if hostDraft.networkNodes.length > 0}
                            <svg class="matrix-manager__graph" viewBox={`0 0 760 ${graphHeight()}`} role="img" aria-label={t("network")}>
                                {#each hostDraft.networkConnections as connection (connection.id)}
                                    {@const from = nodePosition(connection.fromNodeId)}
                                    {@const to = nodePosition(connection.toNodeId)}
                                    <line x1={from.x + 70} y1={from.y + 22} x2={to.x + 70} y2={to.y + 22} />
                                {/each}
                                {#each hostDraft.networkNodes as node, index (node.id)}
                                    {@const position = nodePosition(node.id)}
                                    <g transform={`translate(${position.x},${position.y})`}>
                                        <rect width="140" height="44" rx="6" class:hidden={node.hiddenFromPlayers}></rect>
                                        <text x="70" y="27" text-anchor="middle">{node.name.slice(0, 20)}</text>
                                    </g>
                                {/each}
                            </svg>
                        {:else}
                            <p>{t("noNodes")}</p>
                        {/if}
                        <div class="matrix-manager__grid">
                            <label>
                                {t("nodeKind")}
                                <select bind:value={nodeKind}>
                                    {#each nodeKinds as kind}
                                        <option value={kind}>{t(`node${kind[0].toUpperCase()}${kind.slice(1)}`)}</option>
                                    {/each}
                                </select>
                            </label>
                            <label>{t("nodeName")}<input bind:value={nodeName} /></label>
                            <label>{t("nodeDescription")}<input bind:value={nodeDescription} /></label>
                            <label>{t("nodeSecurityInfo")}<input bind:value={nodeSecurityNotes} /></label>
                            {#if nodeKind === "file"}
                                <label>{t("nodeFileLinkTarget")}
                                    <select bind:value={nodeFileLinkTarget}>
                                        <option value="">{t("nodeFileIsOriginal")}</option>
                                        {#each fileLinkTargets as target}
                                            <option value={JSON.stringify([target.hostId, target.nodeId])}>{target.label}</option>
                                        {/each}
                                    </select>
                                </label>
                            {/if}
                            {#if nodeKind === "device"}
                                <label class="check"><input type="checkbox" bind:checked={nodeDirectHostEntry} />{t("nodeDirectHostEntry")}</label>
                            {/if}
                            <label class="check"><input type="checkbox" bind:checked={nodeHidden} />{t("hiddenFromPlayers")}</label>
                            <button type="button" onclick={() => void runSafely(async () => { addNode(); })}>{t("addNode")}</button>
                        </div>
                        {#if hostDraft.networkNodes.length > 1}
                            <div class="matrix-manager__grid">
                                <label>{t("connectionFrom")}<select bind:value={connectionFrom}>{#each hostDraft.networkNodes as node}<option value={node.id}>{node.name}</option>{/each}</select></label>
                                <label>{t("connectionTo")}<select bind:value={connectionTo}>{#each hostDraft.networkNodes as node}<option value={node.id}>{node.name}</option>{/each}</select></label>
                                <label>{t("connectionLabel")}<input bind:value={connectionLabel} /></label>
                                <button type="button" onclick={() => void runSafely(async () => { addConnection(); })}>{t("addConnection")}</button>
                            </div>
                        {/if}
                        <ul class="matrix-manager__records">
                            {#each hostDraft.networkNodes as node (node.id)}
                                <li>
                                    <span title={node.securityNotes}><strong>{node.name}</strong> · {t(`node${node.kind[0].toUpperCase()}${node.kind.slice(1)}`)} {node.fileLinkTarget ? ` · ${t("nodeFileLinkTarget")}: ${fileLinkTargets.find((target) => target.hostId === node.fileLinkTarget?.hostId && target.nodeId === node.fileLinkTarget?.nodeId)?.label ?? node.fileLinkTarget.nodeId}` : ""} {node.securityNotes ? ` · ${node.securityNotes}` : ""} {node.hiddenFromPlayers ? ` · ${t("hiddenFromPlayers")}` : ""}</span>
                                    {#if node.kind === "file"}
                                        <label>{t("nodeFileLinkTarget")}
                                            <select
                                                value={node.fileLinkTarget ? JSON.stringify([node.fileLinkTarget.hostId, node.fileLinkTarget.nodeId]) : ""}
                                                onchange={(event) => {
                                                    const value = event.currentTarget.value;
                                                    if (!value) {
                                                        delete node.fileLinkTarget;
                                                        return;
                                                    }
                                                    node.fileLinkTarget = JSON.parse(value) as { hostId: string; nodeId: string };
                                                }}
                                            >
                                                <option value="">{t("nodeFileIsOriginal")}</option>
                                                {#each fileLinkTargets.filter((target) => target.hostId !== selectedHostId || target.nodeId !== node.id) as target}
                                                    <option value={JSON.stringify([target.hostId, target.nodeId])}>{target.label}</option>
                                                {/each}
                                            </select>
                                        </label>
                                    {/if}
                                    {#if node.kind === "device"}
                                        <label class="check"><input type="checkbox" checked={node.directHostEntry === true} onchange={(event) => {
                                            node.directHostEntry = event.currentTarget.checked;
                                        }} />{t("nodeDirectHostEntry")}</label>
                                    {/if}
                                    <label>{t("iconImage")}<input value={node.image ?? ""} onchange={(event) => { node.image = event.currentTarget.value; }} placeholder={t("iconDefault")} /></label>
                                    <button type="button" onclick={() => void runSafely(() => chooseNodeImage(node))}>{t("iconChoose")}</button>
                                    <button type="button" onclick={() => { node.hiddenFromPlayers = !node.hiddenFromPlayers; }}>{node.hiddenFromPlayers ? t("mapShowNode") : t("mapHideNode")}</button>
                                    <button type="button" class="danger" onclick={() => removeNode(node.id)}>{t("remove")}</button>
                                </li>
                            {/each}
                            {#each hostDraft.networkConnections as connection (connection.id)}
                                <li>
                                    <span>{hostDraft.networkNodes.find((node) => node.id === connection.fromNodeId)?.name} ↔ {hostDraft.networkNodes.find((node) => node.id === connection.toNodeId)?.name} {connection.label}</span>
                                    <button type="button" class="danger" onclick={() => removeConnection(connection.id)}>{t("remove")}</button>
                                </li>
                            {/each}
                        </ul>
                    </section>

                    <section class="matrix-manager__section">
                        <h3>{t("ic")}</h3>
                        <div class="matrix-manager__grid">
                            <label>{t("icName")}<input bind:value={icName} /></label>
                            <label>{t("icRating")}<input type="number" min="0" bind:value={icRating} /></label>
                            <label>
                                {t("icCategory")}
                                <select bind:value={icCategory}>
                                    <option value="">{t("icCategory")}</option>
                                    <option value="white">{t("white")}</option>
                                    <option value="grey">{t("grey")}</option>
                                    <option value="black">{t("black")}</option>
                                    <option value="custom">{t("custom")}</option>
                                </select>
                            </label>
                            <label>{t("activation")}<input bind:value={icActivation} /></label>
                            <label>{t("notes")}<input bind:value={icNotes} /></label>
                            <button type="button" onclick={() => void runSafely(async () => { addIc(); })}>{t("addIc")}</button>
                        </div>
                        <ul class="matrix-manager__records">
                            {#each hostDraft.ic as ic (ic.id)}
                                <li>
                                    <span><strong>{ic.name} {ic.rating}</strong> · {t(ic.category)} · {ic.activation} · {ic.notes}</span>
                                    <button type="button" class="danger" onclick={() => removeIc(ic.id)}>{t("remove")}</button>
                                </li>
                            {/each}
                        </ul>
                    </section>

                    <section class="matrix-manager__section">
                        <h3>{t("triggers")}</h3>
                        <p>{t("noTriggers")}</p>
                        <div class="matrix-manager__grid">
                            <label>{t("triggerThreshold")}<input type="number" min="1" bind:value={triggerThreshold} /></label>
                            <label>{t("triggerDescription")}<input bind:value={triggerDescription} /></label>
                            <label>
                                {t("triggerAlarm")}
                                <select bind:value={triggerAlarm}>
                                    <option value="none">{t("noChange")}</option>
                                    <option value="passive">{t("passiveAlarm")}</option>
                                    <option value="active">{t("activeAlarm")}</option>
                                </select>
                            </label>
                            <label>
                                {t("triggerIc")}
                                <select multiple bind:value={selectedTriggerIcIds}>
                                    {#each hostDraft.ic as ic}<option value={ic.id}>{ic.name} {ic.rating}</option>{/each}
                                </select>
                            </label>
                            <button type="button" onclick={() => void runSafely(async () => { addTrigger(); })}>{t("addTrigger")}</button>
                        </div>
                        <ul class="matrix-manager__records">
                            {#each hostDraft.triggers as trigger (trigger.id)}
                                <li>
                                    <span><strong>{trigger.threshold}</strong> · {trigger.description} · {trigger.alarmState ? alarmsText(trigger.alarmState) : t("noChange")}</span>
                                    <button type="button" class="danger" onclick={() => removeTrigger(trigger.id)}>{t("remove")}</button>
                                </li>
                            {/each}
                        </ul>
                    </section>
                </section>
            {:else}
                <section class="matrix-manager__content"><p>{t("noHostSelected")}</p></section>
            {/if}
        </div>
    {:else if activeTab === "grids"}
        <div class="matrix-manager__layout">
            <aside class="matrix-manager__sidebar">
                <h2>{t("grids")}</h2>
                {#if gridRecords.length === 0}<p>{t("noGrids")}</p>{/if}
                {#each gridRecords as record (record.data.id)}
                    <button type="button" class:active={selectedGridId === record.data.id} class="matrix-manager__list-item" onclick={() => selectGrid(record)}>
                        <strong>{record.data.name}</strong>
                        <small>{hostRecords.filter((host) => host.data.gridId === record.data.id).length} · {t("hosts")}</small>
                    </button>
                {/each}
                <form class="matrix-manager__form" onsubmit={(event) => { event.preventDefault(); void runSafely(createGrid); }}>
                    <h3>{t("newGrid")}</h3>
                    <label>{t("gridName")}<input bind:value={newGridName} required /></label>
                    <button type="submit">{t("createGrid")}</button>
                </form>
            </aside>
            {#if gridDraft}
                <section class="matrix-manager__content">
                    <div class="matrix-manager__grid">
                        <label>{t("gridName")}<input bind:value={gridDraft.name} /></label>
                    </div>
                    <div class="matrix-manager__heading">
                        <button type="button" onclick={() => void runSafely(saveGrid)}>{t("save")}</button>
                        <button type="button" onclick={() => void runSafely(deleteGrid)}>{t("delete")}</button>
                    </div>
                    <p>{t("gridHelp")}</p>
                </section>
            {:else}
                <section class="matrix-manager__content"><p>{t("noGridSelected")}</p></section>
            {/if}
        </div>
    {:else if activeTab === "profiles"}
        <div class="matrix-manager__layout">
            <aside class="matrix-manager__sidebar">
                <h2>{t("profiles")}</h2>
                <p>{t("profilesHelp")}</p>
                {#if profileRecords.length === 0}<p>{t("noProfiles")}</p>{/if}
                {#each profileRecords as record (record.data.id)}
                    <button type="button" class:active={selectedProfileId === record.data.id} class="matrix-manager__list-item" onclick={() => selectProfile(record)}>
                        <strong>{record.data.name}</strong>
                        <small>{record.data.description}</small>
                    </button>
                {/each}
                <div class="matrix-manager__form matrix-manager__form--profile">
                    <label>{t("profileName")}<input bind:value={newProfileName} /></label>
                    <label>{t("description")}<input bind:value={newProfileDescription} /></label>
                    <button type="button" disabled={!hostDraft} onclick={() => void runSafely(createProfileFromHost)}>{t("createProfileFromHost")}</button>
                </div>
            </aside>
            {#if profileDraft}
                <section class="matrix-manager__content">
                    <div class="matrix-manager__grid matrix-manager__grid--profile">
                        <label>{t("profileName")}<input bind:value={profileDraft.name} /></label>
                        <label>{t("description")}<input bind:value={profileDraft.description} /></label>
                    </div>
                    <p>{profileDraft.triggers.length} · {t("triggers")} / {profileDraft.ic.length} · {t("ic")}</p>
                    <div class="matrix-manager__heading">
                        <button type="button" onclick={() => void runSafely(saveProfile)}>{t("save")}</button>
                        <button type="button" disabled={!hostDraft} onclick={() => void runSafely(applyProfile)}>{t("applyProfile")}</button>
                        <button type="button" disabled={!hostDraft} onclick={() => void runSafely(updateProfileFromHost)}>{t("updateProfileFromHost")}</button>
                        <button type="button" onclick={() => void runSafely(deleteProfile)}>{t("delete")}</button>
                    </div>
                </section>
            {:else}
                <section class="matrix-manager__content"><p>{t("selectProfile")}</p></section>
            {/if}
        </div>
    {:else}
        <div class="matrix-manager__layout">
            <aside class="matrix-manager__sidebar">
                <h2>{t("runs")}</h2>
                {#if runRecords.length === 0}<p>{t("noRuns")}</p>{/if}
                {#each runRecords as record (record.data.id)}
                    <button type="button" class:active={selectedRunId === record.data.id} class="matrix-manager__list-item" onclick={() => selectRun(record)}>
                        <strong>{record.data.name}</strong>
                        <small>{t(record.data.status)} · {record.data.hostIds.length} {t("hosts")}</small>
                    </button>
                {/each}
                <form class="matrix-manager__form matrix-manager__form--run" onsubmit={(event) => { event.preventDefault(); void runSafely(createRun); }}>
                    <h3>{t("createRun")}</h3>
                    <label>{t("runName")}<input bind:value={newRunName} required /></label>
                    <label>
                        {t("reactionMode")}
                        <select bind:value={newRunMode}>
                            <option value="manual">{t("manual")}</option>
                            <option value="supported">{t("supported")}</option>
                            <option value="automatic">{t("automatic")}</option>
                        </select>
                    </label>
                    <p>{t(`mode${newRunMode[0].toUpperCase()}${newRunMode.slice(1)}Help`)}</p>
                    <button type="submit">{t("createRun")}</button>
                </form>
            </aside>
            {#if runDraft}
                <section class="matrix-manager__content">
                    <div class="matrix-manager__heading">
                        <div><h2>{runDraft.name}</h2><p>{t(runDraft.status)} · {t(runDraft.reactionMode)}</p></div>
                        <div>
                            {#if runDraft.status === "active"}
                                <button type="button" class="danger" onclick={() => void runSafely(resetRun)}>{t("resetRun")}</button>
                                <button type="button" class="danger" onclick={() => void runSafely(endRun)}>{t("completeRun")}</button>
                            {/if}
                            <button type="button" onclick={() => void runSafely(deleteRun)}>{t("delete")}</button>
                        </div>
                    </div>
                    {#if runDraft.status === "draft"}
                        <section class="matrix-manager__section">
                            <h3>{t("selectHosts")}</h3>
                            <p>{t("draftRunHelp")}</p>
                            <fieldset>
                                <legend>{t("selectHosts")}</legend>
                                {#if hostRecords.length === 0}<p>{t("noHosts")}</p>{/if}
                                {#each hostRecords as record}
                                    <label class="check"><input type="checkbox" value={record.data.id} bind:group={selectedRunHostIds} />{record.data.name}</label>
                                {/each}
                            </fieldset>
                            <button type="button" onclick={() => void runSafely(saveDraftHosts)}>{t("saveRunHosts")}</button>
                            <button
                                type="button"
                                disabled={runDraft.hostIds.length === 0
                                    || runDraft.hostIds.length !== selectedRunHostIds.length
                                    || runDraft.hostIds.some((hostId) => !selectedRunHostIds.includes(hostId))}
                                onclick={() => void runSafely(startSelectedRun)}
                            >{t("startRun")}</button>
                        </section>
                    {/if}
                    {#if runDraft.status === "active"}
                        <div class="matrix-manager__grid">
                            <label>
                                {t("currentHost")}
                                <select value={runDraft.currentHostId} onchange={(event) => void runSafely(async () => changeCurrentHost(event.currentTarget.value))}>
                                    {#each runDraft.hostIds as hostId}
                                        <option value={hostId}>{eventHostName(hostId)}</option>
                                    {/each}
                                </select>
                            </label>
                            <label>
                                {t("reactionMode")}
                                <select value={runDraft.reactionMode} onchange={(event) => void runSafely(async () => changeReactionMode(event.currentTarget.value))}>
                                    <option value="manual">{t("manual")}</option>
                                    <option value="supported">{t("supported")}</option>
                                    <option value="automatic">{t("automatic")}</option>
                                </select>
                            </label>
                        </div>
                        {@const navigation = runDraft.navigation ?? emptyNavigation()}
                        <section class="matrix-manager__section">
                            <h3>{t("navigationTitle")}</h3>
                            <p>{t("navigationHelp")}</p>
                            <button type="button" onclick={() => void runSafely(syncNavigation)}>{t("navigationSync")}</button>
                            <label>{t("iconFolder")}<input bind:value={tokenFolder} placeholder="assets/sr3e/matrix_token" /></label>
                            <p>{t("iconFolderHelp")}</p>
                            <button type="button" onclick={() => void runSafely(saveTokenFolder)}>{t("iconFolderSave")}</button>
                            <button type="button" onclick={() => void runSafely(() => syncCurrentMatrixMap(runDraft!, hostRecords.map((host) => host.data), true))}>{t("mapSync")}</button>
                            <p>{t("mapHelp")}</p>
                            <p>{t("navigationResourceHelp")}</p>
                            <div class="matrix-manager__grid">
                                <label>{t("navigationRevealNode")}
                                    <select bind:value={navigationNode}>
                                        <option value="">—</option>
                                        {#each runDraft.hostIds.flatMap((hostId) => {
                                            const host = hostRecords.find((record) => record.data.id === hostId)?.data;
                                            return (host?.networkNodes ?? [])
                                                .filter((node) => !(navigation.knownNetworkNodes ?? [])
                                                    .some((known) => known.hostId === hostId && known.nodeId === node.id))
                                                .map((node) => ({ hostId, nodeId: node.id, label: `${host?.name} · ${node.name}` }));
                                        }) as node}
                                            <option value={JSON.stringify([node.hostId, node.nodeId])}>{node.label}</option>
                                        {/each}
                                    </select>
                                </label>
                                <button type="button" disabled={!navigationNode} onclick={() => void runSafely(revealRunNode)}>{t("navigationRevealNode")}</button>
                            </div>
                            <h4>{t("navigationKnownResources")}</h4>
                            <ul class="matrix-manager__records">
                                {#each navigation.knownNetworkNodes ?? [] as known}
                                    {@const host = hostRecords.find((record) => record.data.id === known.hostId)?.data}
                                    {@const node = host?.networkNodes.find((entry) => entry.id === known.nodeId)}
                                    {#if node}<li><span>{host?.name} · {node.name}</span>
                                        <button type="button" aria-label={`${t("navigationForgetNode")}: ${host?.name} · ${node.name}`} onclick={() => void runSafely(() => forgetRunNode(known))}>{t("navigationForgetNode")}</button>
                                    </li>{/if}
                                {/each}
                            </ul>
                            <div class="matrix-manager__grid">
                                <label>{t("navigationReadFile")}
                                    <select bind:value={navigationFile}>
                                        <option value="">—</option>
                                        {#each (navigation.knownNetworkNodes ?? []).filter((known) => {
                                            const host = hostRecords.find((record) => record.data.id === known.hostId)?.data;
                                            return host?.networkNodes.some((node) => node.id === known.nodeId && node.kind === "file")
                                                && !(navigation.readFiles ?? []).some((file) => file.hostId === known.hostId && file.nodeId === known.nodeId);
                                        }) as known}
                                            {@const host = hostRecords.find((record) => record.data.id === known.hostId)?.data}
                                            {@const node = host?.networkNodes.find((entry) => entry.id === known.nodeId)}
                                            <option value={JSON.stringify([known.hostId, known.nodeId])}>{host?.name} · {node?.name}</option>
                                        {/each}
                                    </select>
                                </label>
                                <button type="button" disabled={!navigationFile} onclick={() => void runSafely(revealRunFile)}>{t("navigationReadFile")}</button>
                            </div>
                            <ul class="matrix-manager__records">
                                {#each navigation.readFiles ?? [] as file}
                                    {@const fileHost = hostRecords.find((record) => record.data.id === file.hostId)?.data}
                                    {@const fileNode = fileHost?.networkNodes.find((node) => node.id === file.nodeId)}
                                    <li>{fileHost?.name} · {fileNode?.name} · {fileNode?.fileLinkTarget ? t("nodeFileIsLink") : t("nodeFileIsOriginal")}</li>
                                {/each}
                            </ul>
                            <div class="matrix-manager__grid">
                                <label>{t("navigationRevealHost")}
                                    <select bind:value={navigationHost}>
                                        <option value="">—</option>
                                        {#each runDraft.hostIds.filter((id) => !navigation.knownHostIds.includes(id)) as hostId}
                                            <option value={hostId}>{eventHostName(hostId)}</option>
                                        {/each}
                                    </select>
                                </label>
                                <button type="button" disabled={!navigationHost} onclick={() => void runSafely(revealRunHost)}>{t("navigationRevealHost")}</button>
                            </div>
                            <ul class="matrix-manager__records">
                                {#each navigation.knownHostIds as hostId}
                                    <li><span>{eventHostName(hostId)}</span>
                                        <button type="button" onclick={() => void runSafely(async () => {
                                            const host = hostRecords.find((record) => record.data.id === hostId);
                                            if (!host) throw new Error(t("noHostSelected"));
                                            await placeMatrixHost(runDraft!.id, { id: hostId, name: host.data.name, image: host.data.image });
                                            await syncCurrentMatrixMap(runDraft!, hostRecords.map((entry) => entry.data));
                                        })}>{t("navigationPlaceHost")}</button>
                                    </li>
                                {/each}
                            </ul>
                            <div class="matrix-manager__grid">
                                <label>{t("navigationFrom")}
                                    <select bind:value={navigationFrom}><option value="">—</option>
                                        {#each navigation.knownHostIds as hostId}<option value={hostId}>{eventHostName(hostId)}</option>{/each}
                                    </select>
                                </label>
                                <label>{t("navigationTo")}
                                    <select bind:value={navigationTo}><option value="">—</option>
                                        {#each navigation.knownHostIds as hostId}<option value={hostId}>{eventHostName(hostId)}</option>{/each}
                                    </select>
                                </label>
                                <button type="button" disabled={!navigationFrom || !navigationTo} onclick={() => void runSafely(revealRunLink)}>{t("navigationRevealLink")}</button>
                            </div>
                            <ul class="matrix-manager__records">
                                {#each navigation.knownLinks as link}
                                    <li>{eventHostName(link.from)} → {eventHostName(link.to)}</li>
                                {/each}
                            </ul>
                            <div class="matrix-manager__grid">
                                <label>{t("navigationDecker")}
                                    <select bind:value={navigationActor}><option value="">—</option>
                                        {#each characters.filter((actor) => !navigationParticipantIds().includes(actor.id)) as actor}<option value={actor.id}>{actor.name}</option>{/each}
                                    </select>
                                </label>
                                <button type="button" disabled={!navigationActor} onclick={() => void runSafely(addRunDecker)}>{t("navigationAdd")}</button>
                            </div>
                            <ul class="matrix-manager__records">
                                {#each navigationParticipantIds() as actorId}
                                    {@const actor = characters.find((candidate) => candidate.id === actorId)}
                                    {@const hostId = navigation.locations[actorId]}
                                    {@const request = (actorVersion, actor ? readMoveRequest(actor) : null)}
                                    <li>
                                        <span>{actor?.name ?? actorId}: {hostId ? eventHostName(hostId) : t("navigationWaiting")}
                                            {#if request} · {t("navigationRequest")}: {eventHostName(request.to)}{/if}
                                        </span>
                                        {#if actor && hostId}
                                            <button type="button" onclick={() => void runSafely(() => placeMatrixPersona(runDraft!.id, actor, hostId))}>{t("navigationPlacePersona")}</button>
                                            <button type="button" onclick={() => void runSafely(() => moveMatrixPersona(runDraft!.id, actorId, hostId))}>{t("navigationSyncPersona")}</button>
                                            {#if request}
                                                <button type="button" onclick={() => void runSafely(() => resolveRunMove(actorId, true))}>{t("navigationApprove")}</button>
                                                <button type="button" onclick={() => void runSafely(() => resolveRunMove(actorId, false))}>{t("navigationReject")}</button>
                                            {/if}
                                        {/if}
                                    </li>
                                {/each}
                            </ul>
                        </section>
                    {/if}

                    {#if currentRunHost()}
                        {@const runHost = currentRunHost()}
                        {@const runHostState = runDraft.hostStates[runHost!.data.id]}
                        {@const securityAccounts = runHost ? matrixSecurityAccounts(runDraft, runHost.data) : {}}
                        <section class="matrix-manager__section">
                            <div class="matrix-manager__heading">
                                <h3>{runHost!.data.name} · {alarmsText(runHostState?.alarmState ?? "none")}</h3>
                                {#if runDraft.status === "active"}
                                    <button type="button" class="danger" onclick={() => void runSafely(resetHostState)}>{t("resetState")}</button>
                                {/if}
                            </div>
                            {#if runDraft.status === "active"}
                                <label>
                                    {t("alarmState")}
                                    <select value={runHostState?.alarmState ?? "none"} onchange={(event) => void runSafely(async () => overrideAlarmState(event.currentTarget.value))}>
                                        <option value="none">{t("noAlarm")}</option>
                                        <option value="passive">{t("passiveAlarm")}</option>
                                        <option value="active">{t("activeAlarm")}</option>
                                    </select>
                                </label>
                            {/if}
                            <h4>{t(runHost?.data.gridId ? "gridSecurityAccounts" : "securityAccounts")}</h4>
                            {#if Object.keys(securityAccounts).length === 0}<p>{t("noAccounts")}</p>{/if}
                            <ul class="matrix-manager__records">
                                {#each Object.entries(securityAccounts) as [accountKey, account]}
                                {@const accountActor = characters.find((candidate) => candidate.id === accountKey)}
                                <li><span>{accountActor?.name ?? accountKey}: <strong>{account}</strong></span></li>
                            {/each}
                            </ul>
                            <h4>{t("activeIc")}</h4>
                            <ul class="matrix-manager__records">
                                {#each runHostState?.activeIcIds ?? [] as icId (icId)}
                                    {@const activeIc = runHost!.data.ic.find((ic) => ic.id === icId)}
                                    <li>
                                        <span>{activeIc?.name ?? icId}</span>
                                        {#if runDraft.status === "active"}<button type="button" onclick={() => void runSafely(async () => overrideIcState(icId, false))}>{t("deactivateIc")}</button>{/if}
                                    </li>
                                {/each}
                            </ul>
                            {#if runDraft.status === "active"}
                                <div class="matrix-manager__grid">
                                    <label>{t("setActiveIc")}<select bind:value={manualIcSelection}><option value="">—</option>{#each runHost!.data.ic as ic}<option value={ic.id}>{ic.name} {ic.rating}</option>{/each}</select></label>
                                    <button type="button" disabled={!manualIcSelection} onclick={() => void runSafely(async () => {
                                        await overrideIcState(manualIcSelection, true);
                                        manualIcSelection = "";
                                    })}>{t("activateIc")}</button>
                                </div>
                            {/if}
                            <h4>{t("pendingReactions")}</h4>
                            <ul class="matrix-manager__records">
                                {#each runHostState?.pendingReactions ?? [] as pending (`${pending.accountKey}:${pending.triggerId}`)}
                                    {@const trigger = runHost!.data.triggers.find((candidate) => candidate.id === pending.triggerId)}
                                    <li>
                                        <span>{pending.accountKey} · {trigger?.threshold} · {trigger?.description}</span>
                                        <button type="button" onclick={() => void runSafely(async () => confirmReaction(pending.accountKey, pending.triggerId))}>{t("confirmReaction")}</button>
                                    </li>
                                {/each}
                            </ul>
                        </section>
                        {#if runDraft.status === "active"}
                            <section class="matrix-manager__section">
                                <h3>{t("logEvent")}</h3>
                                <div class="matrix-manager__grid">
                                    <label>{t("accountKey")}<input bind:value={eventAccountKey} /></label>
                                    <label>{t("userName")}<input bind:value={eventUserName} /></label>
                                    <label>{t("round")}<input bind:value={eventRound} /></label>
                                    <label>{t("action")}<input bind:value={eventAction} /></label>
                                    <label>{t("result")}<input bind:value={eventResult} /></label>
                                    <label>{t("securityImpact")}<input type="number" min="0" bind:value={eventSecurityImpact} /></label>
                                    <label>{t("reaction")}<input bind:value={eventReaction} /></label>
                                    <label>
                                        {t("eventIc")}
                                        <select bind:value={eventIcId}>
                                            <option value="">—</option>
                                            {#each runHost!.data.ic as ic}<option value={ic.id}>{ic.name} {ic.rating}</option>{/each}
                                        </select>
                                    </label>
                                    <label class="wide">{t("gmNote")}<textarea bind:value={eventGmNote}></textarea></label>
                                    <button type="button" onclick={() => void runSafely(logEvent)}>{t("logEvent")}</button>
                                </div>
                            </section>
                        {/if}
                    {/if}

                    <section class="matrix-manager__section">
                        <h3>{t("eventLog")}</h3>
                        {#if runDraft.events.length === 0}<p>{t("noEvents")}</p>{/if}
                        <ol class="matrix-manager__events">
                            {#each [...runDraft.events].sort((left, right) => right.timestamp - left.timestamp) as event (event.id)}
                                <li>
                                    <time>{new Date(event.timestamp).toLocaleString()} {event.round ? `· ${event.round}` : ""}</time>
                                    <strong>{eventHostName(event.hostId)} · {event.userName || "GM"} · {event.matrixAction}</strong>
                                    <span>{event.result} · {t("securityImpact")}: {event.securityImpact} · {alarmsText(event.alarmStateAfter)}</span>
                                    {#if event.reaction}<span>{t("reaction")}: {event.reaction}</span>{/if}
                                    {#if event.icId}<span>{t("eventIc")}: {event.icId}</span>{/if}
                                    {#if event.gmNote}<p>{event.gmNote}</p>{/if}
                                </li>
                            {/each}
                        </ol>
                    </section>
                </section>
            {:else}
                <section class="matrix-manager__content"><p>{t("noRunSelected")}</p></section>
            {/if}
        </div>
    {/if}
</div>

<style>
    .matrix-manager {
        color: var(--color-text-primary, #eee);
        padding: 0.75rem;
        min-height: 100%;
        background: transparent;
    }

    .matrix-manager__tabs,
    .matrix-manager__heading {
        align-items: center;
        display: flex;
        gap: 0.5rem;
        justify-content: space-between;
    }

    .matrix-manager__tabs {
        border-bottom: 1px solid var(--color-border-light-2, #666);
        flex-flow: row nowrap;
        gap: 0.25rem;
        justify-content: flex-start;
        margin-bottom: 0.8rem;
        padding-bottom: 0;
    }

    .matrix-manager__tabs button {
        background: transparent;
        border: 1px solid transparent;
        border-bottom: 0;
        border-radius: 4px 4px 0 0;
        box-shadow: none;
        flex: 0 0 auto;
        height: auto;
        line-height: 1.4;
        margin: 0 0 -1px;
        padding: 0.35rem 1rem;
        width: auto;
    }

    .matrix-manager__tabs button.active {
        background: var(--color-bg-option, #171717);
        border-color: var(--color-border-light-2, #666);
        border-bottom: 1px solid var(--color-bg-option, #171717);
        color: var(--color-text-light-0, #fff);
        font-weight: bold;
    }

    .matrix-manager__tabs button.matrix-manager__refresh {
        border-color: var(--color-border-light-2, #666);
        border-bottom: 1px solid var(--color-border-light-2, #666);
        border-radius: 4px;
        margin: 0 0 0.3rem auto;
        padding: 0.2rem 0.8rem;
    }

    .matrix-manager__layout {
        display: grid;
        gap: 1rem;
        grid-template-columns: minmax(15rem, 0.32fr) minmax(0, 1fr);
        min-height: 35rem;
    }

    .matrix-manager__sidebar,
    .matrix-manager__content,
    .matrix-manager__section {
        min-width: 0;
    }

    .matrix-manager__sidebar {
        border-right: 1px solid var(--color-border-light-2, #666);
        padding-right: 0.8rem;
    }

    .matrix-manager__content {
        padding-right: 0.5rem;
    }

    .matrix-manager__section {
        border-top: 1px solid var(--color-border-light-2, #666);
        margin-top: 1rem;
        padding-top: 0.75rem;
    }

    .matrix-manager__grid,
    .matrix-manager__ratings {
        display: grid;
        gap: 0.65rem;
        grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
        margin: 0.65rem 0;
        align-items: end;
    }

    .matrix-manager__ratings {
        grid-template-columns: repeat(auto-fit, minmax(5.5rem, 1fr));
        align-items: start;
    }

    .matrix-manager__ratings small {
        font-size: 0.7rem;
        overflow-wrap: anywhere;
    }

    .matrix-manager__form {
        grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
    }

    .matrix-manager__form--run,
    .matrix-manager__grid--profile,
    .matrix-manager__form--profile {
        grid-template-columns: minmax(0, 1fr);
    }

    .matrix-manager__host-security {
        display: grid;
        gap: 0.65rem;
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .matrix-manager__form h3,
    .matrix-manager__form button {
        grid-column: 1 / -1;
    }

    .matrix-manager label {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        min-width: 0;
    }

    .matrix-manager label.check {
        align-items: center;
        flex-direction: row;
    }

    .matrix-manager input,
    .matrix-manager select,
    .matrix-manager textarea {
        box-sizing: border-box;
        max-width: 100%;
        width: 100%;
    }

    .matrix-manager textarea {
        min-height: 4rem;
    }

    .matrix-manager .wide {
        grid-column: 1 / -1;
    }

    .matrix-manager__form,
    .matrix-manager fieldset {
        display: grid;
        gap: 0.55rem;
        margin-top: 1rem;
    }

    .matrix-manager__list-item {
        display: flex;
        flex-direction: column;
        height: auto;
        line-height: 1.4;
        margin: 0.25rem 0;
        min-height: 2rem;
        overflow-wrap: anywhere;
        padding: 0.35rem 0.5rem;
        text-align: left;
        white-space: normal;
        width: 100%;
    }

    .matrix-manager__records,
    .matrix-manager__events {
        list-style: none;
        margin: 0.4rem 0;
        padding: 0;
    }

    .matrix-manager__records li,
    .matrix-manager__events li {
        align-items: flex-start;
        border-bottom: 1px solid var(--color-border-light-2, #666);
        display: flex;
        gap: 0.5rem;
        justify-content: space-between;
        padding: 0.45rem 0;
    }

    .matrix-manager__events li {
        flex-direction: column;
    }

    .matrix-manager__events time,
    .matrix-manager small {
        opacity: 0.75;
    }

    .matrix-manager__graph {
        background: var(--color-bg-option, #171717);
        border: 1px solid var(--color-border-light-2, #666);
        margin: 0.5rem 0;
        max-height: 20rem;
        width: 100%;
    }

    .matrix-manager__host-links {
        align-items: center;
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
    }

    .matrix-manager__graph line {
        stroke: var(--color-border-highlight, #61b4c7);
        stroke-width: 2;
    }

    .matrix-manager__graph rect {
        fill: var(--color-bg, #252525);
        stroke: var(--color-border-highlight, #61b4c7);
    }

    .matrix-manager__graph rect.hidden {
        stroke-dasharray: 4 3;
    }

    .matrix-manager__graph text {
        fill: var(--color-text-primary, #eee);
        font-size: 11px;
    }

    @media (max-width: 850px) {
        .matrix-manager__layout {
            grid-template-columns: 1fr;
        }

        .matrix-manager__sidebar {
            border-bottom: 1px solid var(--color-border-light-2, #666);
            border-right: 0;
            padding-bottom: 0.75rem;
        }
    }
</style>
