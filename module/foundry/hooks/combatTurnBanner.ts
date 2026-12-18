import { MAX_FREE, MAX_SIMPLE, readActions, spendAction, type ActionKind } from "../../services/combat/actionEconomy";
import { getMovementStatus } from "./combatMovement";

const SOCKET_EVENT = "system.sr3e";
const BANNER_ID = "sr3e-combat-banner";
const STYLE_ID = "sr3e-combat-banner-style";

type BannerCombatant = {
    id: string;
    name: string;
    img?: string;
    isOwner: boolean;
    defeated?: boolean;
    initiative?: number | null;
};

type BannerCombat = {
    id: string;
    started: boolean;
    turn: number | null;
    turns: BannerCombatant[];
    combatant?: BannerCombatant | null;
    nextTurn: () => Promise<unknown>;
};

const CSS = `
#${BANNER_ID} {
    position: fixed; top: 8px; left: 50%; transform: translateX(-50%);
    z-index: 60; display: flex; align-items: center; gap: 6px;
    padding: 6px 10px; background: rgba(15, 15, 20, 0.85);
    border: 1px solid #555; border-radius: 6px; pointer-events: auto;
}
#${BANNER_ID} .sr3e-cb-entry {
    display: flex; flex-direction: column; align-items: center; width: 56px;
    opacity: 0.65; color: #ddd; font-size: 11px;
}
#${BANNER_ID} .sr3e-cb-entry img {
    width: 44px; height: 44px; object-fit: cover; border: 2px solid #444; border-radius: 4px;
}
#${BANNER_ID} .sr3e-cb-entry.defeated { filter: grayscale(1); opacity: 0.35; }
#${BANNER_ID} .sr3e-cb-entry.active { opacity: 1; }
#${BANNER_ID} .sr3e-cb-entry.active img {
    border-color: #ffb400; box-shadow: 0 0 8px #ffb400; transform: scale(1.15);
}
#${BANNER_ID} .sr3e-cb-name {
    max-width: 56px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
#${BANNER_ID} .sr3e-cb-init { font-weight: bold; }
#${BANNER_ID} button { width: auto; margin-left: 6px; white-space: nowrap; line-height: 1.4; }
#${BANNER_ID} .sr3e-cb-actions { display: flex; align-items: center; gap: 4px; margin-left: 8px; color: #ddd; font-size: 11px; }
#${BANNER_ID} .sr3e-cb-actions button { margin-left: 0; padding: 2px 6px; }
#${BANNER_ID} .sr3e-cb-move { padding: 0 4px; opacity: 0.8; }
`;

async function spend(combat: BannerCombat, kind: ActionKind): Promise<void> {
    const combatant = combat.combatant;
    if (!combatant || !canEndTurn(combat)) return;
    await spendAction(combat as any, combatant as any, kind);
}

async function resetActions(combat: BannerCombat): Promise<void> {
    const combatant = combat.combatant;
    if (!combatant || !canEndTurn(combat)) return;
    await (combatant as any).unsetFlag("sr3e", "actions");
}

function isDefeated(c: BannerCombatant): boolean {
    if (c.defeated) return true;
    const health = (c as any).actor?.system?.health;
    return Number(health?.stun?.value ?? 0) >= 10 || Number(health?.physical?.value ?? 0) >= 10;
}

function buildActionPanel(combat: BannerCombat, combatant: BannerCombatant): HTMLElement {
    const t = (k: string) => (game as any).i18n.localize(`sr3e.combat.${k}`);
    const state = readActions(combat as any, combatant as any);
    const freeLeft = MAX_FREE - state.free;
    const simpleLeft = MAX_SIMPLE - state.simple;
    const complexLeft = state.simple === 0 ? 1 : 0;
    const editable = canEndTurn(combat);

    const panel = document.createElement("div");
    panel.className = "sr3e-cb-actions";
    const add = (label: string, left: number, max: number, kind: ActionKind) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sr3e-cb-action";
        button.disabled = !editable || left <= 0;
        button.textContent = `${label} ${left}/${max}`;
        button.addEventListener("click", () => void spend(combat, kind));
        panel.appendChild(button);
    };
    add(t("free"), freeLeft, MAX_FREE, "free");
    add(t("simple"), simpleLeft, MAX_SIMPLE, "simple");
    add(t("complex"), complexLeft, 1, "complex");
    const move = document.createElement("span");
    move.className = "sr3e-cb-move";
    const status = getMovementStatus(combat as any, combatant as any);
    const fmt = (n: number) => String(Math.round(n * 10) / 10);
    move.textContent = `${t("movement")} ${fmt(status.remaining)}/${fmt(status.perPass)} m (${t(status.action)})`;
    panel.appendChild(move);
    if (editable) {
        const reset = document.createElement("button");
        reset.type = "button";
        reset.className = "sr3e-cb-action";
        reset.title = t("resetActions");
        reset.innerHTML = '<i class="fa-solid fa-rotate-left"></i>';
        reset.addEventListener("click", () => void resetActions(combat));
        panel.appendChild(reset);
    }
    return panel;
}

