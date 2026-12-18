type Point = { x: number; y: number };

export function drawMatrixConnection(
    container: PIXI.Container,
    graphics: PIXI.Graphics,
    from: Point,
    to: Point,
    options: { revealed: boolean; directed: boolean; offset?: number; tokenSize?: number; color?: number },
): void {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    if (length < 1) return;
    const angle = Math.atan2(dy, dx);
    const offset = options.offset ?? 0;
    const ox = -dy / length * offset;
    const oy = dx / length * offset;
    const x = from.x + ox;
    const y = from.y + oy;
    const color = options.color ?? (options.revealed ? 0x174f24 : 0x35283f);
    graphics.lineStyle(12, color, 1).moveTo(x, y).lineTo(to.x + ox, to.y + oy);
    const tokenSize = options.tokenSize ?? 100;
    const fontSize = tokenSize * 0.08;
    const pitch = tokenSize * 0.052;
    const count = Math.floor(Math.max(0, length - tokenSize * 0.16) / pitch);
    if (count > 0) {
        const label = new PIXI.Text("01011010".repeat(Math.ceil(count / 8)).slice(0, count), {
            fontFamily: "Consolas, 'Courier New', monospace",
            fontSize,
            fill: "#ffffff",
        });
        label.resolution = Math.max(2, window.devicePixelRatio);
        label.anchor.set(0.5);
        label.position.set((from.x + to.x) / 2 + ox, (from.y + to.y) / 2 + oy);
        label.rotation = angle > Math.PI / 2 || angle < -Math.PI / 2 ? angle + Math.PI : angle;
        label.eventMode = "none";
        container.addChild(label);
    }
    if (options.directed) {
        const px = x + dx * 0.72;
        const py = y + dy * 0.72;
        graphics.lineStyle(2, options.revealed ? 0xcaffc9 : 0xffffff, 1);
        graphics.moveTo(px - Math.cos(angle - 0.6) * 11, py - Math.sin(angle - 0.6) * 11)
            .lineTo(px, py)
            .lineTo(px - Math.cos(angle + 0.6) * 11, py - Math.sin(angle + 0.6) * 11);
    }
}
