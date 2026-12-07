import { DamageNumber } from '../damagenumber';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import * as THREE from 'three';

describe('DamageNumber', () => {
  let mockScene: THREE.Scene;
  let mockPlayer: { cube: THREE.Mesh };
  let damage: number;

  beforeEach(() => {
    globalThis.playersCubes = {};
    globalThis.my_id = '1';
    mockScene = new THREE.Scene();
    mockPlayer = { cube: new THREE.Mesh() };
    mockPlayer.cube.position.set(1, 1, 1);
    playersCubes[my_id] = mockPlayer as any;
    damage = 100;
  });

  it('should initialize correctly', () => {
    const damageNumber = new DamageNumber(mockScene, mockPlayer, damage);

    expect(damageNumber.scene).toBe(mockScene);
    expect(damageNumber.player).toBe(mockPlayer);
    expect(damageNumber.damage).toBe(damage);
    expect(damageNumber.element.textContent).toBe(damage.toString());
    expect(damageNumber.element.style.color).toBe('red');
    expect(damageNumber.css2dObject).toBeInstanceOf(CSS2DObject);
    expect(damageNumber.css2dObject.position.y).toBe(mockPlayer.cube.position.y + 1);
    expect(mockScene.children).toContain(damageNumber.css2dObject);
  });

  it('should update and clean up DOM and scene when faded', () => {
    const host = document.createElement('div');
    const damageNumber = new DamageNumber(mockScene, mockPlayer, damage);
    host.appendChild(damageNumber.element);
    damageNumber.element.style.opacity = '1';

    expect(damageNumber.update()).toBe(true);
    expect(damageNumber.element.style.opacity).toBe('0.95');
    expect(damageNumber.css2dObject.position.y).toBeCloseTo(mockPlayer.cube.position.y + 2 - 0.95);

    damageNumber.element.style.opacity = '0.5';
    expect(damageNumber.update()).toBe(false);
    expect(mockScene.children).not.toContain(damageNumber.css2dObject);
    expect(host.contains(damageNumber.element)).toBe(false);
  });

  it('handles missing self player cube safely', () => {
    globalThis.playersCubes = {};
    const damageNumber = new DamageNumber(mockScene, mockPlayer, 5);
    expect(damageNumber.element.style.fontSize).toBe('24px');
  });

  it('renders heal numbers in green with a leading plus sign', () => {
    const healNumber = new DamageNumber(mockScene, mockPlayer, 4, 'heal');
    expect(healNumber.element.textContent).toBe('+4');
    expect(healNumber.element.style.color).toBe('rgb(34, 197, 94)');
  });
});
