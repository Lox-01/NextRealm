// globals.d.ts
import { MonsterCube } from "./src/monster";
import { PlayerCube } from "./src/player";
import * as THREE from 'three';
declare global {
  var playersCubes: Record<string, PlayerCube>; // Declare the global variable and its type
  var monstersCubes: Record<string, MonsterCube>;
  var my_id: string;
  var my_username: string;
  var scene: THREE.Scene;
}

export { }; // This ensures the file is treated as a module