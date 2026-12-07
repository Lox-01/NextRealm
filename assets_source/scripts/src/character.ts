import * as THREE from 'three';
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface Position {
    x: number;
    y: number;
    z: number;
}

export interface Rotation {
    xr: number;
    yr: number;
    zr: number;
}

export abstract class CharacterCube {
    type: string;
    id: string;
    name: string;
    hp: number;
    totalhp: number;
    cube: THREE.Group | null;
    label: CSS2DObject | null;
    hpbar: CSS2DObject | null;
    isalive: boolean;
    modelpath: string;
    ready: Promise<void>;
    private pendingPosition: Position | null;
    private pendingRotation: Rotation | null;

    constructor(
        type: string,
        id: string,
        name: string,
        hp: number,
        totalhp: number,
        modelpath: string
    ) {
        this.type = type;
        this.id = id;
        this.name = name;
        this.hp = hp;
        this.totalhp = totalhp;
        this.cube = null;
        this.label = null;
        this.hpbar = null;
        this.modelpath = modelpath;
        this.isalive = hp > 0;
        this.pendingPosition = null;
        this.pendingRotation = null;
        this.ready = this.initCharacter(modelpath);
    }

    private async initCharacter(modelpath: string): Promise<void> {
        try {
            const model = await this.loadModel(modelpath);
            this.cube = model;
            this.cube.scale.set(2, 2, 2);
            const box = new THREE.Box3().setFromObject(this.cube);
            const center = box.getCenter(new THREE.Vector3());
            this.cube.position.x += (this.cube.position.x - center.x);
            this.cube.position.y += (this.cube.position.y - center.y);
            this.cube.position.z += (this.cube.position.z - center.z);
            if (this.pendingPosition) {
                this.cube.position.set(this.pendingPosition.x, this.pendingPosition.y, this.pendingPosition.z);
            }
            if (this.pendingRotation) {
                this.cube.rotation.set(this.pendingRotation.xr, this.pendingRotation.yr, this.pendingRotation.zr);
            }
            globalThis.scene?.add(this.cube);
            this.label = this.createLabel();
            this.hpbar = this.createHpBar();
        } catch (error) {
            console.error(`Failed to load model for character ${this.id}:`, error);
        }
    }

    async loadModel(modelPath: string): Promise<THREE.Group> {
        const loader = new GLTFLoader();
        const fullPath = new URL(modelPath, window.location.origin).toString();
        return new Promise((resolve, reject) => {
            loader.load(
                fullPath,
                (gltf) => resolve(gltf.scene),
                undefined,
                (error) => reject(error)
            );
        });
    }

    createLabel(): CSS2DObject {
        const charDiv = document.createElement('div');
        charDiv.className = 'label';
        charDiv.textContent = `${this.name}`;
        charDiv.style.backgroundColor = 'transparent';
        const charLabel = new CSS2DObject(charDiv);
        charLabel.position.set(0, 0, 0);
        charLabel.center.set(0.5, 4.5);
        if (this.cube) {
            this.cube.add(charLabel);
        } else {
            console.error("Cube is null when adding label:", { id: this.id });
        }
        charLabel.layers.set(0);
        charLabel.element.style.fontSize = "30px";
        return charLabel;
    }

    createHpBar() {
        const charHpBarBack = document.createElement('div');
        const charHpBarFront = document.createElement('div');
        charHpBarBack.className = 'hpback';
        charHpBarFront.className = 'hpfront';
        charHpBarBack.appendChild(charHpBarFront);
        const charBar = new CSS2DObject(charHpBarBack);
        charHpBarBack.style.width = '200px';
        charHpBarBack.style.height = '20px';
        charBar.position.set(0, 0, 0);
        charBar.center.set(0.5, 6.5);
        if (this.cube) {
            this.cube.add(charBar);
        } else {
            console.error("Cube is null when adding HP bar:", { id: this.id });
        }
        charBar.layers.set(0);
        const percentageHp = (this.hp / this.totalhp) * 100;
        (charBar?.element.getElementsByClassName("hpfront")[0] as HTMLElement).style.width = `${percentageHp}%`;
        return charBar;
    }

    updatePosition(position: Position): void {
        this.pendingPosition = { ...position };
        if (this.cube) {
            this.cube.position.set(position.x, position.y, position.z);
        }
    }

    updateRotation(rotation: Rotation): void {
        this.pendingRotation = { ...rotation };
        if (this.cube) {
            this.cube.rotation.set(rotation.xr, rotation.yr, rotation.zr);
        }
    }

    updateHp(hp: number): void {
        this.hp = hp;
        const percentageHp = (this.hp / this.totalhp) * 100;
        if (this.hpbar) {
            (this.hpbar?.element.getElementsByClassName("hpfront")[0] as HTMLElement).style.width = `${percentageHp}%`;
        }
    }

    updateLabel(distance: number): void {
        if (distance > 70) {
            if (this.hpbar?.element.classList.contains("hpback")) {
                this.hpbar?.element.classList.remove("hpback");
                this.hpbar?.element.classList.add("nodisp");
            }
            if (this.label?.element.classList.contains("label")) {
                this.label?.element.classList.remove("label");
                this.label?.element.classList.add("nodisp");
            }
        } else {
            const scaleFactor = 1 / (1 + 0.07 * distance);
            if (this.label && this.hpbar) {
                this.label.element.style.fontSize = `${scaleFactor * 30}px`;
                this.hpbar.element.style.width = `${200 * scaleFactor}px`;
                this.hpbar.element.style.height = `${20 * scaleFactor}px`;
                this.label.center.set(0.5, 4.5 - distance * 0.04);
                this.hpbar.center.set(0.5, 6.5 - distance * 0.05);
            }
            if (this.hpbar?.element.classList.contains("nodisp")) {
                this.hpbar?.element.classList.remove("nodisp");
                this.hpbar?.element.classList.add("hpback");
            }
            if (this.label?.element.classList.contains("nodisp")) {
                this.label?.element.classList.remove("nodisp");
                this.label?.element.classList.add("label");
            }
        }
    }

    handleDeath(): void {
        if (this.cube && this.label && this.hpbar) {
            if (this.cube.parent === null) return;
            if (this.cube.parent) {
                this.cube.parent.remove(this.cube);
            }
            if (this.label.parent) {
                this.label.parent.remove(this.label);
            }
            if (this.hpbar.parent) {
                this.hpbar.parent.remove(this.hpbar);
            }
            this.isalive = false;
        }
    }

    cleanup(): void {
        if (this.label?.element?.parentNode) {
            this.label.element.parentNode.removeChild(this.label.element);
        }
        if (this.hpbar?.element?.parentNode) {
            this.hpbar.element.parentNode.removeChild(this.hpbar.element);
        }
        if (this.cube) {
            if (this.label) {
                this.cube.remove(this.label);
            }
            if (this.hpbar) {
                this.cube.remove(this.hpbar);
            }
            if (typeof this.cube.traverse === "function") {
                this.cube.traverse((child: THREE.Object3D) => {
                    if (child instanceof THREE.Mesh) {
                        child.geometry?.dispose();
                        if (Array.isArray(child.material)) {
                            child.material.forEach((material: THREE.Material) => material?.dispose());
                        } else if (child.material) {
                            child.material.dispose();
                        }
                    }
                });
            }
            this.cube.parent?.remove(this.cube);
        }
    }
}
