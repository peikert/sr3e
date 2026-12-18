import { applyAttackStaging, applyResistanceStaging, boxesForLevel, computeResistanceTN, splitDamageType, stageStep } from "./damageMath";
import { totalNumber } from "../../models/common/modifiableNumber";
import type { DamageStep, DamageTrack } from "./damageMath";
import { computeEffectiveArmor } from "./armorResolver";
import type { EffectiveArmor } from "./armorResolver";
import type { DamagePacket } from "./damagePacket";
import type { Modifier } from "./modifierList";

export type ResistanceBuild = {
    trackKey: DamageTrack;
    tnBase: number;
    tnMods: Modifier[];
    tn: number;
    // Attack power before armor (plus resist TN adds); armor is applied as a TN modifier.
    powerTN?: number;
    armor: EffectiveArmor;
    stagedStepBeforeResist: DamageStep;
    boxesIfUnresisted: number;
    noEffect?: boolean;
};

export type ResistanceResult = {
    applied: boolean;
    finalStep: DamageStep | null;
    trackKey: DamageTrack;
    boxes: number;
    notes: string[];
};

type Defender = Parameters<typeof computeEffectiveArmor>[0] & { type?: string; system?: Record<string, unknown> };

function isFlechette(packet: DamagePacket): boolean {
    return packet.notes.includes("flechette");
}

function isUnarmored(armor: EffectiveArmor): boolean {
    return armor.ballisticBase === 0 && armor.impactBase === 0;
}

// SR3 "Attacks against vehicles": normal weapons lose half their power and
// one damage level; AV rounds keep both but only face half the armor.
function buildVehicleResistance(defender: Defender, packet: DamagePacket, netAttackSuccesses: number): ResistanceBuild {
    const { step: baseStep, track: trackKey } = splitDamageType(packet.damageType);
    const isAV = packet.notes.includes("av");
    const armorRating = Math.floor(totalNumber(defender.system?.armor, 0));
    const reduction = isAV ? Math.floor(armorRating / 2) : armorRating;
    const power = isAV ? packet.power : Math.floor(packet.power / 2);
    const loweredStep = isAV ? baseStep : stageStep(baseStep, -1);

    const noEffect = loweredStep === null || power <= reduction;
    const step = loweredStep ?? "l";
    const staged = applyAttackStaging(step, netAttackSuccesses, packet.levelDelta ?? 0);
    const armor: EffectiveArmor = { armorType: "ballistic", base: armorRating, effective: reduction, ballisticBase: armorRating, impactBase: 0 };

    return {
        trackKey,
        tnBase: Math.max(2, power - reduction),
        tnMods: [],
        tn: Math.max(2, power - reduction + packet.resistTNAdd),
        powerTN: power + packet.resistTNAdd,
        armor,
        stagedStepBeforeResist: staged,
        boxesIfUnresisted: noEffect ? 0 : boxesForLevel(staged),
        noEffect,
    };
}

export function buildResistance(
    defender: Defender,
    packet: DamagePacket,
    netAttackSuccesses: number,
): ResistanceBuild {
    if (defender.type === "mechanical") return buildVehicleResistance(defender, packet, netAttackSuccesses);

    const { step: baseStep, track: trackKey } = splitDamageType(packet.damageType);
    const stagedStepBeforeResist = applyAttackStaging(baseStep, netAttackSuccesses, packet.levelDelta ?? 0);

    let armor = computeEffectiveArmor(defender, packet);
    const tnMods: Modifier[] = [];
    let flechetteUnarmored = false;

    if (isFlechette(packet)) {
        if (isUnarmored(armor)) {
            flechetteUnarmored = true;
            armor = { ...armor, armorType: "flechette-unarmored", effective: 0 };
            tnMods.push({ name: "flechette-unarmored", value: 0 });
        } else {
            const flechetteEffective = Math.max(armor.ballisticBase, Math.floor(2 * armor.impactBase));
            armor = { ...armor, armorType: "flechette", effective: flechetteEffective };
        }
    }

    let power = packet.power;
    if (packet.notes.includes("hollowPoint")) {
        if (isUnarmored(armor)) power += 2;
        else armor = { ...armor, effective: armor.ballisticBase + armor.impactBase };
    }

    const tnBase = computeResistanceTN(power, armor.effective, packet.resistTNAdd);
    const tn = Math.max(2, tnBase + tnMods.reduce((s, m) => s + m.value, 0));

    const stagedStep = flechetteUnarmored
        ? (applyAttackStaging(stagedStepBeforeResist, 0, 1) ?? stagedStepBeforeResist)
        : stagedStepBeforeResist;

    return {
        trackKey,
        tnBase,
        tnMods,
        tn,
        powerTN: power + packet.resistTNAdd,
        armor,
        stagedStepBeforeResist: stagedStep,
        boxesIfUnresisted: boxesForLevel(stagedStep),
    };
}

export function resolveResistance(build: ResistanceBuild, bodySuccesses: number): ResistanceResult {
    if (build.noEffect) return { applied: false, finalStep: null, trackKey: build.trackKey, boxes: 0, notes: ["no-effect"] };
    const finalStep = applyResistanceStaging(build.stagedStepBeforeResist, bodySuccesses);
    const notes: string[] = [];
    if (build.armor.armorType === "flechette-unarmored") notes.push("flechette-unarmored");
    if (build.armor.armorType === "flechette") notes.push("flechette");

    return {
        applied: finalStep !== null,
        finalStep,
        trackKey: build.trackKey,
        boxes: finalStep !== null ? boxesForLevel(finalStep) : 0,
        notes,
    };
}
