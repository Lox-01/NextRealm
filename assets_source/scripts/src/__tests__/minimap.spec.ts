import { Minimap, worldDeltaToCanvasOffset } from '../minimap';

function createMockContext2D() {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    clip: vi.fn(),
    createRadialGradient: vi.fn(() => ({
      addColorStop: vi.fn(),
    })),
    fillRect: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    fillText: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
}

describe('worldDeltaToCanvasOffset', () => {
  it('maps Three.js +Z forward to up and +X to left in north-up mode', () => {
    expect(worldDeltaToCanvasOffset(0, 10, 2, 0)).toEqual({ x: -0, y: -20 });
    expect(worldDeltaToCanvasOffset(10, 0, 2, 0)).toEqual({ x: -20, y: -0 });
    expect(worldDeltaToCanvasOffset(-10, 0, 2, 0)).toEqual({ x: 20, y: -0 });
  });

  it('rotates world offsets to match player heading in rotating mode', () => {
    const ahead = worldDeltaToCanvasOffset(10, 0, 2, Math.PI / 2);
    expect(ahead.x).toBeCloseTo(0);
    expect(ahead.y).toBeCloseTo(-20);

    const right = worldDeltaToCanvasOffset(0, 10, 2, Math.PI / 2);
    expect(right.x).toBeCloseTo(20);
    expect(right.y).toBeCloseTo(0);
  });
});

describe('Minimap', () => {
  let mockCtx: CanvasRenderingContext2D;

  beforeEach(() => {
    document.body.innerHTML = '<div id="minimap"></div>';
    mockCtx = createMockContext2D();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('throws if the container element is missing', () => {
    expect(() => new Minimap('missing-id')).toThrow('Minimap container "#missing-id" not found.');
  });

  it('renders terrain, entities, skips dead ones, and avoids redundant redraws', () => {
    const minimap = new Minimap('minimap', {
      size: 200,
      worldRadius: 50,
      terrain: [
        { id: 'plaza', kind: 'courtyard', x: 0, z: 0, width: 10, depth: 10 },
        { id: 'river', kind: 'water', x: -15, z: 8, width: 8, depth: 20 },
        { id: 'grove', kind: 'forest', x: 18, z: -12, width: 12, depth: 12 },
      ],
    });

    const rendered = minimap.render(12.4, -5.2, 0, [
      { id: 'player:2', kind: 'player', x: 20, z: 10, alive: true, selected: false },
      { id: 'monster:wolf', kind: 'monster', x: 10, z: 20, alive: true, selected: true },
      { id: 'monster:dead', kind: 'monster', x: 15, z: 15, alive: false, selected: false },
      { id: 'monster:far', kind: 'monster', x: 500, z: 500, alive: true, selected: false },
    ]);
    expect(rendered).toBe(true);
    expect(document.querySelector('.minimap-coords')?.textContent).toBe('12, -5');
    expect(mockCtx.fillText).toHaveBeenCalledWith('N', expect.any(Number), expect.any(Number));

    // Same frame inputs should skip redrawing
    const second = minimap.render(12.4, -5.2, 0, [
      { id: 'player:2', kind: 'player', x: 20, z: 10, alive: true, selected: false },
      { id: 'monster:wolf', kind: 'monster', x: 10, z: 20, alive: true, selected: true },
      { id: 'monster:dead', kind: 'monster', x: 15, z: 15, alive: false, selected: false },
      { id: 'monster:far', kind: 'monster', x: 500, z: 500, alive: true, selected: false },
    ]);
    expect(second).toBe(false);

    // Updating terrain invalidates render cache
    minimap.setTerrain([{ id: 'plaza', kind: 'courtyard', x: 0, z: 0, width: 12, depth: 12 }]);
    expect(minimap.render(12.4, -5.2, 0, [])).toBe(true);
  });

  it('supports zoom buttons, wheel zoom, and north/rotating mode toggle', () => {
    const minimap = new Minimap('minimap', { worldRadius: 40, minWorldRadius: 20, maxWorldRadius: 80 });
    const buttons = document.querySelectorAll('.minimap-btn') as NodeListOf<HTMLButtonElement>;
    const [zoomIn, zoomOut, modeBtn] = Array.from(buttons);

    zoomIn.click();
    expect(minimap.getWorldRadius()).toBe(30);
    zoomIn.click();
    zoomIn.click();
    expect(minimap.getWorldRadius()).toBe(20);

    zoomOut.click();
    expect(minimap.getWorldRadius()).toBe(30);

    const canvas = document.querySelector('.minimap-canvas') as HTMLCanvasElement;
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }));
    expect(minimap.getWorldRadius()).toBe(38);

    expect(minimap.isRotatingMode()).toBe(false);
    modeBtn.click();
    expect(minimap.isRotatingMode()).toBe(true);
    expect(modeBtn.textContent).toBe('R');

    expect(minimap.render(0, 0, Math.PI / 4, [])).toBe(true);
  });
});
