import * as THREE from 'three';
import { Position, Rotation, CharacterCube } from "./character";

export type ThreatMap = Record<string, [number, number]>;

export interface SocketMonster {
    name: string;
    hp: number;
    totalhp: number;
    attack: number;
    arange: number;
    cooldown: number;
    origin: Position;
    pos: Position;
    rot: Rotation;
    aggrorange: number;
    followrange: number;
    speed: number;
    id: string;
    modelpath: string;
    threats?: ThreatMap;
}

export class MonsterCube extends CharacterCube {
    attack: number;
    arange: number;
    cooldown: number;
    origin: Position;
    aggrorange: number;
    followrange: number;
    speed: number;
    threats: ThreatMap;
    lerpStart: THREE.Vector3 | null = null;
    lerpStartR: THREE.Quaternion | null = null;
    lerpTarget: THREE.Vector3 | null = null;
    lerpTargetR: THREE.Quaternion | null = null;
    lerpStartTime: number | undefined;
    lerpDuration: number | undefined;
    constructor(
        id: string,
        name: string,
        hp: number,
        totalhp: number,
        attack: number,
        arange: number,
        cooldown: number,
        origin: Position,
        rotation: Rotation,
        aggrorange: number,
        followrange: number,
        speed: number,
        modelpath: string
    ) {
        super("monster", id, name, hp, totalhp, modelpath);
        this.attack = attack;
        this.arange = arange;
        this.cooldown = cooldown;
        this.origin = origin;
        this.aggrorange = aggrorange;
        this.followrange = followrange;
        this.speed = speed;
        this.updatePosition(origin);
        this.updateRotation(rotation);
        this.threats = {};
    }

    startLerp(targetPos: Position, targetRot: Rotation): void {
        if (this.cube) {
            this.lerpStart = this.cube.position.clone();
            this.lerpTarget = new THREE.Vector3(targetPos.x, targetPos.y, targetPos.z);
            this.lerpStartR = this.cube.quaternion.clone();
            this.lerpTargetR = new THREE.Quaternion().setFromEuler(new THREE.Euler(targetRot.xr, targetRot.yr, targetRot.zr));
            this.lerpStartTime = performance.now();
            this.lerpDuration = 100;
        }
    }

    handleDeath(): void {
        super.handleDeath();
        this.lerpStart = null;
        this.lerpTarget = null;
        this.lerpStartR = null;
        this.lerpTargetR = null;
        this.lerpStartTime = undefined;
        this.lerpDuration = undefined;
    }

    respawn(mon: Pick<SocketMonster, "pos" | "rot" | "hp">): void {
        if (this.cube && this.hpbar && this.label) {
            this.updatePosition(mon.pos);
            this.updateRotation(mon.rot);
            this.updateHp(mon.hp);
            this.isalive = true;
            if (!this.cube.parent) {
                scene?.add(this.cube);
            }
            if (!this.hpbar.parent) {
                this.cube.add(this.hpbar);
            }
            if (!this.label.parent) {
                this.cube.add(this.label);
            }
        }
    }
}
