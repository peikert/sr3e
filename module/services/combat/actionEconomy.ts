import { readCombatPassKey } from "../../foundry/hooks/combatPassKey";

export type ActionKind = "free" | "simple" | "complex";
export type ActionState = { key: string; free: number; simple: number };

export const MAX_FREE = 1;
export const MAX_SIMPLE = 2;

type FlagDoc = {
    getFlag?: (scope: string, key: string) => unknown;
    setFlag?: (scope: string, key: string, value: unknown) => Promise<unknown>;
};
type CombatLike = FlagDoc & { round?: number; started?: boolean; combatant?: (FlagDoc & { actorId?: string | null }) | null };

// Capacity is granted fresh every initiative pass: state stored for another pass is ignored.
function passKey(combat: CombatLike): string {
    return readCombatPassKey(combat).key;
}

export function readActions(combat: CombatLike, combatant: FlagDoc): ActionState {
    const key = passKey(combat);
    const stored = combatant.getFlag?.("sr3e", "actions") as ActionState | undefined;
    return stored?.key === key ? stored : { key, free: 0, simple: 0 };
}

export function canSpend(state: ActionState, kind: ActionKind): boolean {
    if (kind === "free") return state.free < MAX_FREE;
    if (kind === "simple") return state.simple < MAX_SIMPLE;
    // A complex action needs the whole simple-action capacity.
    return state.simple === 0;
}

export async function spendAction(combat: CombatLike, combatant: FlagDoc, kind: ActionKind): Promise<boolean> {
    const state = { ...readActions(combat, combatant) };
    if (!canSpend(state, kind)) return false;
    if (kind === "free") state.free += 1;
    else if (kind === "simple") state.simple += 1;
    else state.simple = MAX_SIMPLE;
    await combatant.setFlag?.("sr3e", "actions", state);
    return true;
}

// Firearm cost by fire mode: SS/SA/energy are simple actions, burst/full-auto are complex.
export function firearmActionKind(mode: string | undefined): ActionKind {
    return mode === "burst" || mode === "fullauto" ? "complex" : "simple";
}

// Charges the action only when the actor is the current combatant of a running combat.
export async function consumeActionForActor(actorId: string, kind: ActionKind): Promise<void> {
    if (typeof game === "undefined") return;
    const combat = (game as any).combat as CombatLike | null | undefined;
    const combatant = combat?.combatant;
    if (!combat?.started || !combatant || combatant.actorId !== actorId) return;
    const ok = await spendAction(combat, combatant, kind);
    if (!ok && typeof ui !== "undefined") {
        ui.notifications?.warn((game as any).i18n.localize("sr3e.combat.noActionsLeft"));
    }
}
