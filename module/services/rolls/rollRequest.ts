import { buildAttributeSetup, buildSkillSetup, type ProcedureSetup } from "../combat/procedures/simpleSetups";
import { skillCatalogUuid, type SkillCategory } from "../skills/skillCatalog";
import { openComposer } from "../combat/procedures/composerService.svelte";

export const ROLL_REQUEST_ATTRIBUTES = ["body", "quickness", "strength", "charisma", "intelligence", "willpower", "reaction"] as const;

export type RollRequestFlag = {
    kind: "skill" | "attribute";
    // Attribute key, or the skill's catalog uuid.
    key: string;
    // Fallback match for skills without a catalog uuid.
    name: string;
    label: string;
    skillType?: SkillCategory;
    linkedAttribute?: string;
    specialization?: string;
    hidden: boolean;
    // null = open roll without a target number.
    targetNumber: number | null;
    // null = every player character.
    actorIds: string[] | null;
    tokenRef?: { sceneId: string; tokenId: string };
};

type ActorLike = Actor & { id: string; isOwner?: boolean; items: { contents: Item[] } };

type UserLike = { id: string; name: string; isGM: boolean; active?: boolean; character?: ActorLike | null };
type TokenLike = { id: string; name: string; actorId: string | null; actor: ActorLike | null };
const getGame = () => game as unknown as {
    user: UserLike;
    users: { contents: UserLike[] };
    actors: { get(id: string): ActorLike | undefined };
    scenes: { get(id: string): { tokens: { get(id: string): TokenLike | undefined } } | undefined };
    i18n: { localize(key: string): string };
};
const chatMessageApi = () => ChatMessage as unknown as { create(data: Record<string, unknown>): Promise<unknown> };

const t = (key: string): string => getGame().i18n.localize(`sr3e.GMSCREEN.${key}`);

