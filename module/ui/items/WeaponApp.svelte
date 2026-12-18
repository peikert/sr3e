<script lang="ts">
import { onDestroy, onMount, untrack } from "svelte";
import { localize } from "../../services/utilities";
import Image from "../common-components/Image.svelte";
import ItemSheetComponent from "../common-components/ItemSheetComponent.svelte";
import ItemSheetWrapper from "../common-components/ItemSheetWrapper.svelte";
import LabeledBoolean from "./LabeledBoolean.svelte";
import LabeledDropdown from "./LabeledDropdown.svelte";
import LabeledNumberInput from "./LabeledNumberInput.svelte";
import Commodity from "../common-components/Commodity.svelte";
import Portability from "../common-components/Portability.svelte";
import JournalViewer from "../common-components/JournalViewer.svelte";
import GadgetViewer from "../common-components/GadgetViewer.svelte";
import { baseNumber } from "../../models/common/modifiableNumber";
import { FIREARM_MODE_KEYS, FIRE_MODE_ABBREVIATIONS } from "../../../lang/config/WeaponConfig";

const p = $props<{ item: Item }>();
const item = untrack(() => p.item);
const system = item.system as Record<string, any>;
const firearmModes = new Set<string>(FIREARM_MODE_KEYS);
const fireModeAbbreviations = FIRE_MODE_ABBREVIATIONS;

let name = $state(item.name as string);
let selectedMode = $state((system.mode as string) ?? "");
let fireModes = $state(resolveFireModes(system.fireModes, (system.mode as string) ?? ""));
let skillOptions = $state<{ value: string; label: string }[]>([]);
let modeOptions = $derived.by(() => {
    const options = kvOptions(CONFIG.SR3E.WEAPON_MODES);
    return fireModes.length
        ? options.filter(option => !firearmModes.has(option.value) || fireModes.includes(option.value))
        : options;
});

function kvOptions(map: Record<string, string>) {
    return Object.entries(map).map(([value, token]) => ({ value, label: localize(token) }));
}

function resolveFireModes(configuredModes: unknown, mode: string): string[] {
    const configured = Array.isArray(configuredModes)
        ? configuredModes.filter((value): value is string => typeof value === "string" && firearmModes.has(value))
        : [];
    if (configured.length) return [...configured];
    return firearmModes.has(mode) ? [mode] : [];
}

async function updateWeaponMode(mode: string) {
    selectedMode = mode;
    const update: Record<string, unknown> = { "system.mode": mode };
    if (firearmModes.has(mode) && fireModes.length === 0) {
        fireModes = [mode];
        update["system.fireModes"] = fireModes;
    }
    await item.update(update);
}

async function updateFireMode(mode: string, enabled: boolean) {
    const nextModes = enabled
        ? [...new Set([...fireModes, mode])]
        : fireModes.filter(value => value !== mode);
    if (!nextModes.length) return;

    fireModes = nextModes;
    const update: Record<string, unknown> = { "system.fireModes": nextModes };
    if (!nextModes.includes(selectedMode)) {
        selectedMode = nextModes[0];
        update["system.mode"] = selectedMode;
    }
    await item.update(update);
}

function buildSkillOptions() {
    const parent = (item as any).parent;
    if (!parent) return;

    const result: { value: string; label: string }[] = [];
    const skills = (parent.items as any[]).filter((i: any) => i.type === "skill");

    for (const skill of skills) {
        const baseLabel = skill.name as string;
        result.push({ value: skill.id, label: baseLabel });

        const sys = skill.system as Record<string, any>;
        let specializations: { name: string }[] = [];

        switch (sys.skillType) {
            case "active":    specializations = sys.activeSkill?.specializations ?? [];    break;
            case "knowledge": specializations = sys.knowledgeSkill?.specializations ?? []; break;
            case "language":  specializations = sys.languageSkill?.specializations ?? [];  break;
        }

        specializations.forEach((spec, i) => {
            result.push({ value: `${skill.id}::${i}`, label: `${baseLabel} — ${spec.name}` });
        });
    }

    skillOptions = result;
}

onMount(() => {
    buildSkillOptions();
    const collection = (item as any).parent?.items.collection;
    if (collection) {
        collection.on("update", buildSkillOptions);
        collection.on("create", buildSkillOptions);
        collection.on("delete", buildSkillOptions);
    }
});

onDestroy(() => {
    const collection = (item as any).parent?.items.collection;
    if (collection) {
        collection.off("update", buildSkillOptions);
        collection.off("create", buildSkillOptions);
        collection.off("delete", buildSkillOptions);
    }
});

</script>

