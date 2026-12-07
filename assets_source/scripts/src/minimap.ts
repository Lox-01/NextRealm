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

export interface MinimapTerrainRect {
    id: string;
    kind: "courtyard" | "water" | "forest";
    x: number;
    z: number;
    width: number;
    depth: number;
}

export interface MinimapOptions {
    size?: number;
    worldRadius?: number;
    minWorldRadius?: number;
    maxWorldRadius?: number;
    terrain?: MinimapTerrainRect[];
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
    private terrain: MinimapTerrainRect[];
    private lastRenderKey: string;

    constructor(containerId: string, options: MinimapOptions = {}) {
        const container = document.getElementById(containerId);
        if (!container) {
            throw new Error(`Minimap container "#${containerId}" not found.`);
        }
        this.container = container;
        this.size = options.size ?? 196;
        this.minWorldRadius = options.minWorldRadius ?? 20;
        this.maxWorldRadius = options.maxWorldRadius ?? 120;
        this.worldRadius = Math.min(
            this.maxWorldRadius,
            Math.max(this.minWorldRadius, options.worldRadius ?? 45)
        );
        this.rotateWithPlayer = false;
        this.terrain = options.terrain ?? [];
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

        const zoomInBtn = this.createControlButton("+", "Zoom in map", () => {
            this.setWorldRadius(this.worldRadius - 10);
        });
        const zoomOutBtn = this.createControlButton("-", "Zoom out map", () => {
            this.setWorldRadius(this.worldRadius + 10);
        });
        this.modeButton = this.createControlButton("N", "Toggle north-up / rotating map", () => {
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

    setTerrain(terrain: MinimapTerrainRect[]): void {
        this.terrain = terrain;
        this.lastRenderKey = "";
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

        // Clip drawing to circular parchment bounds
        ctx.beginPath();
        ctx.arc(half, half, radius, 0, Math.PI * 2);
        ctx.clip();

        this.drawParchmentAndTerrain(ctx, half, radius, scale, playerX, playerZ, yawOffset);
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
        const terrainParts = this.terrain
            .map((t) => `${t.id}:${t.kind}:${t.x},${t.z},${t.width},${t.depth}`)
            .join("|");
        return `${playerX.toFixed(2)},${playerZ.toFixed(2)},${playerRotationY.toFixed(
            3
        )}:${this.worldRadius}:${this.rotateWithPlayer ? 1 : 0}:${terrainParts}:${entityParts}`;
    }

    private drawParchmentAndTerrain(
        ctx: CanvasRenderingContext2D,
        half: number,
        radius: number,
        scale: number,
        playerX: number,
        playerZ: number,
        yawOffset: number
    ): void {
        // Aged vellum parchment radial wash
        const grad = ctx.createRadialGradient(half, half, 6, half, half, radius);
        grad.addColorStop(0, "#ecd9b2");
        grad.addColorStop(0.68, "#d7ba86");
        grad.addColorStop(1, "#aa834f");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.size, this.size);

        // Subtle cartographic rhumb lines radiating from center
        ctx.strokeStyle = "rgba(92, 62, 30, 0.14)";
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
            const angle = (i * Math.PI) / 4 + yawOffset;
            ctx.moveTo(half, half);
            ctx.lineTo(half + Math.cos(angle) * radius, half + Math.sin(angle) * radius);
        }
        ctx.stroke();

        // World-anchored topographic meadow contours so movement reads across the parchment
        const ringStep = 18;
        const baseRing = Math.max(ringStep, Math.floor(Math.hypot(playerX, playerZ) / ringStep) * ringStep);
        const originOffset = worldDeltaToCanvasOffset(-playerX, -playerZ, scale, yawOffset);
        const ox = half + originOffset.x;
        const oz = half + originOffset.y;

        ctx.strokeStyle = "rgba(104, 73, 38, 0.16)";
        ctx.lineWidth = 1;
        for (let r = Math.max(ringStep, baseRing - ringStep * 3); r <= baseRing + ringStep * 4; r += ringStep) {
            const pr = r * scale;
            if (pr > 4 && Math.hypot(ox - half, oz - half) - pr < radius) {
                ctx.beginPath();
                ctx.arc(ox, oz, pr, 0, Math.PI * 2);
                ctx.stroke();
            }
        }

        // Actual 3D terrain patches (e.g., starting stone courtyard from script.ts PlaneGeometry)
        for (const patch of this.terrain) {
            this.drawTerrainPatch(ctx, half, scale, playerX, playerZ, yawOffset, patch);
        }

        // Hand-inked inner cartography ring & tick marks
        ctx.strokeStyle = "rgba(74, 48, 22, 0.45)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(half, half, radius - 18, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "rgba(74, 48, 22, 0.35)";
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
            const angle = (i * Math.PI) / 8 + yawOffset;
            const inner = radius - (i % 4 === 0 ? 19 : 16);
            const outer = radius - 13;
            ctx.moveTo(half + Math.cos(angle) * inner, half + Math.sin(angle) * inner);
            ctx.lineTo(half + Math.cos(angle) * outer, half + Math.sin(angle) * outer);
        }
        ctx.stroke();
    }

