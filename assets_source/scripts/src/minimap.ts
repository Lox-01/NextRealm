export type MinimapEntityKind = "self" | "player" | "monster";

export interface MinimapEntity {
    id: string;
    kind: MinimapEntityKind;
    x: number;
    z: number;
    rotationY?: number;
    alive?: boolean;
    selected?: boolean;
    name?: string;
}

export interface MinimapOptions {
    size?: number;
    worldRadius?: number;
    minWorldRadius?: number;
    maxWorldRadius?: number;
}

/**
 * Computes minimap canvas offset from a world delta so Three.js camera view
 * (+Z forward, +X left, -X right when yaw = 0) aligns with screen-up (+Z)
 * and screen-right (-X).
 */
export function worldDeltaToCanvasOffset(
    dx: number,
    dz: number,
    scale: number,
    yawOffset: number = 0
): { x: number; y: number } {
    if (yawOffset === 0) {
        return { x: -dx * scale, y: -dz * scale };
    }
    const cos = Math.cos(yawOffset);
    const sin = Math.sin(yawOffset);
    const rx = dx * cos - dz * sin;
    const rz = dx * sin + dz * cos;
    return { x: -rx * scale, y: -rz * scale };
}

export class Minimap {
    private container: HTMLElement;
    private canvas: HTMLCanvasElement;
    private ctx: CanvasRenderingContext2D | null;
    private coordsLabel: HTMLDivElement;
    private modeButton: HTMLButtonElement;
    private size: number;
    private worldRadius: number;
    private minWorldRadius: number;
    private maxWorldRadius: number;
    private rotateWithPlayer: boolean;
    private lastRenderKey: string;

    constructor(containerId: string, options: MinimapOptions = {}) {
        const container = document.getElementById(containerId);
        if (!container) {
            throw new Error(`Minimap container "#${containerId}" not found.`);
        }
        this.container = container;
        this.size = options.size ?? 188;
        this.minWorldRadius = options.minWorldRadius ?? 20;
        this.maxWorldRadius = options.maxWorldRadius ?? 120;
        this.worldRadius = Math.min(
            this.maxWorldRadius,
            Math.max(this.minWorldRadius, options.worldRadius ?? 45)
        );
        this.rotateWithPlayer = false;
        this.lastRenderKey = "";

        this.container.innerHTML = "";
        this.container.classList.add("minimap-root");

        const frame = document.createElement("div");
        frame.className = "minimap-frame";
        frame.style.width = `${this.size}px`;
        frame.style.height = `${this.size}px`;

        this.canvas = document.createElement("canvas");
        this.canvas.className = "minimap-canvas";
        this.configureCanvasSize();
        frame.appendChild(this.canvas);
        this.ctx = this.canvas.getContext("2d");

        const controls = document.createElement("div");
        controls.className = "minimap-controls";

        const zoomInBtn = this.createControlButton("+", "Zoom in minimap", () => {
            this.setWorldRadius(this.worldRadius - 10);
        });
        const zoomOutBtn = this.createControlButton("-", "Zoom out minimap", () => {
            this.setWorldRadius(this.worldRadius + 10);
        });
        this.modeButton = this.createControlButton("N", "Toggle north-up / rotating minimap", () => {
            this.rotateWithPlayer = !this.rotateWithPlayer;
            this.modeButton.textContent = this.rotateWithPlayer ? "R" : "N";
            this.modeButton.setAttribute(
                "aria-pressed",
                String(this.rotateWithPlayer)
            );
            this.lastRenderKey = "";
        });
        this.modeButton.setAttribute("aria-pressed", "false");

        controls.append(zoomInBtn, zoomOutBtn, this.modeButton);

        this.coordsLabel = document.createElement("div");
        this.coordsLabel.className = "minimap-coords";
        this.coordsLabel.textContent = "0, 0";

        this.container.append(frame, controls, this.coordsLabel);

        this.canvas.addEventListener("wheel", (event: WheelEvent) => {
            event.preventDefault();
            this.setWorldRadius(this.worldRadius + (event.deltaY > 0 ? 8 : -8));
        });
    }

