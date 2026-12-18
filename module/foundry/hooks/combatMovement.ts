import { readCombatPassKey } from "./combatPassKey";

const FLAG = "movementUsed";
const EPSILON = 0.01;

type MoveState = { key: string; used: number };

type CombatantLike = {
    id: string;
    actor?: { system?: Record<string, any> } | null;
    token?: { id?: string; movementAction?: string } | null;
    initiative?: number | null;
    getFlag?: (scope: string, key: string) => unknown;
    setFlag?: (scope: string, key: string, value: unknown) => Promise<unknown>;
};

type CombatLike = { started?: boolean; round?: number; combatants: Iterable<CombatantLike> & { find?: (fn: (c: CombatantLike) => boolean) => CombatantLike | undefined } };

export type MovementStatus = { action: string; perPass: number; remaining: number };

function activeCombat(): CombatLike | null {
    const combat = (game as any).combat as CombatLike | null | undefined;
    return combat?.started ? combat : null;
}

function findCombatant(combat: CombatLike, tokenId: string | undefined): CombatantLike | null {
    if (!tokenId) return null;
    for (const c of combat.combatants) if (c.token?.id === tokenId) return c;
    return null;
}

function statValue(stat: { value?: number; mod?: number } | undefined): number {
    return Number(stat?.value ?? 0) + Number(stat?.mod ?? 0);
}

// Per-pass distance: the round's walk/run rate divided by the passes this combatant acts in.
// Passes already played (pass - 1) plus passes still ahead (initiative / 10, rounded up).
function perPassDistance(combat: CombatLike, combatant: CombatantLike, action: string): number {
    const movement = combatant.actor?.system?.movement;
    const rate = action === "run" ? statValue(movement?.running) : statValue(movement?.walking);
    const pass = readCombatPassKey(combat as never).pass;
    const remainingPasses = Math.max(1, Math.ceil(Math.max(0, Number(combatant.initiative ?? 0)) / 10));
    return rate / Math.max(1, pass - 1 + remainingPasses);
}

function readUsed(combat: CombatLike, combatant: CombatantLike): number {
    const stored = combatant.getFlag?.("sr3e", FLAG) as MoveState | undefined;
    return stored?.key === readCombatPassKey(combat as never).key ? stored.used : 0;
}

export function getMovementStatus(combat: CombatLike, combatant: CombatantLike): MovementStatus {
    const action = combatant.token?.movementAction === "run" ? "run" : "walk";
    const perPass = perPassDistance(combat, combatant, action);
    return { action, perPass, remaining: Math.max(0, perPass * (1 - readUsed(combat, combatant))) };
}

// Distance (scene units) a token may still cover this pass with the given action; null outside combat.
export function getTokenAllowance(tokenId: string | undefined, action: string): number | null {
    const combat = activeCombat();
    if (!combat || isTeleport(action)) return null;
    const combatant = findCombatant(combat, tokenId);
    if (!combatant) return null;
    const perPass = perPassDistance(combat, combatant, action === "run" ? "run" : "walk");
    return Math.max(0, perPass * (1 - readUsed(combat, combatant)));
}

function isTeleport(action: string | undefined): boolean {
    return Boolean(action && (CONFIG as any).Token.movement.actions[action]?.teleport);
}

function moveAction(token: any, movement: any): string {
    const waypoints = movement?.passed?.waypoints ?? [];
    return waypoints.at(-1)?.action ?? token.movementAction ?? "walk";
}

const RED = 0xff2a2a;

