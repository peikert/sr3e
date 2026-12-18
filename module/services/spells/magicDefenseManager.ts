import { serializeByKey } from "../writeQueue";
import {
    availableActorPoolDice,
    availableSorceryDice,
    MAGIC_DEFENSE_FLAG,
    readMagicDefense,
} from "./magicDefenseAccess";
import {
    type MagicDefenseResources,
    type MagicDefenseState,
    validateMagicDefense,
} from "./magicDefense";
import { reservedDefenseDice } from "./magicDefense";
import { isShieldingMetamagic } from "./metamagic";
import { resolveSorceryDefenseDice, resolveSorceryRating } from "./sorcerySkill";

export const SPELL_DEFENSE_STATUS = "spell-defense";
export const SHIELDING_STATUS = "shielding";
export { MAGIC_DEFENSE_FLAG } from "./magicDefenseAccess";

export function registerMagicDefenseStatusEffects(): void {
    if (typeof CONFIG === "undefined") return;
    const statusEffects = [...((CONFIG.statusEffects ?? []) as unknown as Array<Record<string, unknown>>)];
    for (const status of [
        { id: SPELL_DEFENSE_STATUS, name: "Spruchabwehr", img: "icons/svg/shield.svg" },
        { id: SHIELDING_STATUS, name: "Abschirmung", img: "icons/svg/aura.svg" },
    ]) {
        if (!statusEffects.some(existing => existing.id === status.id)) statusEffects.push(status);
    }
    (CONFIG as unknown as { statusEffects: unknown[] }).statusEffects = statusEffects;
}

type DefenseActor = {
    id: string;
    name?: string;
    type?: string;
    system: Record<string, unknown>;
    items?: Iterable<{ type: string; name?: string; system?: Record<string, unknown> }>;
    effects?: Iterable<{ id?: string; statuses?: Set<string> }>;
    getFlag?: (scope: string, key: string) => unknown;
    setFlag?: (scope: string, key: string, value: unknown) => Promise<unknown>;
    deleteEmbeddedDocuments?: (type: string, ids: string[]) => Promise<unknown>;
    toggleStatusEffect?: (id: string, options: { active: boolean }) => Promise<unknown>;
};

type DefenseToken = {
    uuid: string;
    id?: string;
    name?: string;
    disposition?: number;
    actor?: DefenseActor | null;
    object?: { isVisible: boolean } | null;
    document?: DefenseToken & { uuid?: string; toggleStatusEffect?: (id: string, options: { active: boolean }) => Promise<unknown> };
    toggleStatusEffect?: (id: string, options: { active: boolean }) => Promise<unknown>;
};

type SceneLike = {
    tokens?: { contents?: DefenseToken[] };
};

export function sceneDefenseTokens(scene: SceneLike | null | undefined): DefenseToken[] {
    return [...(scene?.tokens?.contents ?? [])].filter(token => !!token.actor?.id);
}

export function selectableDefenseTokens(scene: SceneLike | null | undefined, selfActorId?: string): DefenseToken[] {
    return sceneDefenseTokens(scene).filter(token =>
        token.actor?.type === "character" &&
        (token.actor.id === selfActorId || (
            (token.document?.disposition ?? token.disposition) !== -1 &&
            token.object?.isVisible === true
        ))
    );
}

export function hasShieldingMetamagic(actor: DefenseActor): boolean {
    if ((actor as unknown as { getFlag?: (scope: string, key: string) => unknown }).getFlag?.("sr3e", "hasShielding")) return true;
    for (const item of actor.items ?? []) {
        if (isShieldingMetamagic(item)) return true;
        if (item.type !== "magic" && item.type !== "adeptpower") continue;
        const name = String(item.name ?? "").trim().toLowerCase();
        if (name === "shielding" || name === "abschirmung") return true;
        if (item.type === "magic") {
            const system = item.system as Record<string, unknown> | undefined;
            const metamagics = system?.metamagics;
            if (Array.isArray(metamagics) && metamagics.some(value =>
                String(value).trim().toLowerCase() === "shielding" ||
                String(value).trim().toLowerCase() === "abschirmung")) return true;
        }
    }
    return false;
}