    private createControlButton(
        label: string,
        title: string,
        onClick: () => void
    ): HTMLButtonElement {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "minimap-btn";
        button.textContent = label;
        button.title = title;
        button.setAttribute("aria-label", title);
        button.addEventListener("click", (event) => {
            event.stopPropagation();
            onClick();
        });
        return button;
    }

    private configureCanvasSize(): void {
        const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
        this.canvas.width = Math.round(this.size * dpr);
        this.canvas.height = Math.round(this.size * dpr);
        this.canvas.style.width = `${this.size}px`;
        this.canvas.style.height = `${this.size}px`;
    }

    getWorldRadius(): number {
        return this.worldRadius;
    }

    isRotatingMode(): boolean {
        return this.rotateWithPlayer;
    }

    setWorldRadius(radius: number): void {
        const clamped = Math.min(
            this.maxWorldRadius,
            Math.max(this.minWorldRadius, radius)
        );
        if (clamped !== this.worldRadius) {
            this.worldRadius = clamped;
            this.lastRenderKey = "";
        }
    }

    render(
        playerX: number,
        playerZ: number,
        playerRotationY: number,
        entities: MinimapEntity[]
    ): boolean {
        const renderKey = this.buildRenderKey(
            playerX,
            playerZ,
            playerRotationY,
            entities
        );
        if (renderKey === this.lastRenderKey) {
            return false;
        }
        this.lastRenderKey = renderKey;
        this.coordsLabel.textContent = `${Math.round(playerX)}, ${Math.round(playerZ)}`;

        const ctx = this.ctx;
        if (!ctx) return true;

        const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
        const half = this.size / 2;
        const radius = half - 2;
        const scale = radius / this.worldRadius;
        const yawOffset = this.rotateWithPlayer ? playerRotationY : 0;

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, this.size, this.size);

        // Clip drawing to circular radar bounds
        ctx.beginPath();
        ctx.arc(half, half, radius, 0, Math.PI * 2);
        ctx.clip();

        this.drawBackdrop(ctx, half, radius, scale, playerX, playerZ, yawOffset);
        this.drawCompass(ctx, half, radius, yawOffset);

        for (const entity of entities) {
            if (entity.kind === "self" || entity.alive === false) {
                continue;
            }
            this.drawEntityMarker(
                ctx,
                half,
                radius,
                scale,
                playerX,
                playerZ,
                yawOffset,
                entity
            );
        }

        const selfArrowAngle = this.rotateWithPlayer ? 0 : -playerRotationY;
        this.drawPlayerArrow(ctx, half, half, selfArrowAngle);