function getActiveCombat(): BannerCombat | null {
    const combat = (game as any).combat as BannerCombat | null | undefined;
    return combat?.started ? combat : null;
}

function canEndTurn(combat: BannerCombat): boolean {
    const current = combat.combatant;
    if (!current) return false;
    return Boolean((game as any).user?.isGM) || current.isOwner;
}

async function endTurn(combat: BannerCombat): Promise<void> {
    if (!canEndTurn(combat)) return;
    if ((game as any).user?.isGM) {
        await combat.nextTurn();
        return;
    }
    (game as any).socket.emit(SOCKET_EVENT, {
        type: "endTurn",
        combatId: combat.id,
        combatantId: combat.combatant?.id
    });
}

function ensureStyle(): void {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
}

function render(): void {
    document.getElementById(BANNER_ID)?.remove();
    const combat = getActiveCombat();
    if (!combat) return;
    ensureStyle();

    const banner = document.createElement("div");
    banner.id = BANNER_ID;
    const activeId = combat.combatant?.id;

    for (const c of combat.turns) {
        const entry = document.createElement("div");
        entry.className = "sr3e-cb-entry";
        if (c.id === activeId) entry.classList.add("active");
        if (isDefeated(c)) entry.classList.add("defeated");
        entry.title = c.name;

        const img = document.createElement("img");
        img.src = c.img || "icons/svg/mystery-man.svg";
        img.alt = c.name;
        const name = document.createElement("span");
        name.className = "sr3e-cb-name";
        name.textContent = c.name;
        const init = document.createElement("span");
        init.className = "sr3e-cb-init";
        init.textContent = c.initiative != null ? String(c.initiative) : "–";

        entry.append(img, name, init);
        banner.appendChild(entry);
    }

    if (combat.combatant) banner.appendChild(buildActionPanel(combat, combat.combatant));

    if (canEndTurn(combat)) {
        const isGM = Boolean((game as any).user?.isGM);
        const button = document.createElement("button");
        button.type = "button";
        const label = (game as any).i18n.localize("sr3e.common.endTurn");
        button.innerHTML = `<i class="fa-solid fa-forward-step"></i> ${label}${isGM ? "" : " (N)"}`;
        button.addEventListener("click", () => void endTurn(combat));
        banner.appendChild(button);
    }

    document.body.appendChild(banner);
}

function isTypingTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el) return false;
    return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

export function registerCombatTurnBannerHook(): void {
    for (const hook of ["updateCombat", "deleteCombat", "createCombat", "updateCombatant", "createCombatant", "deleteCombatant", "combatStart", "combatTurn", "combatRound"]) {
        Hooks.on(hook, () => render());
    }
    Hooks.on("canvasReady", () => render());
    Hooks.on("updateActor", (actor: any, changes: Record<string, any>) => {
        if (!changes?.system?.health) return;
        render();
        const user = (game as any).user;
        if ((game as any).users.activeGM?.id !== user?.id) return;
        // Stun or physical track full (Deadly) takes the combatant out of the fight.
        const defeated = Number(actor.system?.health?.stun?.value ?? 0) >= 10 || Number(actor.system?.health?.physical?.value ?? 0) >= 10;
        for (const combat of (game as any).combats ?? []) {
            for (const c of combat.combatants) {
                if (c.actorId === actor.id && c.defeated !== defeated) void c.update({ defeated });
            }
        }
    });
    Hooks.once("ready", () => {
        render();

        (game as any).socket.on(SOCKET_EVENT, async (payload: any) => {
            if (payload?.type !== "endTurn") return;
            const user = (game as any).user;
            const activeGM = (game as any).users.activeGM;
            if (!user?.isGM || activeGM?.id !== user.id) return;
            const combat = (game as any).combats.get(payload.combatId) as BannerCombat | undefined;
            // Guard against stale requests: only the current combatant's turn can be ended.
            if (!combat?.started || combat.combatant?.id !== payload.combatantId) return;
            await combat.nextTurn();
        });
    });

    document.addEventListener("keydown", event => {
        if (event.key.toLowerCase() !== "n") return;
        if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.repeat) return;
        if (isTypingTarget(event.target)) return;
        const combat = getActiveCombat();
        if (!combat || !canEndTurn(combat)) return;
        event.preventDefault();
        void endTurn(combat);
    });
}
