import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { tri } from './shared';

export interface DamageTarget {
    cube: THREE.Object3D | null;
}

export type FloatingNumberKind = 'damage' | 'heal';

export class DamageNumber {
    scene: THREE.Scene;
    player: DamageTarget;
    damage: number;
    element: HTMLDivElement;
    css2dObject: CSS2DObject;

    constructor(
        scene: THREE.Scene,
        player: DamageTarget,
        damage: number,
        kind: FloatingNumberKind = 'damage'
    ) {
        this.scene = scene;
        this.player = player;
        this.damage = damage;
        this.element = document.createElement('div');
        this.element.textContent = kind === 'heal' ? `+${damage}` : damage.toString();
        this.element.style.position = 'absolute';
        this.element.style.top = '0px';
        this.element.style.left = '0px';
        const selfCube = globalThis.playersCubes?.[globalThis.my_id]?.cube;
        const fontSize = selfCube && player?.cube
            ? 1 / (1 + 0.07 * tri(selfCube.position, player.cube.position)) * 30
            : 24;
        this.element.style.fontSize = `${fontSize}px`;
        this.element.style.color = kind === 'heal' ? '#22c55e' : 'red';
        this.element.style.fontWeight = 'bold';
        this.element.style.opacity = damage < 0 ? '0' : '1';
        this.css2dObject = new CSS2DObject(this.element);
        if (player?.cube) {
            this.css2dObject.position.copy(player.cube.position);
        }
        this.css2dObject.position.y += 1;
        this.scene.add(this.css2dObject);
    }

    update(): boolean {
        if (parseFloat(this.element.style.opacity) > 0) {
            this.element.style.opacity = (parseFloat(this.element.style.opacity) - 0.05).toString();
        }
        if (this.player?.cube) {
            this.css2dObject.position.copy(this.player.cube.position);
        }
        this.css2dObject.position.y += 2 - parseFloat(this.element.style.opacity);
        if (parseFloat(this.element.style.opacity) <= 0.5) {
            this.scene.remove(this.css2dObject);
            this.element.remove();
            return false;
        }
        return true;
    }
}