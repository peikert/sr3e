import type { ProcedureSetup } from "./simpleSetups";
import type { Modifier } from "../engine/types";

export const COMPOSER_KEY = "sr3e:composer";

export type ComposerContext = {
    open: (setup: ProcedureSetup) => void;
};

class ComposerStateImpl {
    isOpen = $state(false);
    selectedPoolKeys = $state<string[]>([]);
    selectedFocusKey = $state<string | null>(null);
    focusAvailable = $state(0);
    focusOptions = $state<{ key: string; label: string; available: number }[]>([]);
    poolAvailableOverrides = $state<Record<string, number> | null>(null);
    // Toggled on/off from outside the composer (e.g. Matrix Program cards in
    // Matrix.svelte) while it's open — merged into RollComposerComponent's
    // TN Modifiers list, since there's no ActiveEffect/gadget path that can
    // reach a TN modifier for these.
    programModifiers = $state<Modifier[]>([]);
}

export type ComposerState = ComposerStateImpl;

const stateMap = new Map<string, ComposerStateImpl>();

export function getComposerState(actorId: string): ComposerStateImpl {
    if (!stateMap.has(actorId)) stateMap.set(actorId, new ComposerStateImpl());
    return stateMap.get(actorId)!;
}

export function clearComposerState(actorId: string): void {
    // Reset in place: other components (DicePools, Matrix) hold a reference
    // to this instance, so deleting it would orphan them from a remounted composer.
    const state = stateMap.get(actorId);
    if (!state) return;
    state.isOpen = false;
    state.selectedPoolKeys = [];
    state.selectedFocusKey = null;
    state.focusAvailable = 0;
    state.focusOptions = [];
    state.poolAvailableOverrides = null;
    state.programModifiers = [];
}

export function toggleComposerProgramModifier(actorId: string, modifier: Modifier): void {
    const state = getComposerState(actorId);
    const exists = state.programModifiers.some(m => m.id === modifier.id);
    state.programModifiers = exists
        ? state.programModifiers.filter(m => m.id !== modifier.id)
        : [...state.programModifiers, modifier];
}

export function composerActorKey(actor: { uuid?: string | null; id?: string | null }): string {
    const key = actor.uuid || actor.id;
    if (!key) throw new Error("SR3E | Cannot open a roll composer without an actor identity.");
    return key;
}

let openWindow: ((setup: ProcedureSetup, actor: Actor) => void) | undefined;

export function registerComposer(openFn: (setup: ProcedureSetup, actor: Actor) => void): void {
    openWindow = openFn;
}

export function openComposer(setup: ProcedureSetup, actor: unknown): void {
    if (!actor || typeof actor !== "object" || !("id" in actor)) {
        throw new Error("SR3E | Cannot open a roll composer without an actor.");
    }
    if (!openWindow) throw new Error("SR3E | Roll composer window has not been registered.");
    openWindow(setup, actor as Actor);
}