    private drawTerrainPatch(
        ctx: CanvasRenderingContext2D,
        half: number,
        scale: number,
        playerX: number,
        playerZ: number,
        yawOffset: number,
        patch: MinimapTerrainRect
    ): void {
        const hw = patch.width / 2;
        const hd = patch.depth / 2;
        const corners = [
            worldDeltaToCanvasOffset(patch.x - hw - playerX, patch.z - hd - playerZ, scale, yawOffset),
            worldDeltaToCanvasOffset(patch.x + hw - playerX, patch.z - hd - playerZ, scale, yawOffset),
            worldDeltaToCanvasOffset(patch.x + hw - playerX, patch.z + hd - playerZ, scale, yawOffset),
            worldDeltaToCanvasOffset(patch.x - hw - playerX, patch.z + hd - playerZ, scale, yawOffset),
        ];

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(half + corners[0].x, half + corners[0].y);
        for (let i = 1; i < corners.length; i++) {
            ctx.lineTo(half + corners[i].x, half + corners[i].y);
        }
        ctx.closePath();

        if (patch.kind === "courtyard") {
            ctx.fillStyle = "rgba(125, 117, 102, 0.45)";
            ctx.strokeStyle = "rgba(74, 48, 22, 0.72)";
        } else if (patch.kind === "water") {
            ctx.fillStyle = "rgba(69, 118, 138, 0.45)";
            ctx.strokeStyle = "rgba(42, 74, 92, 0.65)";
        } else {
            ctx.fillStyle = "rgba(92, 118, 68, 0.38)";
            ctx.strokeStyle = "rgba(56, 77, 38, 0.6)";
        }
        ctx.lineWidth = 1.25;
        ctx.fill();
        ctx.stroke();

        // Subtle cross-axis stonework mark at plaza center
        if (patch.kind === "courtyard") {
            const center = worldDeltaToCanvasOffset(patch.x - playerX, patch.z - playerZ, scale, yawOffset);
            const cx = half + center.x;
            const cy = half + center.y;
            const tick = Math.max(2, Math.min(4, scale * 1.2));
            ctx.strokeStyle = "rgba(74, 48, 22, 0.45)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(cx - tick, cy);
            ctx.lineTo(cx + tick, cy);
            ctx.moveTo(cx, cy - tick);
            ctx.lineTo(cx, cy + tick);
            ctx.stroke();
        }
        ctx.restore();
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
        ctx.font = 'bold 11px Georgia, "Palatino Linotype", serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const labelRadius = radius - 8;

        for (const dir of directions) {
            const offset = worldDeltaToCanvasOffset(
                dir.dx,
                dir.dz,
                labelRadius,
                yawOffset
            );
            ctx.fillStyle = dir.label === "N" ? "#8b1e1e" : "#3b2412";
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
        const maxDrawRadius = radius - 10;
        const clamped = dist > maxDrawRadius;
        const drawX = clamped ? half + (offset.x / dist) * maxDrawRadius : half + offset.x;
        const drawY = clamped ? half + (offset.y / dist) * maxDrawRadius : half + offset.y;

        if (entity.selected) {
            ctx.beginPath();
            ctx.arc(drawX, drawY, 8, 0, Math.PI * 2);
            ctx.strokeStyle = "#b45309";
            ctx.lineWidth = 2;
            ctx.stroke();
        }

        ctx.save();
        if (clamped) {
            ctx.globalAlpha = 0.7;
        }
        ctx.translate(drawX, drawY);

        if (entity.kind === "monster") {
            // Crimson beast diamond wax-mark
            ctx.beginPath();
            ctx.moveTo(0, -5);
            ctx.lineTo(5, 0);
            ctx.lineTo(0, 5);
            ctx.lineTo(-5, 0);
            ctx.closePath();
            ctx.fillStyle = "#991b1b";
            ctx.fill();
            ctx.lineWidth = 1.2;
            ctx.strokeStyle = "#2b1608";
            ctx.stroke();
        } else {
            // Royal cobalt adventurer pin
            ctx.beginPath();
            ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = "#1d4ed8";
            ctx.fill();
            ctx.lineWidth = 1.3;
            ctx.strokeStyle = "#fef3c7";
            ctx.stroke();
        }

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

        // Classic cartographer's compass pointer in gold & sepia ink
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(5.5, 6);
        ctx.lineTo(0, 3);
        ctx.lineTo(-5.5, 6);
        ctx.closePath();

        ctx.fillStyle = "#d97706";
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = "#2b1608";
        ctx.stroke();
        ctx.restore();
    }
}