// Colors the part of a dragged path red that lies beyond the token's remaining movement this pass.
function createRulerClass(): any {
    const Base = (foundry as any).canvas.placeables.tokens.TokenRuler;
    return class SR3ETokenRuler extends Base {
        _preparePath(path: any[]) {
            super._preparePath(path);
            const action = this.token.document.movementAction ?? "walk";
            const allowance = getTokenAllowance(this.token.document.id, action);
            let base = 0;
            for (const wp of path) if (wp.stage === "passed") base = wp.measurement?.distance ?? base;
            let splitDone = false;
            for (const wp of path) {
                const cumulative = (wp.measurement?.distance ?? 0) - base;
                const wpAllowance = getTokenAllowance(this.token.document.id, wp.action ?? action) ?? allowance;
                wp.sr3eOver = wp.stage !== "passed" && wpAllowance !== null && cumulative > wpAllowance + EPSILON;
                // Render the first over-limit waypoint so the red segment starts exactly at the limit.
                wp.sr3eSplit = wp.sr3eOver && !splitDone;
                if (wp.sr3eOver) splitDone = true;
            }
        }

        _shouldRenderWaypoint(wp: any) {
            return super._shouldRenderWaypoint(wp) || Boolean(wp.sr3eSplit);
        }

        _getSegmentStyle(wp: any) {
            const style = super._getSegmentStyle(wp);
            return wp.sr3eOver && style.width > 0 ? { ...style, color: RED } : style;
        }

        _getGridHighlightStyle(wp: any, offset: unknown) {
            const style = super._getGridHighlightStyle(wp, offset);
            return wp.sr3eOver && (style.alpha ?? 0) > 0 ? { ...style, color: RED } : style;
        }
    } as never;
}

export function registerCombatMovementHooks(): void {
    // Foundry ships no "run" action; it is the combat default in SR3.
    (CONFIG as any).Token.movement.actions.run = {
        label: "sr3e.combat.run",
        icon: "fa-solid fa-person-running",
        img: "systems/sr3e/textures/run.svg",
        order: 0.5,
        terrainAction: "walk",
    };
    (CONFIG as any).Token.rulerClass = createRulerClass();

    // Tokens without an explicit choice default to running while their combat is active.
    const TokenDoc = (CONFIG as any).Token.documentClass;
    const inferred = TokenDoc.prototype._inferMovementAction;
    TokenDoc.prototype._inferMovementAction = function () {
        const combat = activeCombat();
        if (combat && findCombatant(combat, this.id)) return "run";
        return inferred.call(this);
    };

    Hooks.on("preMoveToken", (token: any, movement: any) => {
        const combat = activeCombat();
        if (!combat) return true;
        const action = moveAction(token, movement);
        if (isTeleport(action)) return true;
        const combatant = findCombatant(combat, token.id);
        if (!combatant) return true;

        const distance = Number(movement?.passed?.distance ?? 0);
        if (distance <= 0) return true;
        const perPass = perPassDistance(combat, combatant, action === "run" ? "run" : "walk");
        const fraction = perPass > 0 ? distance / perPass : Infinity;
        if (readUsed(combat, combatant) + fraction > 1 + EPSILON) {
            ui.notifications?.warn((game as any).i18n.localize("sr3e.combat.movementExceeded"));
            return false;
        }
        return true;
    });

    Hooks.on("moveToken", async (token: any, movement: any, _operation: unknown, user: any) => {
        if (user?.id !== (game as any).user?.id) return;
        const combat = activeCombat();
        if (!combat) return;
        const action = moveAction(token, movement);
        if (isTeleport(action)) return;
        const combatant = findCombatant(combat, token.id);
        if (!combatant) return;
        const distance = Number(movement?.passed?.distance ?? 0);
        if (distance <= 0) return;
        const perPass = perPassDistance(combat, combatant, action === "run" ? "run" : "walk");
        if (perPass <= 0) return;
        const used = readUsed(combat, combatant) + distance / perPass;
        await combatant.setFlag?.("sr3e", FLAG, { key: readCombatPassKey(combat as never).key, used });
    });

    const isActiveGM = () => (game as any).user?.isGM && (game as any).users.activeGM?.id === (game as any).user.id;
    const setActions = (combat: CombatLike, movementAction: string) => {
        for (const c of combat.combatants) void (c.token as any)?.update?.({ movementAction });
    };

    Hooks.on("updateCombat", (combat: CombatLike, changed: Record<string, unknown>) => {
        // Combat.started is derived from round > 0, so the start shows up as round 0 -> 1.
        if (changed.round === 1 && combat.round === 1 && isActiveGM()) setActions(combat, "run");
    });
    Hooks.on("createCombatant", (combatant: any) => {
        if (combatant.parent?.started && isActiveGM()) void combatant.token?.update?.({ movementAction: "run" });
    });
    Hooks.on("deleteCombat", (combat: CombatLike) => {
        if (isActiveGM()) setActions(combat, "walk");
    });
}