        ctx.restore();
        return true;
    }

    private buildRenderKey(
        playerX: number,
        playerZ: number,
        playerRotationY: number,
        entities: MinimapEntity[]
    ): string {
        const entityParts = entities
            .map(
                (e) =>
                    `${e.id}:${e.kind}:${e.x.toFixed(2)},${e.z.toFixed(2)}:${
                        e.alive === false ? 0 : 1
                    }:${e.selected ? 1 : 0}`
            )
            .join("|");
        return `${playerX.toFixed(2)},${playerZ.toFixed(2)},${playerRotationY.toFixed(
            3
        )}:${this.worldRadius}:${this.rotateWithPlayer ? 1 : 0}:${entityParts}`;
    }

    private drawBackdrop(
        ctx: CanvasRenderingContext2D,
        half: number,
        radius: number,
        scale: number,
        playerX: number,
        playerZ: number,
        yawOffset: number
    ): void {
        const grad = ctx.createRadialGradient(half, half, 4, half, half, radius);
        grad.addColorStop(0, "rgba(24, 38, 60, 0.88)");
        grad.addColorStop(1, "rgba(10, 17, 29, 0.94)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.size, this.size);

        // World-space subtle grid lines so movement is visually clear
        const gridStep = 10;
        const extent = Math.ceil(this.worldRadius / gridStep) * gridStep + gridStep;
        const baseX = Math.floor(playerX / gridStep) * gridStep;
        const baseZ = Math.floor(playerZ / gridStep) * gridStep;

        ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let gx = baseX - extent; gx <= baseX + extent; gx += gridStep) {
            const p1 = worldDeltaToCanvasOffset(
                gx - playerX,
                baseZ - extent - playerZ,
                scale,
                yawOffset
            );
            const p2 = worldDeltaToCanvasOffset(
                gx - playerX,
                baseZ + extent - playerZ,
                scale,
                yawOffset
            );
            ctx.moveTo(half + p1.x, half + p1.y);
            ctx.lineTo(half + p2.x, half + p2.y);
        }
        for (let gz = baseZ - extent; gz <= baseZ + extent; gz += gridStep) {
            const p1 = worldDeltaToCanvasOffset(
                baseX - extent - playerX,
                gz - playerZ,
                scale,
                yawOffset
            );
            const p2 = worldDeltaToCanvasOffset(
                baseX + extent - playerX,
                gz - playerZ,
                scale,
                yawOffset
            );
            ctx.moveTo(half + p1.x, half + p1.y);
            ctx.lineTo(half + p2.x, half + p2.y);
        }
        ctx.stroke();

        // Concentric range rings
        ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
        ctx.beginPath();
        ctx.arc(half, half, radius * 0.5, 0, Math.PI * 2);
        ctx.stroke();
    }

    private drawCompass(
        ctx: CanvasRenderingContext2D,
        half: number,
        radius: number,
        yawOffset: number
    ): void {
        const directions: Array<{ label: string; dx: number; dz: number }> = [
            { label: "N", dx: 0, dz: 1 },
            { label: "S", dx: 0, dz: -1 },
            { label: "E", dx: -1, dz: 0 },
            { label: "W", dx: 1, dz: 0 },
        ];
        ctx.font = "bold 10px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const labelRadius = radius - 10;

        for (const dir of directions) {
            const offset = worldDeltaToCanvasOffset(
                dir.dx,
                dir.dz,
                labelRadius,
                yawOffset
            );
            ctx.fillStyle = dir.label === "N" ? "#fbbf24" : "rgba(226, 232, 240, 0.72)";
            ctx.fillText(dir.label, half + offset.x, half + offset.y);
        }
    }

    private drawEntityMarker(
        ctx: CanvasRenderingContext2D,
        half: number,
        radius: number,
        scale: number,
        playerX: number,
        playerZ: number,
        yawOffset: number,
        entity: MinimapEntity
    ): void {
        const offset = worldDeltaToCanvasOffset(
            entity.x - playerX,
            entity.z - playerZ,
            scale,
            yawOffset
        );
        const dist = Math.hypot(offset.x, offset.y);
        const maxDrawRadius = radius - 7;
        const clamped = dist > maxDrawRadius;
        const drawX = clamped ? half + (offset.x / dist) * maxDrawRadius : half + offset.x;
        const drawY = clamped ? half + (offset.y / dist) * maxDrawRadius : half + offset.y;

        const dotRadius = entity.kind === "monster" ? 4.2 : 4.5;
        const fillColor = entity.kind === "monster" ? "#ef4444" : "#38bdf8";

        if (entity.selected) {
            ctx.beginPath();
            ctx.arc(drawX, drawY, dotRadius + 3.5, 0, Math.PI * 2);
            ctx.strokeStyle = "#facc15";
            ctx.lineWidth = 1.75;
            ctx.stroke();
        }

        ctx.save();
        if (clamped) {
            ctx.globalAlpha = 0.65;
        }
        ctx.beginPath();
        ctx.arc(drawX, drawY, dotRadius, 0, Math.PI * 2);
        ctx.fillStyle = fillColor;
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = "#0f172a";
        ctx.stroke();
        ctx.restore();
    }

    private drawPlayerArrow(
        ctx: CanvasRenderingContext2D,
        cx: number,
        cy: number,
        angleRad: number
    ): void {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angleRad);

        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(6, 7);
        ctx.lineTo(0, 3.5);
        ctx.lineTo(-6, 7);
        ctx.closePath();

        ctx.fillStyle = "#fbbf24";
        ctx.fill();
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = "#0f172a";
        ctx.stroke();
        ctx.restore();
    }
}
