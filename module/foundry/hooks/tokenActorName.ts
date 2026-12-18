type SyntheticActor = Actor & {
    isToken?: boolean;
    token?: { id?: string; update(changes: { name: string }): Promise<unknown> } | null;
};

type TokenCollection = {
    get(id: string): { refresh(): void } | null | undefined;
};

export async function updateActorDisplayName(actor: Actor, name: string): Promise<void> {
    const syntheticActor = actor as SyntheticActor;
    if (syntheticActor.isToken) {
        if (!syntheticActor.token) throw new Error("Cannot rename a synthetic actor without its token document.");
        await actor.update({ name }, { render: false });
        await syntheticActor.token.update({ name });
        return;
    }

    await actor.update({ name }, { render: false });
}

export function refreshTokenNameplate(
    token: { id?: string | null },
    changes: Record<string, unknown>,
    tokens?: TokenCollection | null,
): void {
    if (!("name" in changes) || !token.id) return;
    tokens?.get(token.id)?.refresh();
}

export function registerTokenNameRefreshHook(): void {
    Hooks.on("updateToken", (token: TokenDocument.Implementation, changes: Record<string, unknown>) => {
        refreshTokenNameplate({ id: token.id }, changes, canvas.tokens);
    });
}