<ItemSheetWrapper csslayout="double">
    <ItemSheetComponent>
        <Image entity={item} />
        <div class="large-input-wrapper">
            <div class="large-input-background"></div>
            <input
                class="large"
                name="name"
                type="text"
                value={name}
                onchange={(e) => item.update({ name: (e.target as HTMLInputElement).value })}
            />
        </div>

        <LabeledBoolean
            {item}
            key="isSmartlinked"
            label={localize(CONFIG.SR3E.WEAPON.isSmartlinked)}
            value={system.isSmartlinked ?? false}
            path="system"
        />

        {#if (item as any).parent}
            <LabeledDropdown
                {item}
                key="linkedSkillId"
                label={localize(CONFIG.SR3E.WEAPON.linkedskill)}
                value={system.linkedSkillId ?? ""}
                path="system"
                options={skillOptions}
                disabled={!skillOptions.length}
            />
            <LabeledBoolean
                {item}
                key="isDefaulting"
                label={localize(CONFIG.SR3E.WEAPON.isDefaulting)}
                value={system.isDefaulting ?? false}
                path="system"
            />
        {/if}
    </ItemSheetComponent>

    <ItemSheetComponent>
        <h3>{localize(CONFIG.SR3E.WEAPON.weaponStats)}</h3>
        <div class="stat-grid single-column">
            <LabeledDropdown {item} key="mode" label={localize(CONFIG.SR3E.WEAPON.mode)} value={selectedMode} options={modeOptions} onUpdate={updateWeaponMode} />
            {#if firearmModes.has(selectedMode)}
                <div class="stat-field-card available-fire-modes">
                    <div class="stat-card-background"></div>
                    <div class="title-container">
                        <h4>{localize(CONFIG.SR3E.WEAPON.availableFireModes)}</h4>
                    </div>
                    <div class="fire-mode-options">
                        {#each FIREARM_MODE_KEYS as fireMode}
                            {@const checked = fireModes.includes(fireMode)}
                            <label>
                                <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={checked && fireModes.length === 1}
                                    onchange={(event) => updateFireMode(fireMode, (event.currentTarget as HTMLInputElement).checked)}
                                />
                                {localize(CONFIG.SR3E.WEAPON_MODES[fireMode])} ({fireModeAbbreviations[fireMode]})
                            </label>
                        {/each}
                    </div>
                </div>
            {/if}
            <LabeledDropdown {item} key="damageType"     label={localize(CONFIG.SR3E.WEAPON.damageType)}     value={system.damageType}      path="system" options={kvOptions(CONFIG.SR3E.DAMAGE_TYPES)} />
            <LabeledDropdown {item} key="ammunitionClass" label={localize(CONFIG.SR3E.WEAPON.ammunitionClass)} value={system.ammunitionClass} path="system" options={kvOptions(CONFIG.SR3E.AMMO_CLASSES)} />
            <LabeledDropdown {item} key="reloadMechanism" label={localize(CONFIG.SR3E.WEAPON.reloadMechanism)} value={system.reloadMechanism} path="system" options={kvOptions(CONFIG.SR3E.RELOAD_MECHANISMS)} />
        </div>
        <div class="stat-grid two-column">
            <LabeledNumberInput {item} key="damage.value"     label={localize(CONFIG.SR3E.WEAPON.damage)}             value={baseNumber(system.damage)}     path="system" />
            <LabeledNumberInput {item} key="range.value"      label={localize(CONFIG.SR3E.WEAPON.range)}              value={baseNumber(system.range)}      path="system" />
            <LabeledNumberInput {item} key="recoilComp.value" label={localize(CONFIG.SR3E.WEAPON.recoilCompensation)} value={baseNumber(system.recoilComp)} path="system" />
        </div>
    </ItemSheetComponent>

    <ItemSheetComponent>
        <h3>{localize(CONFIG.SR3E.WEAPON.rangeband)}</h3>
        <div class="stat-grid two-column">
            <LabeledNumberInput {item} key="rangeBand.short.value"   label={localize(CONFIG.SR3E.WEAPON.rangebandshort)}   value={baseNumber(system.rangeBand?.short)}   path="system" />
            <LabeledNumberInput {item} key="rangeBand.medium.value"  label={localize(CONFIG.SR3E.WEAPON.rangebandmedium)}  value={baseNumber(system.rangeBand?.medium)}  path="system" />
            <LabeledNumberInput {item} key="rangeBand.long.value"    label={localize(CONFIG.SR3E.WEAPON.rangebandlong)}    value={baseNumber(system.rangeBand?.long)}    path="system" />
            <LabeledNumberInput {item} key="rangeBand.extreme.value" label={localize(CONFIG.SR3E.WEAPON.rangebandextreme)} value={baseNumber(system.rangeBand?.extreme)} path="system" />
        </div>
    </ItemSheetComponent>

    <ItemSheetComponent>
        <h3>Gadget Attach Slot</h3>
        <GadgetViewer document={item} />
    </ItemSheetComponent>
    <Commodity {item} />
    <Portability {item} />
    <JournalViewer document={item} />
</ItemSheetWrapper>