export function magicDefenseResources(actor: DefenseActor): MagicDefenseResources {
    const attributes = (actor.system.attributes as Record<string, { value?: number; total?: number; mod?: number }> | undefined) ?? {};
    const items = [...((actor as unknown as { items?: Iterable<{ type: string; name?: string; system?: Record<string, unknown> }> }).items ?? [])];
    const rawSorcery = resolveSorceryDefenseDice(items);
    const availableSpellPool = availableActorPoolDice(actor, "spell", true);
    const reservedSpellPool = reservedDefenseDice(readMagicDefense(actor)).spellPool;
    const rawSpellPool = availableSpellPool + reservedSpellPool;
    const initiationGrade = Number(attributes.initiationGrade?.total ?? attributes.initiationGrade?.value ?? 0);
    return {
        sorcery: rawSorcery,
        spellPoolAvailable: rawSpellPool,
        initiationGrade,
        hasShielding: hasShieldingMetamagic(actor),
        sorceryRating: resolveSorceryRating(items),
    };
}

export function magicDefenseTotals(actor: DefenseActor): { sorcery: number; spellPool: number } {
    const items = [...((actor as unknown as { items?: Iterable<{ id?: string; type: string; name?: string; system?: Record<string, unknown> }> }).items ?? [])];
    const sorcery = resolveSorceryDefenseDice(items);
    return {
        sorcery: availableSorceryDice(actor, { type: "skill", name: "Hexerei" }, sorcery),
        spellPool: availableActorPoolDice(actor, "spell", true),
    };
}

export function currentMagicDefense(actor: DefenseActor): MagicDefenseState {
    return readMagicDefense(actor);
}

async function setActorDefenseStatus(actor: DefenseActor, statusId: string, active: boolean): Promise<void> {
    const existing = [...(actor.effects ?? [])].filter(effect => effect.statuses?.size === 1 && effect.statuses.has(statusId));
    if (active && existing.length > 1) {
        const duplicates = existing.slice(1).map(effect => effect.id).filter((id): id is string => !!id);
        if (duplicates.length > 0) {
            if (!actor.deleteEmbeddedDocuments) throw new Error("Cannot remove duplicate magic defense status effects");
            await actor.deleteEmbeddedDocuments("ActiveEffect", duplicates);
        }
        return;
    }
    if (active && existing.length === 1) return;
    await actor.toggleStatusEffect?.(statusId, { active });
}

async function syncDefenseStatus(_actor: DefenseActor, _state: MagicDefenseState, scene: SceneLike | null | undefined): Promise<void> {
    await serializeByKey("magic-defense-status-sync", async () => {
        const spellTargets = new Set<string>();
        const shieldingTargets = new Set<string>();
        for (const actor of typeof game !== "undefined" ? game.actors ?? [] : []) {
            const state = readMagicDefense(actor as unknown as DefenseActor);
            for (const uuid of state.spellDefense?.tokenUuids ?? []) spellTargets.add(uuid);
            for (const uuid of state.shielding?.tokenUuids ?? []) shieldingTargets.add(uuid);
        }

        const actorTargets = new Map<string, { actor: DefenseActor; spell: boolean; shielding: boolean }>();
        for (const token of sceneDefenseTokens(scene)) {
            const uuid = String(token.document?.uuid ?? token.uuid ?? "");
            if (!uuid) continue;
            const document = token.document;
            const spellActive = spellTargets.has(uuid);
            const shieldingActive = shieldingTargets.has(uuid);
            if (typeof document?.toggleStatusEffect === "function") {
                await document.toggleStatusEffect(SPELL_DEFENSE_STATUS, { active: spellActive });
                await document.toggleStatusEffect(SHIELDING_STATUS, { active: shieldingActive });
            } else if (typeof token.toggleStatusEffect === "function") {
                await token.toggleStatusEffect(SPELL_DEFENSE_STATUS, { active: spellActive });
                await token.toggleStatusEffect(SHIELDING_STATUS, { active: shieldingActive });
            } else if (token.actor?.toggleStatusEffect) {
                const key = token.actor.id;
                const current = actorTargets.get(key);
                actorTargets.set(key, {
                    actor: token.actor,
                    spell: spellActive || current?.spell === true,
                    shielding: shieldingActive || current?.shielding === true,
                });
            }
        }
        for (const target of actorTargets.values()) {
            await setActorDefenseStatus(target.actor, SPELL_DEFENSE_STATUS, target.spell);
            await setActorDefenseStatus(target.actor, SHIELDING_STATUS, target.shielding);
        }
    });
}

