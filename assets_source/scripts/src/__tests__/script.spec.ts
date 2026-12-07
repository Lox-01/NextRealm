import * as THREE from 'three';

type Handler = (...args: any[]) => void;

const socketHandlers: Record<string, Handler> = {};
const mockEmit = vi.fn();

vi.mock('three', async () => {
  const actual = await vi.importActual<typeof import('three')>('three');
  return {
    ...actual,
    WebGLRenderer: class {
      setSize = vi.fn();
      render = vi.fn();
    },
  };
});

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => ({
    on: (event: string, cb: Handler) => {
      socketHandlers[event] = cb;
    },
    emit: mockEmit,
  })),
}));

vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    load(_url: string, onLoad: (gltf: { scene: THREE.Group }) => void) {
      const group = new THREE.Group();
      group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
      onLoad({ scene: group });
    }
  },
}));

vi.mock('three/examples/jsm/renderers/CSS2DRenderer.js', async () => {
  const actual = await vi.importActual<typeof import('three/examples/jsm/renderers/CSS2DRenderer.js')>(
    'three/examples/jsm/renderers/CSS2DRenderer.js'
  );
  return {
    ...actual,
    CSS2DRenderer: class {
      domElement = document.createElement('div');
      setSize = vi.fn();
      render = vi.fn();
    },
  };
});

import { io } from 'socket.io-client';
import { scriptPage } from '../script';

