type TokenResourceActor = {
    type?: string;
    system?: {
        karma?: {
            karmaPool?: { value?: number };
            karmaPoolCeiling?: number;
        };
        health?: {
            stun?: { value?: number };
            physical?: { value?: number };
        };
    };
};

export type TokenResourceBar = {
    value: number;
    max: number;
    color: number;
};

const TRACK_MAX = 10;
const tokenBarsByToken = new WeakMap<Token, PIXI.Container>();
const RESOURCE_ATTRIBUTES = {
    bar: ["karma.karmaPoolBar", "health.stunBar", "health.physicalBar"],
    value: [],
} as unknown as TokenDocument.TrackedAttributesDescription;

export function getTokenResourceBars(actor: TokenResourceActor): TokenResourceBar[] {
    const system = actor.system;
    const karmaMax = Math.max(0, system?.karma?.karmaPoolCeiling ?? 0);
    const karmaValue = clamp(system?.karma?.karmaPool?.value ?? 0, 0, karmaMax);
    const stunDamage = clamp(system?.health?.stun?.value ?? 0, 0, TRACK_MAX);
    const physicalDamage = clamp(system?.health?.physical?.value ?? 0, 0, TRACK_MAX);

    return [
        { value: karmaValue, max: karmaMax, color: 0x4b286f },
        { value: TRACK_MAX - stunDamage, max: TRACK_MAX, color: 0x153f75 },
        { value: TRACK_MAX - physicalDamage, max: TRACK_MAX, color: 0x1e5a37 },
    ];
}

export function registerTokenResourceBars(): void {
    Object.assign(CONFIG.Actor.trackableAttributes, {
        character: RESOURCE_ATTRIBUTES,
    });

    Hooks.on("preCreateActor", (_actor: Actor, data: Record<string, unknown>) => {
        if (data.type !== "character") return;

        const prototypeToken = (data.prototypeToken ?? {}) as {
            bar1?: { attribute?: string };
            bar2?: { attribute?: string };
            appendNumber?: boolean;
            randomImg?: boolean;
            displayName?: number;
            displayBars?: number;
        };
        prototypeToken.bar1 ??= {};
        prototypeToken.bar2 ??= {};
        prototypeToken.bar1.attribute ??= "karma.karmaPoolBar";
        prototypeToken.bar2.attribute ??= "health.stunBar";
        prototypeToken.appendNumber ??= true;
        prototypeToken.randomImg ??= true;
        prototypeToken.displayName ??= CONST.TOKEN_DISPLAY_MODES.OWNER;
        prototypeToken.displayBars ??= CONST.TOKEN_DISPLAY_MODES.OWNER;
        data.prototypeToken = prototypeToken;
    });

    Hooks.on<(
        app: { document: TokenDocument.Implementation },
        element: HTMLElement,
    ) => void>("renderTokenConfig", (app, element) => {
        if (app.document.actor?.type !== "character") return;
        if (element.querySelector("[data-sr3e-token-bar='3']")) return;

        const bar2Field = element.querySelector('[name="bar2.attribute"]');
        const bar2Row = bar2Field?.closest(".form-group");
        if (!bar2Row) return;

        const row = document.createElement("div");
        row.className = "form-group";
        row.dataset.sr3eTokenBar = "3";
        const label = document.createElement("label");
        label.textContent = game.i18n.localize("sr3e.tokenBars.bar3");
        const fields = document.createElement("div");
        fields.className = "form-fields";
        const name = document.createElement("span");
        name.textContent = game.i18n.localize("sr3e.tokenBars.physicalDamage");
        fields.append(name);
        row.append(label, fields);
        bar2Row.insertAdjacentElement("afterend", row);
    });

    Hooks.on("refreshToken", (token: Token) => {
        refreshTokenResourceBars(token);
    });
}

function refreshTokenResourceBars(token: Token): void {
    if (token.actor?.type !== "character" || !token.bars) return;

    token.bars.bar1.visible = false;
    token.bars.bar2.visible = false;

    let container = tokenBarsByToken.get(token);
    if (!container) {
        container = new PIXI.Container();
        token.bars.addChild(container);
        tokenBarsByToken.set(token, container);
    }

    container.removeChildren().forEach(child => child.destroy());

    const resources = getTokenResourceBars(token.actor as TokenResourceActor);
    const width = token.w;
    const barHeight = clamp(token.h * 0.09, 6, 10);
    const gap = Math.max(1, barHeight * 0.15);
    const totalHeight = resources.length * barHeight + (resources.length - 1) * gap;
    const startY = -(totalHeight + gap);

    resources.forEach((resource, index) => {
        const y = startY + index * (barHeight + gap);
        const ratio = resource.max > 0 ? resource.value / resource.max : 0;
        const background = new PIXI.Sprite(PIXI.Texture.WHITE);
        background.width = width;
        background.height = barHeight;
        background.alpha = 0.85;
        background.tint = 0x111111;
        background.position.set(0, y);
        const fill = new PIXI.Sprite(PIXI.Texture.WHITE);
        fill.width = width * ratio;
        fill.height = barHeight;
        fill.tint = resource.color;
        fill.position.set(0, y);
        const text = new PreciseText(`${resource.value} / ${resource.max}`, {
            fontFamily: "Arial",
            fontSize: Math.min(10, barHeight),
            fill: "#ffffff",
            fontWeight: "bold",
            align: "center",
        });
        text.anchor.set(0.5, 0.5);
        text.position.set(width / 2, y + barHeight / 2);

        container.addChild(background, fill, text);
    });
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}
