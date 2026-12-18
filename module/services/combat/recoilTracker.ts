import { totalNumber } from "../../models/common/modifiableNumber";
import { isCombatActive } from "./combatState";
import type { Modifier } from "./modifierList";

type PhaseKey = string; // "${round}:${pass}:${actorId}"
type OOCEntry = { shots: number; recoil: number; timestamp: number };

const phaseMap = new Map<PhaseKey, number>();
const phaseRecoilMap = new Map<PhaseKey, number>();
const phaseTargetMap = new Map<PhaseKey, Set<string>>();
const oocTargets = new Map<string, Set<string>>();
const oocMap = new Map<string, OOCEntry[]>();

const OOC_WINDOW_MS = 3000;

type FireMode = "manual" | "semiauto" | "burst" | "fullauto" | "energy";
type WeaponCategory = "heavy" | "shotgun" | "mounted" | "standard";

type WeaponSystem = {
    mode?: string;
    category?: WeaponCategory;
    recoilComp?: unknown;
};

type CombatData = { round?: number; pass?: number };

function activeCombat(): CombatData | null {
    if (!isCombatActive()) return null;
    const c = game.combat as unknown as CombatData | null | undefined;
    return c ?? null;
}

function currentPhaseKey(actorId: string): PhaseKey {
    const c = activeCombat();
    if (!c) return `ooc:${actorId}`;
    return `${c.round ?? 0}:${c.pass ?? 0}:${actorId}`;
}

export function inCombat(): boolean {
    return activeCombat() !== null;
}

export function getPhaseShots(actorId: string): number {
    return phaseMap.get(currentPhaseKey(actorId)) ?? 0;
}

export function getPhaseRecoil(actorId: string): number {
    return phaseRecoilMap.get(currentPhaseKey(actorId)) ?? 0;
}

// `recoil` is the raw (pre-compensation) recoil the shots caused; it defaults
// to one point per round.
export function bumpPhaseShots(actorId: string, count = 1, recoil = count): void {
    const key = currentPhaseKey(actorId);
    phaseMap.set(key, (phaseMap.get(key) ?? 0) + count);
    phaseRecoilMap.set(key, (phaseRecoilMap.get(key) ?? 0) + recoil);
}

function liveOOCEntries(actorId: string): OOCEntry[] {
    const now = Date.now();
    const entries = (oocMap.get(actorId) ?? []).filter(e => now - e.timestamp < OOC_WINDOW_MS);
    oocMap.set(actorId, entries);
    return entries;
}

export function getOOCShots(actorId: string): number {
    return liveOOCEntries(actorId).reduce((s, e) => s + e.shots, 0);
}

export function getOOCRecoil(actorId: string): number {
    return liveOOCEntries(actorId).reduce((s, e) => s + e.recoil, 0);
}

export function bumpOOCShots(actorId: string, count = 1, recoil = count): void {
    const entries = oocMap.get(actorId) ?? [];
    entries.push({ shots: count, recoil, timestamp: Date.now() });
    oocMap.set(actorId, entries);
}

export function getTargetsThisPhase(actorId: string): string[] {
    if (!inCombat()) return [...(oocTargets.get(actorId) ?? [])];
    return [...(phaseTargetMap.get(currentPhaseKey(actorId)) ?? [])];
}

export function noteTarget(actorId: string, targetId: string | null | undefined): void {
    if (!targetId) return;
    if (!inCombat()) {
        const set = oocTargets.get(actorId) ?? new Set<string>();
        set.add(targetId);
        oocTargets.set(actorId, set);
        return;
    }
    const key = currentPhaseKey(actorId);
    const set = phaseTargetMap.get(key) ?? new Set<string>();
    set.add(targetId);
    phaseTargetMap.set(key, set);
}

export function resetRecoil(actorId: string): void {
    const key = currentPhaseKey(actorId);
    phaseMap.delete(key);
    phaseRecoilMap.delete(key);
    phaseTargetMap.delete(key);
    oocMap.delete(actorId);
    oocTargets.delete(actorId);
}

export function resetAllRecoil(actorId: string): void {
    for (const map of [phaseMap, phaseRecoilMap, phaseTargetMap] as Map<string, unknown>[]) {
        for (const key of map.keys()) {
            if (key.endsWith(`:${actorId}`)) map.delete(key);
        }
    }
    oocMap.delete(actorId);
    oocTargets.delete(actorId);
}

function recoilMultiplier(weapon: { system: Record<string, unknown> }, fireMode: FireMode): number {
    const ws = weapon.system as WeaponSystem;
    if (ws.category === "mounted") return 0.5;
    if (ws.category === "heavy") return 2;
    if (ws.category === "shotgun" && fireMode === "burst") return 2;
    return 1;
}

// Raw recoil a single attack adds on top of what earlier shots already caused.
// A burst of one round counts as a single shot.
export function shotRecoilPoints(mode: FireMode, rounds: number, priorShots: number): number {
    switch (mode) {
        case "semiauto":
            return priorShots >= 1 ? 1 : 0;
        case "burst":
            if (rounds >= 3) return 2;
            if (rounds === 2) return 1;
            return priorShots >= 1 ? 1 : 0;
        case "fullauto":
            return rounds;
        default:
            return 0;
    }
}

export function priorShotsFired(actorId: string): number {
    return inCombat() ? getPhaseShots(actorId) : getOOCShots(actorId);
}

export function ownRecoilPoints(actorId: string, weapon: { system: Record<string, unknown> }, rounds: number): number {
    const mode = ((weapon.system as WeaponSystem).mode ?? "manual") as FireMode;
    return shotRecoilPoints(mode, rounds, priorShotsFired(actorId));
}

// Firing at a further target within the same phase raises the TN by 2 per
// target already engaged (burst and full-auto only).
export function multiTargetModifier(
    actorId: string,
    weapon: { system: Record<string, unknown> },
    targetId: string | null | undefined,
): Modifier | null {
    const mode = (weapon.system as WeaponSystem).mode;
    if (mode !== "burst" && mode !== "fullauto") return null;
    if (!targetId) return null;
    const others = getTargetsThisPhase(actorId).filter(id => id !== targetId).length;
    if (others === 0) return null;
    return { id: "multi-target", name: "multiple targets", value: others * 2 };
}

export function recoilModifier(
    actorId: string,
    weapon: { system: Record<string, unknown> },
    declaredRounds: number,
): Modifier | null {
    const ws = weapon.system as WeaponSystem;
    const mode = (ws.mode ?? "manual") as FireMode;
    const priorRecoil = inCombat() ? getPhaseRecoil(actorId) : getOOCRecoil(actorId);
    const mult = recoilMultiplier(weapon, mode);

    const rawPenalty = priorRecoil + ownRecoilPoints(actorId, weapon, declaredRounds);

    const penalty = Math.max(0, Math.floor(rawPenalty * mult) - totalNumber(ws.recoilComp, 0));
    if (penalty === 0) return null;
    return { name: "recoil", value: penalty };
}