describe('scriptPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(socketHandlers).forEach((k) => delete socketHandlers[k]);
    document.body.innerHTML = `
      <input type="hidden" id="session_id" value="1" />
      <input type="hidden" id="session_username" value="alice" />
      <canvas id="gamecanvas"></canvas>
      <div id="chat"></div>
      <input type="text" id="chatInput" />
      <div id="ui">
        <div id="target-frame" class="nodisp">
          <div class="target-header">
            <span id="target-name"></span>
            <span id="target-type"></span>
            <button type="button" id="target-clear">×</button>
          </div>
          <div class="target-hp-bar"><div id="target-hp-fill"></div></div>
          <div id="target-hp-text"></div>
        </div>
        <div id="hud-feedback" class="nodisp"></div>
        <div id="minimap"></div>
        <div id="hotbar">
          <button type="button" id="spellone" data-spell="1"></button>
          <button type="button" id="spelltwo" data-spell="2"></button>
          <button type="button" id="spellthree" data-spell="3"></button>
          <button type="button" id="spellfour" data-spell="4"></button>
        </div>
      </div>
    `;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('escapes sender and recipient names in public and private chat messages', () => {
    scriptPage();

    socketHandlers['append_msg'](['hi', '<img src=x onerror=alert(1)>']);
    const chat = document.getElementById('chat')!;
    expect(chat.querySelectorAll('img').length).toBe(0);
    expect(chat.textContent).toContain('<img src=x onerror=alert(1)>');

    socketHandlers['private_msg'](['secret', 'alice', '<script>bad</script>']);
    expect(chat.querySelectorAll('script').length).toBe(0);
    expect(chat.textContent).toContain('<script>bad</script>');
  });

  it('handles player connect, damage number interval cleanup, death, and disconnect', async () => {
    vi.useFakeTimers();
    scriptPage();

    socketHandlers['render_players']({
      1: {
        id: '1',
        name: 'alice',
        hp: 10,
        totalhp: 10,
        pos: { x: 0, y: 0, z: 0 },
        rot: { xr: 0, yr: 0, zr: 0 },
        modelpath: '/static/models/player.glb',
      },
    });
    await playersCubes['1'].ready;

    socketHandlers['render_players']({
      1: {
        id: '1',
        name: 'alice',
        hp: 8,
        totalhp: 10,
        pos: { x: 0, y: 0, z: 0 },
        rot: { xr: 0, yr: 0, zr: 0 },
        modelpath: '/static/models/player.glb',
      },
    });
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(3000);
    expect(vi.getTimerCount()).toBe(0);

    socketHandlers['player_dead']({ id: '1' });
    expect(document.getElementById('death-message')).not.toBeNull();

    socketHandlers['render_players']({});
    expect(playersCubes['1']).toBeUndefined();
    vi.useRealTimers();
  });

  it('mounts the minimap HUD and updates coordinates on render', async () => {
    let rafCallback: FrameRequestCallback | undefined;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      if (!rafCallback) rafCallback = cb;
      return 1;
    });

    scriptPage();
    expect(document.querySelector('#minimap .minimap-canvas')).not.toBeNull();

    socketHandlers['render_players']({
      1: {
        id: '1',
        name: 'alice',
        hp: 10,
        totalhp: 10,
        pos: { x: 7, y: 0, z: -3 },
        rot: { xr: 0, yr: 0, zr: 0 },
        modelpath: '/static/models/player.glb',
      },
      2: {
        id: '2',
        name: 'bob',
        hp: 10,
        totalhp: 10,
        pos: { x: 12, y: 0, z: 4 },
        rot: { xr: 0, yr: 0, zr: 0 },
        modelpath: '/static/models/player.glb',
      },
    });
    await Promise.all([playersCubes['1'].ready, playersCubes['2'].ready]);

    rafCallback?.(16);
    expect(document.querySelector('.minimap-coords')?.textContent).toBe('7, -3');
  });

  it('sends chat messages on Enter, updates monster threats, and clears spell cooldown on spell_ready', async () => {
    scriptPage();
    expect(io).toHaveBeenCalledWith();
    const input = document.getElementById('chatInput') as HTMLInputElement;

    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
    input.value = 'hello world';
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
    expect(mockEmit).toHaveBeenCalledWith('new_msg', ['hello world', 'alice']);

    socketHandlers['render_monsters']({
      wolf: {
        id: 'wolf',
        name: 'wolf',
        hp: 10,
        totalhp: 10,
        attack: 2,
        arange: 6,
        cooldown: 1,
        origin: { x: 10, y: 0, z: 20 },
        pos: { x: 10, y: 0, z: 20 },
        rot: { xr: 0, yr: 0, zr: 0 },
        aggrorange: 20,
        followrange: 40,
        speed: 0.1,
        modelpath: '/static/models/wolf.glb',
        threats: { '1': [4, 1000] },
      },
    });
    await monstersCubes['wolf'].ready;
    expect(monstersCubes['wolf'].threats).toEqual({ '1': [4, 1000] });

    const spell = document.getElementById('spellone')!;
    spell.classList.add('dark');
    socketHandlers['spell_ready'](['1', '1']);
    expect(spell.classList.contains('dark')).toBe(false);
  });

  it('casts hotbar Mend, handles ability_failed feedback, and updates heal numbers', async () => {
    scriptPage();

    socketHandlers['render_players']({
      1: {
        id: '1',
        name: 'alice',
        hp: 6,
        totalhp: 10,
        pos: { x: 0, y: 0, z: 0 },
        rot: { xr: 0, yr: 0, zr: 0 },
        modelpath: '/static/models/player.glb',
      },
    });
    await playersCubes['1'].ready;

    // Click Mend (spell 3) without a target -> heals self
    const mendBtn = document.getElementById('spellthree') as HTMLButtonElement;
    mendBtn.click();
    expect(mockEmit).toHaveBeenCalledWith('player_hit', ['1', '1', 'player', '3']);
    expect(mendBtn.classList.contains('dark')).toBe(true);

    // Clicking Strike (spell 1) with no target shows feedback
    (document.getElementById('spellone') as HTMLButtonElement).click();
    const feedback = document.getElementById('hud-feedback')!;
    expect(feedback.textContent).toBe('Select a target first');
    expect(feedback.classList.contains('nodisp')).toBe(false);

    // Server ability_failed restores slot and displays message
    const boltBtn = document.getElementById('spelltwo')!;
    boltBtn.classList.add('dark');
    socketHandlers['ability_failed']({ spell_id: '2', reason: 'out_of_range' });
    expect(boltBtn.classList.contains('dark')).toBe(false);
    expect(feedback.textContent).toBe('Out of range');

    // Healing HP delta updates player HP cleanly
    socketHandlers['render_players']({
      1: {
        id: '1',
        name: 'alice',
        hp: 10,
        totalhp: 10,
        pos: { x: 0, y: 0, z: 0 },
        rot: { xr: 0, yr: 0, zr: 0 },
        modelpath: '/static/models/player.glb',
      },
    });
    expect(playersCubes['1'].hp).toBe(10);
  });
});
