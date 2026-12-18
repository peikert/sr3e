import { buildAttributeSetup, buildSkillSetup, type ProcedureSetup } from "../combat/procedures/simpleSetups";
import { openComposer } from "../combat/procedures/composerService.svelte";
import { skillCatalogUuid } from "../skills/skillCatalog";

export const ROLL_REQUEST_ATTRIBUTES = ["body", "quickness", "strength", "charisma", "intelligence", "willpower", "reaction"] as const;

export type RollRequestFlag = {
    kind: "skill" | "attribute";
    // Attribute key, or the skill's catalog uuid.
    key: string;
    // Fallback match for skills without a catalog uuid.
    name: string;
    label: string;
    hidden: boolean;
    // null = open roll without a target number.
    targetNumber: number | null;
    // null = every player character.
    actorIds: string[] | null;
};

type ActorLike = Actor & { id: string; isOwner?: boolean; items: { contents: Item[] } };

type UserLike = { id: string; name: string; isGM: boolean; character?: ActorLike | null };
const getGame = () => game as unknown as { user: UserLike; users: { contents: UserLike[] }; actors: { get(id: string): ActorLike | undefined; contents: ActorLike[] }; i18n: { localize(key: string): string } };
const chatMessageApi = () => ChatMessage as unknown as { create(data: Record<string, unknown>): Promise<unknown> };

const t = (key: string): string => getGame().i18n.localize(`sr3e.GMSCREEN.${key}`);

function escapeHtml(value: string): string {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function actorsById(ids: string[]): ActorLike[] {
    return ids.map((id) => getGame().actors.get(id)).filter((a): a is ActorLike => !!a);
}

export async function postRollRequest(request: RollRequestFlag): Promise<void> {
    const actors = request.actorIds ? actorsById(request.actorIds) : [];
    const targets = request.actorIds
        ? `<div class="sr3e-roll-request__targets">${actors.map((a) => escapeHtml(a.name ?? "")).join(", ")}</div>`
        : "";
    const tn = request.targetNumber == null ? "" : ` (${t("rollRequestTargetNumber")} ${request.targetNumber})`;
    const hidden = request.hidden ? ` <em>(${t("rollRequestHidden")})</em>` : "";
    const content = `<div class="sr3e-roll-request">
        <div class="sr3e-roll-request__title">${t("rollRequestRequested")}: <strong>${escapeHtml(request.label)}</strong>${tn}${hidden}</div>
        ${targets}
        <button type="button" data-roll-request>${t("rollRequestRoll")}</button>
    </div>`;

    // Requests aimed at specific players are only whispered to them (and GMs).
    const whisper = request.actorIds
        ? getGame().users.contents
            .filter((user) => user.isGM || actors.some((a) => (a as unknown as { testUserPermission(u: UserLike, l: string): boolean }).testUserPermission(user, "OWNER")))
            .map((user) => user.id)
        : undefined;

    await chatMessageApi().create({
        content,
        speaker: { alias: getGame().user.name },
        ...(whisper ? { whisper } : {}),
        flags: { sr3e: { rollRequest: request } },
    });
}

function resolveRequestedActors(request: RollRequestFlag): ActorLike[] {
    const user = getGame().user;
    if (request.actorIds) return actorsById(request.actorIds).filter((a) => a.isOwner);
    if (user.isGM) {
        const controlled = ((canvas as unknown as { tokens?: { controlled: Array<{ actor?: ActorLike | null }> } }).tokens?.controlled ?? [])
            .map((token) => token.actor)
            .filter((a): a is ActorLike => !!a);
        return controlled.length > 0 ? controlled : user.character ? [user.character] : [];
    }
    const own = user.character;
    if (own) return [own];
    return getGame().actors.contents.filter((a) => a.type === "character" && a.isOwner);
}

function findSkill(actor: ActorLike, request: RollRequestFlag): Item | undefined {
    const skills = actor.items.contents.filter((item: Item) => item.type === "skill");
    return skills.find((item: Item) => request.key && skillCatalogUuid(item as never) === request.key)
        ?? skills.find((item: Item) => (item.name ?? "").toLocaleLowerCase() === request.name.toLocaleLowerCase());
}

export function buildRequestedSetup(actor: ActorLike, request: RollRequestFlag): ProcedureSetup | null {
    let setup: ProcedureSetup;
    if (request.kind === "attribute") {
        setup = buildAttributeSetup(actor as never, request.key, request.label);
    } else {
        const skill = findSkill(actor, request);
        if (!skill) return null;
        setup = buildSkillSetup(actor as never, skill.id as string, null, skill.name ?? request.label);
    }
    const configured: ProcedureSetup = request.targetNumber == null
        ? { ...setup, openRoll: true, openTest: true }
        : { ...setup, rollState: { ...setup.rollState, targetNumber: request.targetNumber } };
    return request.hidden ? { ...configured, whisperToGM: true } : configured;
}

export function fulfillRollRequest(request: RollRequestFlag): void {
    const actors = resolveRequestedActors(request);
    if (actors.length === 0) {
        ui.notifications.warn(t("rollRequestNoActor"));
        return;
    }
    for (const actor of actors) {
        const setup = buildRequestedSetup(actor, request);
        if (!setup) {
            ui.notifications.warn(`${actor.name} ${t("rollRequestNoSkill")}: ${request.label}`);
            continue;
        }
        openComposer(setup, actor as never);
        const sheet = (actor as unknown as { sheet?: { rendered?: boolean; render?: (force: boolean) => void } }).sheet;
        if (sheet && !sheet.rendered) sheet.render?.(true);
    }
}
