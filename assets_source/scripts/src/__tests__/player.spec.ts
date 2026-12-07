import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { PlayerCube } from '../player';

vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    load(_url: string, onLoad: (gltf: { scene: THREE.Group }) => void) {
      const group = new THREE.Group();
      group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
      onLoad({ scene: group });
    }
  },
}));

describe('PlayerCube', () => {
  const mockId = 'player1';
  const mockPosition = { x: 1, y: 2, z: 3 };
  const mockRotation = { xr: 0.1, yr: 0.2, zr: 0.3 };
  const mockHp = 100;
  const mockTotalHp = 150;
  const mockName = 'TestPlayer';
  const mockModel = '/static/models/player.glb';

  let player: PlayerCube;

  beforeEach(async () => {
    document.body.innerHTML = '';
    globalThis.scene = new THREE.Scene();
    player = new PlayerCube(
      mockId,
      mockPosition,
      mockRotation,
      mockHp,
      mockName,
      mockTotalHp,
      mockModel
    );
    await player.ready;
  });

  it('should initialize with the correct properties and apply initial transforms', () => {
    expect(player.id).toBe(mockId);
    expect(player.type).toBe('player');
    expect(player.hp).toBe(mockHp);
    expect(player.totalhp).toBe(mockTotalHp);
    expect(player.name).toBe(mockName);
    expect(player.modelpath).toBe(mockModel);
    expect(player.cube).not.toBeNull();
    expect(player.cube!.position.x).toBe(1);
    expect(player.cube!.position.y).toBe(2);
    expect(player.cube!.position.z).toBe(3);
  });

  it('should create a label and health bar attached to the cube', () => {
    expect(player.label).toBeInstanceOf(CSS2DObject);
    expect(player.label?.element.textContent).toBe(mockName);
    expect(player.hpbar).toBeInstanceOf(CSS2DObject);
    expect(player.cube!.children).toContain(player.label);
    expect(player.cube!.children).toContain(player.hpbar);
  });

  it('should update position and rotation', () => {
    const newPosition = { x: 4, y: 5, z: 6 };
    player.updatePosition(newPosition);
    expect(player.cube!.position.x).toBe(4);
    expect(player.cube!.position.y).toBe(5);
    expect(player.cube!.position.z).toBe(6);

    const newRotation = { xr: Math.PI, yr: Math.PI / 2, zr: 0 };
    player.updateRotation(newRotation);
    expect(player.cube!.rotation.x).toBeCloseTo(Math.PI);
    expect(player.cube!.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(player.cube!.rotation.z).toBeCloseTo(0);
  });

  it('should update HP and reflect it on the health bar', () => {
    player.updateHp(75);
    expect(player.hp).toBe(75);
    const hpFrontElement = player.hpbar!.element.getElementsByClassName('hpfront')[0] as HTMLElement;
    expect(hpFrontElement.style.width).toBe('50%');
  });

  it('should toggle label and hpbar visibility based on distance', () => {
    player.updateLabel(80);
    expect(player.hpbar!.element.classList.contains('nodisp')).toBe(true);
    expect(player.label!.element.classList.contains('nodisp')).toBe(true);

    player.updateLabel(10);
    expect(player.hpbar!.element.classList.contains('hpback')).toBe(true);
    expect(player.label!.element.classList.contains('label')).toBe(true);
  });

  it('should handle death, death message, and respawn', async () => {
    const fakeSocket = { emit: vi.fn() };
    player.handleDeath();
    expect(player.isalive).toBe(false);
    expect(globalThis.scene.children).not.toContain(player.cube);

    player.showDeathMessage(fakeSocket);
    const msg = document.getElementById('death-message');
    expect(msg).not.toBeNull();

    await new Promise((r) => setTimeout(r, 10));
    const respawnBtn = document.getElementById('respawn-btn') as HTMLButtonElement;
    respawnBtn.click();
    expect(fakeSocket.emit).toHaveBeenCalledWith('respawn', mockId);
    expect(player.isalive).toBe(true);
    expect(globalThis.scene.children).toContain(player.cube);
  });

  it('should handle cleanup correctly', () => {
    const parentNodeMock = document.createElement('div');
    parentNodeMock.appendChild(player.label!.element);
    parentNodeMock.appendChild(player.hpbar!.element);
    player.cleanup();
    expect(player.cube!.children).not.toContain(player.label);
    expect(player.cube!.children).not.toContain(player.hpbar);
    expect(parentNodeMock.contains(player.label!.element)).toBe(false);
    expect(parentNodeMock.contains(player.hpbar!.element)).toBe(false);
  });
});