async function saveMagicDefenseDirect(actor: DefenseActor, state: MagicDefenseState): Promise<void> {
    await serializeByKey(`magic-defense:${actor.id}`, async () => {
        validateMagicDefense(state, magicDefenseResources(actor));
        if (!actor.setFlag) throw new Error("Cannot save magic defense on this actor");
        await actor.setFlag("sr3e", MAGIC_DEFENSE_FLAG, state);
        if (isActiveGM()) await syncDefenseStatus(actor, state, typeof canvas !== "undefined" ? canvas.scene as unknown as SceneLike : null);
    });
}

export async function saveMagicDefense(actor: DefenseActor, state: MagicDefenseState): Promise<void> {
    await saveMagicDefenseDirect(actor, state);
    if (!isActiveGM() && typeof game !== "undefined" && !game.users?.activeGM) {
        ui.notifications.warn("Die Verteidigung wurde gespeichert, aber ohne aktive Spielleitung können die Statussymbole nicht synchronisiert werden.");
    }
}

export async function deactivateMagicDefense(actor: DefenseActor, mode: "spellDefense" | "shielding"): Promise<void> {
    await serializeByKey(`magic-defense:${actor.id}`, async () => {
        if (!actor.setFlag) throw new Error("Cannot save magic defense on this actor");
        const state = readMagicDefense(actor);
        const nextState: MagicDefenseState = { ...state, [mode]: null };
        await actor.setFlag("sr3e", MAGIC_DEFENSE_FLAG, nextState);
        if (isActiveGM()) await syncDefenseStatus(actor, nextState, typeof canvas !== "undefined" ? canvas.scene as unknown as SceneLike : null);
    });
}

export async function removeDefenseForDeletedToken(tokenUuid: string): Promise<void> {
    if (typeof game === "undefined") return;
    for (const actor of game.actors ?? []) {
        const defense = readMagicDefense(actor as unknown as DefenseActor);
        let changed = false;
        const remainingSpellTargets = defense.spellDefense?.tokenUuids.filter(uuid => uuid !== tokenUuid);
        const spellDefense = defense.spellDefense?.tokenUuids.includes(tokenUuid)
            ? remainingSpellTargets?.length ? { ...defense.spellDefense, tokenUuids: remainingSpellTargets } : null
            : defense.spellDefense;
        if (spellDefense !== defense.spellDefense) changed = true;
        const remainingShieldTargets = defense.shielding?.tokenUuids.filter(uuid => uuid !== tokenUuid);
        const shielding = defense.shielding?.tokenUuids.includes(tokenUuid)
            ? remainingShieldTargets?.length ? { ...defense.shielding, tokenUuids: remainingShieldTargets } : null
            : defense.shielding;
        if (shielding !== defense.shielding) changed = true;
        if (changed) await saveMagicDefenseDirect(actor as unknown as DefenseActor, { ...defense, spellDefense, shielding });
    }
}

function isActiveGM(): boolean {
    if (typeof game === "undefined") return false;
    const user = game.user as unknown as { id?: string; isGM?: boolean } | undefined;
    if (!user?.isGM) return false;
    return !game.users?.activeGM || game.users.activeGM.id === user.id;
}

export function registerMagicDefenseHooks(): void {
    if (typeof Hooks === "undefined") return;
    Hooks.on("updateActor", (actor: DefenseActor, changes: Record<string, unknown>) => {
        if (!isActiveGM()) return;
        const flags = changes.flags as { sr3e?: Record<string, unknown> } | undefined;
        if (flags?.sr3e?.[MAGIC_DEFENSE_FLAG] === undefined && changes[`flags.sr3e.${MAGIC_DEFENSE_FLAG}`] === undefined) return;
        void syncDefenseStatus(actor, readMagicDefense(actor), typeof canvas !== "undefined" ? canvas.scene as unknown as SceneLike : null)
            .catch(error => {
                console.error("SR3E | Could not synchronize magic defense status", error);
                ui.notifications.error("Status der magischen Verteidigung konnte nicht synchronisiert werden.");
            });
    });
    Hooks.on("deleteToken", (token: DefenseToken) => {
        if (!isActiveGM()) return;
        const uuid = String(token.document?.uuid ?? token.uuid ?? "");
        if (uuid) void removeDefenseForDeletedToken(uuid).catch(error => {
            console.error("SR3E | Could not remove deleted defense target", error);
            ui.notifications.error("Magische Verteidigung für ein gelöschtes Token konnte nicht bereinigt werden.");
        });
    });
}
