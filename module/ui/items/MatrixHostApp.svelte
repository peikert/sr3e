<script lang="ts">
import { untrack } from "svelte";
import { localize } from "../../services/utilities";
import Image from "../common-components/Image.svelte";
import ItemSheetComponent from "../common-components/ItemSheetComponent.svelte";
import ItemSheetWrapper from "../common-components/ItemSheetWrapper.svelte";
import LabeledNumberInput from "./LabeledNumberInput.svelte";
import { createMatrixHost, cloneMatrixData } from "../../services/matrix/matrixData";
import { replaceMatrixHostUpdate } from "../../services/matrix/matrixStorage";
import { recalculateAutomaticRatings } from "../../services/matrix/matrixRules";
import { MATRIX_SUBSYSTEMS, type MatrixHost, type MatrixEntryClass, type MatrixSecurityCode } from "../../services/matrix/matrixTypes";
import { MatrixHostManagerApp } from "../../sheets/MatrixHostManagerApp";

const p = $props<{ item: Item }>();
const item = untrack(() => p.item);
const isGM = (game.user as unknown as { isGM?: boolean } | null)?.isGM ?? false;
const t = (key: string) => localize(`sr3e.matrixHostManager.${key}`);

// A host created from the Items directory has no data yet: initialise it.
async function ensureHost(): Promise<MatrixHost | null> {
    const existing = (item.system as { host?: MatrixHost }).host;
    if (existing && Object.keys(existing).length > 0) return cloneMatrixData(existing);
    if (!isGM) return null;
    const created = createMatrixHost(foundry.utils.randomID(), item.name as string, "average", "green");
    await item.update(replaceMatrixHostUpdate(created));
    return cloneMatrixData(created);
}

let host = $state<MatrixHost | null>(null);
$effect(() => {
    void ensureHost().then((value) => { host = value; });
});

async function save(): Promise<void> {
    if (!host || !isGM) return;
    host.updatedAt = Date.now();
    await item.update({ name: host.name, ...replaceMatrixHostUpdate($state.snapshot(host) as MatrixHost) });
}

function setEntryClass(value: string): void {
    if (!host) return;
    host.entryClass = value as MatrixEntryClass;
    host.ratings = recalculateAutomaticRatings(host.entryClass, host.ratings);
    void save();
}

function setSecurityCode(value: string): void {
    if (!host) return;
    host.securityCode = value as MatrixSecurityCode;
    void save();
}

function setRating(rated: { value: number; source: "rolled" | "manual"; formula: string }, value: number): void {
    rated.value = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
    rated.source = "manual";
    rated.formula = "Manual";
    void save();
}

function rollAgain(): void {
    if (!host) return;
    host.ratings = recalculateAutomaticRatings(host.entryClass, host.ratings);
    void save();
}
</script>

<ItemSheetWrapper csslayout="double">
    {#if host}
        <ItemSheetComponent>
            <Image entity={item} />
            <div class="large-input-wrapper">
                <div class="large-input-background"></div>
                <input class="large" name="name" type="text" bind:value={host.name} disabled={!isGM} onchange={() => void save()} />
            </div>
            <div class="stat-grid two-column">
                <label class="stat-card">{t("entryClass")}
                    <select value={host.entryClass} disabled={!isGM} onchange={(e) => setEntryClass(e.currentTarget.value)}>
                        {#each ["easy", "average", "difficult"] as option}<option value={option}>{t(option)}</option>{/each}
                    </select>
                </label>
                <label class="stat-card">{t("securityCode")}
                    <select value={host.securityCode} disabled={!isGM} onchange={(e) => setSecurityCode(e.currentTarget.value)}>
                        {#each ["blue", "green", "orange", "red"] as option}<option value={option}>{t(option)}</option>{/each}
                    </select>
                </label>
            </div>
        </ItemSheetComponent>

        <ItemSheetComponent title={t("ratings")}>
            <div class="stat-grid two-column">
                <LabeledNumberInput key="value" label={t("securityValue")} value={host.ratings.securityValue.value} disabled={!isGM} onUpdate={(v) => host && setRating(host.ratings.securityValue, v)} />
                {#each MATRIX_SUBSYSTEMS as subsystem}
                    <LabeledNumberInput key="value" label={t(subsystem)} value={host.ratings.subsystems[subsystem].value} disabled={!isGM} onUpdate={(v) => host && setRating(host.ratings.subsystems[subsystem], v)} />
                {/each}
            </div>
            {#if isGM}
                <button type="button" onclick={rollAgain}>{t("rollRatings")}</button>
            {/if}
        </ItemSheetComponent>

        {#if isGM}
            <ItemSheetComponent title={t("description")}>
                <label>{t("operator")}<input bind:value={host.operator} onchange={() => void save()} /></label>
                <label>{t("location")}<input bind:value={host.location} onchange={() => void save()} /></label>
                <label>{t("purpose")}<input bind:value={host.purpose} onchange={() => void save()} /></label>
                <label>{t("description")}<textarea bind:value={host.description} onchange={() => void save()}></textarea></label>
                <label>{t("gmNotes")}<textarea bind:value={host.gmNotes} onchange={() => void save()}></textarea></label>
            </ItemSheetComponent>

            <ItemSheetComponent title={t("ic")}>
                <p>{host.ic.length} · {t("ic")} / {host.triggers.length} · {t("triggers")} / {host.networkNodes.length} · {t("network")}</p>
                <button type="button" onclick={() => MatrixHostManagerApp.open()}>{t("title")}</button>
            </ItemSheetComponent>
        {/if}
    {/if}
</ItemSheetWrapper>