function escapeHtml(value: string): string {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function actorsById(ids: string[]): ActorLike[] {
    return ids.map((id) => getGame().actors.get(id)).filter((a): a is ActorLike => !!a);
}

function requestedToken(ref: NonNullable<RollRequestFlag["tokenRef"]>): TokenLike | undefined {
    return getGame().scenes.get(ref.sceneId)?.tokens.get(ref.tokenId);
}

export function getAssignedPlayerCharacters(): Actor[] {
    const characters = new Map<string, ActorLike>();
    for (const user of getGame().users.contents) {
        const actor = user.character;
        if (!user.isGM && actor?.type === "character" && actor.id) characters.set(actor.id, actor);
    }
    return [...characters.values()];
}

export async function postRollRequest(request: RollRequestFlag): Promise<void> {
    const token = request.tokenRef ? requestedToken(request.tokenRef) : undefined;
    if (request.tokenRef && !token?.actor) {
        ui.notifications.warn(t("rollRequestNoActor"));
        return;
    }
    const actors = request.actorIds ? actorsById(request.actorIds) : [];
    const targets = token
        ? `<div class="sr3e-roll-request__targets">${escapeHtml(token.name)}</div>`
        : request.actorIds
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
    const whisper = token
        ? getGame().users.contents
            .filter((user) => user.isGM || (user.active && user.character?.id === token.actorId
                && token.actor!.testUserPermission(user as never, "OWNER")))
            .map((user) => user.id)
        : request.actorIds
        ? getGame().users.contents
            .filter((user) => user.isGM || actors.some((a) =>
                a.id === user.character?.id && a.testUserPermission(user as never, "OWNER")))
            .map((user) => user.id)
        : undefined;

    await chatMessageApi().create({
        content,
        speaker: { alias: getGame().user.name },
        ...(whisper ? { whisper } : {}),
        flags: { sr3e: { rollRequest: request } },
    });
}

export async function postControlledTokenRollRequests(request: RollRequestFlag): Promise<void> {
    if (!getGame().user.isGM) throw new Error("SR3E | Only a GM can request rolls for controlled tokens.");
    const sceneId = canvas?.scene?.id;
    const controlled = (canvas as unknown as {
        tokens?: { controlled: Array<{ document: { id: string | null }; actor: ActorLike | null }> };
    }).tokens?.controlled ?? [];
    if (!sceneId || controlled.length === 0) {
        ui.notifications.warn(t("rollRequestNoTokens"));
        return;
    }
    const tokens = controlled.filter((token) => token.document.id && token.actor?.type === "character");
    if (tokens.length !== controlled.length) ui.notifications.warn(t("rollRequestInvalidTokens"));
    for (const token of tokens) {
        await postRollRequest({
            ...request,
            actorIds: null,
            tokenRef: { sceneId, tokenId: token.document.id! },
        });
    }
}

function resolveRequestedActors(request: RollRequestFlag): ActorLike[] {
    const user = getGame().user;
    if (request.tokenRef) {
        const token = requestedToken(request.tokenRef);
        const actor = token?.actor;
        return token && actor?.isOwner && (user.isGM || user.character?.id === token.actorId) ? [actor] : [];
    }
    if (request.actorIds) return actorsById(request.actorIds).filter((a) =>
        a.isOwner && (user.isGM || a.id === user.character?.id));
    if (user.isGM) {
        const assignedIds = new Set(getAssignedPlayerCharacters().map((actor) => actor.id));
        const controlled = ((canvas as unknown as { tokens?: { controlled: Array<{ actor?: ActorLike | null }> } }).tokens?.controlled ?? [])
            .map((token) => token.actor)
            .filter((a): a is ActorLike => !!a && assignedIds.has(a.id));
        if (controlled.length > 0) return [...new Map(controlled.map((actor) => [actor.id, actor])).values()];
        return user.character && assignedIds.has(user.character.id) ? [user.character] : [];
    }
    const own = user.character;
    return own?.type === "character" && own.isOwner ? [own] : [];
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
        if (!skill) {
            if (request.skillType !== "active" || !request.linkedAttribute) return null;
            const title = request.label || request.name;
            setup = {
                kind: "skill",
                title,
                rollState: { dice: 0, poolDice: 0, karmaDice: 0, targetNumber: 4, modifiers: [] },
                lockPriority: "simple",
                selfPublish: true,
                defaultingAttributeKey: request.linkedAttribute,
                defaultingExcludeSkillId: null,
                defaultingRequired: true,
                defenseHint: null,
                exportFn: () => ({
                    familyKey: "skill",
                    weaponId: null,
                    weaponName: title,
                    plan: null,
                    damage: null,
                    tnBase: 4,
                    tnMods: [],
                    next: { kind: "none", ui: {}, args: {} },
                }),
                commitFn: async () => {},
            };
        } else {
            const specialization = request.specialization?.trim();
            const system = skill.system as Record<string, any>;
            const skillType = system.skillType ?? request.skillType ?? "active";
            const skillData = system[`${skillType}Skill`];
            const specializationIndex = specialization
                ? (skillData?.specializations as Array<{ name?: string }> | undefined)
                    ?.findIndex((entry) => entry.name?.trim().toLocaleLowerCase() === specialization.toLocaleLowerCase()) ?? -1
                : -1;
            const title = `${skill.name ?? request.name}${specialization ? ` (${specialization})` : ""}`;
            if (specialization && specializationIndex < 0) {
                if (skillType !== "active" || !skillData?.linkedAttribute) return null;
                setup = {
                    ...buildSkillSetup(actor as never, skill.id as string, null, title),
                    defaultingAttributeKey: skillData.linkedAttribute,
                    defaultingExcludeSkillId: null,
                    defaultingRequired: true,
                };
            } else {
                setup = buildSkillSetup(
                    actor as never,
                    skill.id as string,
                    specializationIndex >= 0 ? specializationIndex : null,
                    title,
                );
            }
        }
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
        openComposer(setup, actor);
    }
}
