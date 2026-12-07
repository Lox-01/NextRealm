import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { MonsterCube } from '../monster';

vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    load(_url: string, onLoad: (gltf: { scene: THREE.Group }) => void) {
      const group = new THREE.Group();
      group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
      onLoad({ scene: group });
    }
  },
}));

describe('MonsterCube', () => {
  const mockId = 'monster1';
  const mockName = 'TestMonster';
  const mockHp = 50;
  const mockTotalHp = 100;
  const mockAttack = 10;
  const mockArange = 5;
  const mockCooldown = 2;
  const mockOrigin = { x: 2, y: 0, z: 3 };
  const mockRotation = { xr: 0, yr: 0, zr: 0 };
  const mockAggroRange = 20;
  const mockFollowRange = 50;
  const mockSpeed = 5;
  const mockModel = '/static/models/wolf.glb';

  let monster: MonsterCube;

  beforeEach(async () => {
    globalThis.scene = new THREE.Scene();
    monster = new MonsterCube(
      mockId,
      mockName,
      mockHp,
      mockTotalHp,
      mockAttack,
      mockArange,
      mockCooldown,
      mockOrigin,
      mockRotation,
      mockAggroRange,
      mockFollowRange,
      mockSpeed,
      mockModel
    );
    await monster.ready;
  });

  it('should initialize with the correct properties and apply origin', () => {
    expect(monster.id).toBe(mockId);
    expect(monster.name).toBe(mockName);
    expect(monster.hp).toBe(mockHp);
    expect(monster.totalhp).toBe(mockTotalHp);
    expect(monster.attack).toBe(mockAttack);
    expect(monster.arange).toBe(mockArange);
    expect(monster.cooldown).toBe(mockCooldown);
    expect(monster.origin).toEqual(mockOrigin);
    expect(monster.aggrorange).toBe(mockAggroRange);
    expect(monster.followrange).toBe(mockFollowRange);
    expect(monster.speed).toBe(mockSpeed);
    expect(monster.modelpath).toBe(mockModel);
    expect(monster.cube!.position.x).toBe(2);
    expect(monster.cube!.position.z).toBe(3);
  });

  it('should create a label and health bar', () => {
    expect(monster.label).toBeInstanceOf(CSS2DObject);
    expect(monster.label?.element.textContent).toBe(mockName);
    expect(monster.hpbar).toBeInstanceOf(CSS2DObject);
  });

  it('should update position and rotation', () => {
    const newPosition = { x: 1, y: 2, z: 3 };
    monster.updatePosition(newPosition);
    expect(monster.cube!.position.x).toBe(1);
    expect(monster.cube!.position.y).toBe(2);
    expect(monster.cube!.position.z).toBe(3);

    const newRotation = { xr: Math.PI, yr: Math.PI / 2, zr: 0 };
    monster.updateRotation(newRotation);
    expect(monster.cube!.rotation.x).toBeCloseTo(Math.PI);
    expect(monster.cube!.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(monster.cube!.rotation.z).toBeCloseTo(0);
  });

  it('should update HP and reflect it on the health bar', () => {
    monster.updateHp(25);
    expect(monster.hp).toBe(25);
    const hpFront = monster.hpbar!.element.getElementsByClassName('hpfront')[0] as HTMLElement;
    expect(hpFront.style.width).toBe('25%');
  });

  it('should configure lerp targets and support death/respawn', () => {
    monster.startLerp({ x: 10, y: 0, z: 10 }, { xr: 0, yr: 1, zr: 0 });
    expect(monster.lerpTarget!.x).toBe(10);
    expect(monster.lerpDuration).toBe(100);

    monster.handleDeath();
    expect(monster.isalive).toBe(false);
    expect(monster.lerpStart).toBeNull();
    expect(monster.lerpTarget).toBeNull();

    monster.respawn({
      pos: { x: 2, y: 0, z: 3 },
      rot: { xr: 0, yr: 0, zr: 0 },
      hp: 100,
    });
    expect(monster.isalive).toBe(true);
    expect(monster.hp).toBe(100);
    expect(globalThis.scene.children).toContain(monster.cube);
  });
});
