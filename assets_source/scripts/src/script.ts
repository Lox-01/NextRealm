import * as THREE from "three";
import { CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { io } from "socket.io-client";

import { DamageNumber, FloatingNumberKind } from "./damagenumber";
import { Minimap, MinimapEntity } from "./minimap";
import { PlayerCube, SocketPlayer } from "./player";
import { MonsterCube, SocketMonster } from "./monster";
import { tri } from "./shared";

export function scriptPage() {
    globalThis.playersCubes = {};
    globalThis.monstersCubes = {};
    globalThis.my_id = (
        document.getElementById("session_id") as HTMLInputElement
    ).value;
    globalThis.my_username = (
        document.getElementById("session_username") as HTMLInputElement
    ).value;
    let selected: PlayerCube | MonsterCube | null = null;
    let hovered: PlayerCube | MonsterCube | null = null;
    const socket = io();
    const scene = new THREE.Scene();
    globalThis.scene = scene;
    const ambientLight = new THREE.AmbientLight(0xffffff, 3);
    scene.add(ambientLight);
    const camera = new THREE.PerspectiveCamera(
        75,
        window.innerWidth / window.innerHeight,
        0.1,
        1000
    );
    camera.layers.enableAll();
    const canvas = document.getElementById("gamecanvas") as HTMLCanvasElement;
    const renderer = new THREE.WebGLRenderer({ canvas });
    const labelRenderer = new CSS2DRenderer();
    renderer.setSize(window.innerWidth, window.innerHeight);
    labelRenderer.setSize(window.innerWidth, window.innerHeight);
    labelRenderer.domElement.style.position = "absolute";
    labelRenderer.domElement.style.top = "0px";
    labelRenderer.domElement.style.zIndex = "101";
    labelRenderer.domElement.style.pointerEvents = "none";
    document.body.appendChild(labelRenderer.domElement);
    let player: null | PlayerCube = null;

    const planeWidth = 10;
    const planeDepth = 10;
    const planeGeometry = new THREE.PlaneGeometry(planeWidth, planeDepth);
    const planeMaterial = new THREE.MeshBasicMaterial({ color: 0x14213d });
    const plane = new THREE.Mesh(planeGeometry, planeMaterial);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = -1;
    scene.add(plane);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const minimap = document.getElementById("minimap")
        ? new Minimap("minimap", {
              terrain: [
                  {
                      id: "spawn-courtyard",
                      kind: "courtyard",
                      x: plane.position.x,
                      z: plane.position.z,
                      width: planeWidth,
                      depth: planeDepth,
                  },
              ],
          })
        : null;

    window.addEventListener("mousemove", (event) => {
        pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
        pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const cubes = Object.values(playersCubes)
            .map((player) => player.cube)
            .concat(Object.values(monstersCubes).map((monster) => monster.cube))
            .filter((cube) => cube !== null && cube !== undefined)
            .flatMap((cube) => {
                const meshes: THREE.Mesh[] = [];
                cube.traverse((child: THREE.Object3D) => {
                    if (child instanceof THREE.Mesh && !child.userData.isSelectionRing) {
                        meshes.push(child);
                    }
                });
                return meshes;
            });
        const intersects = raycaster.intersectObjects(cubes, false);
        if (intersects.length > 0) {
            const intersectedCube = intersects[0].object;
            for (const oplayer of Object.values(playersCubes)) {
                if (oplayer.cube && oplayer.cube === intersectedCube.parent) {
                    hovered = oplayer;
                    break;
                }
            }
            for (const omonster of Object.values(monstersCubes)) {
                if (omonster.cube && omonster.cube === intersectedCube.parent) {
                    hovered = omonster;
                    break;
                }
            }
        } else {
            hovered = null;
        }
    });

    const selectionRing = new THREE.Mesh(
        new THREE.RingGeometry(0.85, 1.15, 32),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide })
    );
    selectionRing.rotation.x = -Math.PI / 2;
    selectionRing.position.y = -0.45;
    selectionRing.userData.isSelectionRing = true;

    const targetFrame = document.getElementById("target-frame");
    const targetNameEl = document.getElementById("target-name");
    const targetTypeEl = document.getElementById("target-type");
    const targetHpFill = document.getElementById("target-hp-fill");
    const targetHpText = document.getElementById("target-hp-text");
    const targetClearBtn = document.getElementById("target-clear");
    const feedbackEl = document.getElementById("hud-feedback");
    let feedbackTimer: number | undefined;

    function showFeedback(message: string): void {
        if (!feedbackEl) return;
        feedbackEl.textContent = message;
        feedbackEl.classList.remove("nodisp");
        if (feedbackTimer !== undefined) {
            window.clearTimeout(feedbackTimer);
        }
        feedbackTimer = window.setTimeout(() => {
            feedbackEl.classList.add("nodisp");
            feedbackTimer = undefined;
        }, 1800);
    }

    function updateTargetHud(): void {
        if (!targetFrame) return;
        if (!selected || !selected.isalive) {
            targetFrame.classList.add("nodisp");
            selectionRing.parent?.remove(selectionRing);
            return;
        }
        targetFrame.classList.remove("nodisp");
        if (targetNameEl) {
            targetNameEl.textContent = selected.name;
        }
        if (targetTypeEl) {
            targetTypeEl.textContent = selected.type;
        }
        const pct = selected.totalhp > 0 ? Math.max(0, (selected.hp / selected.totalhp) * 100) : 0;
        if (targetHpFill) {
            targetHpFill.style.width = `${pct}%`;
        }
        if (targetHpText) {
            targetHpText.textContent = `${selected.hp} / ${selected.totalhp}`;
        }
        if (selected.cube && selectionRing.parent !== selected.cube) {
            selected.cube.add(selectionRing);
        }
    }

    function setSelected(target: PlayerCube | MonsterCube | null): void {
        selected = target;
        updateTargetHud();
    }

    targetClearBtn?.addEventListener("click", (event) => {
        event.stopPropagation();
        setSelected(null);
    });

    window.addEventListener("mouseup", (event) => {
        if ((event.target as Element | null)?.closest("#minimap, #hotbar, #target-frame, #ui button")) {
            return;
        }
        setSelected(hovered);
    });

    function spawnDamageNumber(
        target: PlayerCube | MonsterCube,
        amount: number,
        kind: FloatingNumberKind = "damage"
    ): void {
        if (amount <= 0 || !target.cube) return;
        const damageNumber = new DamageNumber(scene, target, amount, kind);
        const intervalId = window.setInterval(() => {
            if (!damageNumber.update()) {
                window.clearInterval(intervalId);
            }
        }, 250);
    }

    socket.on("render_players", (players: Record<string, SocketPlayer>) => {
        for (const [id, data] of Object.entries(players)) {
            if (!playersCubes[id]) {
                playersCubes[id] = new PlayerCube(
                    id,
                    data.pos,
                    data.rot,
                    data.hp,
                    data.name,
                    data.totalhp,
                    data.modelpath
                );
            } else {
                const prevHp = playersCubes[id].hp;
                const wasAlive = playersCubes[id].isalive;
                playersCubes[id].updatePosition(data.pos);
                playersCubes[id].updateRotation(data.rot);
                if (data.hp < prevHp) {
                    spawnDamageNumber(playersCubes[id], prevHp - data.hp, "damage");
                } else if (data.hp > prevHp && wasAlive) {
                    spawnDamageNumber(playersCubes[id], data.hp - prevHp, "heal");
                }
                playersCubes[id].updateHp(data.hp);
            }
            if (!player) {
                if (my_id == id) {
                    player = playersCubes[id];
                }
            }
        }
        for (const [id, cube] of Object.entries(playersCubes)) {
            if (!players[id]) {
                if (selected === cube) {
                    setSelected(null);
                }
                cube.cleanup();
                if (cube.cube) {
                    scene.remove(cube.cube);
                }
                delete playersCubes[id];
            }
        }
        updateTargetHud();
    });

    socket.on("monster_position_update", (mon: SocketMonster) => {
        if (monstersCubes[mon.id]) {
            if (monstersCubes[mon.id].isalive == true) {
                monstersCubes[mon.id].startLerp(mon.pos, mon.rot);
            } else {
                monstersCubes[mon.id].respawn(mon);
            }
        }
    });
    socket.on("player_dead", (deadPlayer: { id: string | number }) => {
        const key = String(deadPlayer.id);
        if (playersCubes[key]) {
            playersCubes[key].handleDeath();
            if (key == my_id) {
                playersCubes[key].showDeathMessage(socket);
            }
        }
        if (selected && selected.id == key) {
            setSelected(null);
        }
    });

    socket.on("monster_dead", (deadMonster: { id: string | number }) => {
        const key = String(deadMonster.id);
        if (monstersCubes[key]) {
            monstersCubes[key].handleDeath();
        }
        if (selected && selected.id == key) {
            setSelected(null);
        }
    });
    socket.on("render_monsters", (mons: Record<string, SocketMonster>) => {
        for (const [id, data] of Object.entries(mons)) {
            if (!monstersCubes[id]) {
                monstersCubes[id] = new MonsterCube(
                    id,
                    data.name,
                    data.hp,
                    data.totalhp,
                    data.attack,
                    data.arange,
                    data.cooldown,
                    data.pos,
                    data.rot,
                    data.aggrorange,
                    data.followrange,
                    data.speed,
                    data.modelpath
                );
                monstersCubes[id].threats = data.threats ?? {};
            } else {
                monstersCubes[id].threats = data.threats ?? {};
                if (monstersCubes[id].isalive) {
                    monstersCubes[id].startLerp(data.pos, data.rot);
                    if (data.hp < monstersCubes[id].hp) {
                        spawnDamageNumber(monstersCubes[id], monstersCubes[id].hp - data.hp);
                    }
                    monstersCubes[id].updateHp(data.hp);
                }
            }
        }
        updateTargetHud();
    });

    function escapeHTML(str: string): string {
        const div = document.createElement("div");
        div.textContent = str;
        return div.innerHTML;
    }

    function formatMessage(vals: string[], p: boolean): string {
        const sanitizedMessage = escapeHTML(vals[0]);
        const sanitizedSender = escapeHTML(vals[1]);
        if (!p) {
            return `<p class='name'>${sanitizedSender}</p><div class='message'><p class='text'>${sanitizedMessage}</p></div>`;
        } else {
            const sanitizedRecipient = escapeHTML(vals[2]);
            return `<p class='name'>(PRIVATE) ${sanitizedSender} -> ${sanitizedRecipient}</p><div class='message'><p class='text'>${sanitizedMessage}</p></div>`;
        }
    }

    function appendChatElement(messageElement: HTMLElement): void {
        if (!chatobj) return;
        const isAtBottom =
            Math.abs(chatobj.scrollHeight - chatobj.scrollTop - chatobj.clientHeight) < 1;
        chatobj.appendChild(messageElement);
        if (isAtBottom) {
            chatobj.scrollTop = chatobj.scrollHeight;
        }
        while (chatobj.childElementCount > 60 && chatobj.firstChild) {
            chatobj.firstChild.remove();
        }
    }

    socket.on("append_msg", (vals) => {
        const messageElement = document.createElement("div");
        messageElement.innerHTML = formatMessage(vals, false);
        messageElement.classList.add("message-container");
        appendChatElement(messageElement);
    });

    socket.on("private_msg", (vals) => {
        if (vals[1] == my_username || vals[2] == my_username) {
            const messageElement = document.createElement("div");
            messageElement.innerHTML = formatMessage(vals, true);
            messageElement.classList.add("message-container");
            appendChatElement(messageElement);
        }
    });

    socket.on("pm_fail", (failid) => {
        if (failid == my_username) {
            const messageElement = document.createElement("div");
            messageElement.textContent =
                'The format for a private message is: "/pm target_id message". Please try again.';
            appendChatElement(messageElement);
        }
    });
    let spellconversion: Record<string, string> = {
        "1": "one",
        "2": "two",
        "3": "three",
        "4": "four",
        "5": "five",
        "6": "six",
        "7": "seven",
        "8": "eight",
        "9": "nine",
        "10": "ten",
    };
    let spellcools: Record<string, boolean> = {
        "1": true,
        "2": true,
        "3": true,
        "4": true,
        "5": true,
        "6": true,
        "7": true,
        "8": true,
        "9": true,
        "10": true,
    };
    socket.on("spell_ready", (info: [string | number, string | number]) => {
        if (String(info[0]) == my_id) {
            const spellKey = String(info[1]);
            spellcools[spellKey] = true;
            const spellElement = document.getElementById(
                `spell${spellconversion[spellKey]}`
            );
            spellElement?.classList.remove("dark");
        }
    });

    socket.on("ability_failed", (payload: { spell_id: string; reason: string }) => {
        const reasonMessages: Record<string, string> = {
            out_of_range: "Out of range",
            on_cooldown: "Ability on cooldown",
            invalid_target: "Invalid target",
            unknown_ability: "Unknown ability",
        };
        showFeedback(reasonMessages[payload.reason] ?? "Ability failed");
        const spellKey = String(payload.spell_id);
        if (payload.reason !== "on_cooldown" && spellKey in spellcools) {
            spellcools[spellKey] = true;
            document
                .getElementById(`spell${spellconversion[spellKey]}`)
                ?.classList.remove("dark");
        }
    });

    function castAbility(spellKey: string): void {
        if (!spellcools[spellKey]) {
            showFeedback("Ability on cooldown");
            return;
        }
        if (spellKey === "3") {
            const targetId = selected && selected.type === "player" ? selected.id : my_id;
            socket.emit("player_hit", [targetId, my_id, "player", spellKey]);
            spellcools[spellKey] = false;
            document.getElementById(`spell${spellconversion[spellKey]}`)?.classList.add("dark");
            return;
        }
        if (!selected || selected.id == my_id) {
            showFeedback("Select a target first");
            return;
        }
        socket.emit("player_hit", [selected.id, my_id, selected.type, spellKey]);
        spellcools[spellKey] = false;
        document.getElementById(`spell${spellconversion[spellKey]}`)?.classList.add("dark");
    }

    document.querySelectorAll<HTMLElement>("#hotbar [data-spell]").forEach((button) => {
        button.addEventListener("click", (event) => {
            event.stopPropagation();
            const spellKey = button.dataset.spell;
            if (spellKey) {
                castAbility(spellKey);
            }
        });
    });

    window.addEventListener("beforeunload", function (_e) {
        socket.emit("offline", [my_id, localStorage.getItem("client_id")]);
    });
    let pressed: string[] = [];

    function animate() {
        requestAnimationFrame(animate);
        if (player && player.cube) {
            if (!chatopen && pressed.length > 0) {
                socket.emit("player_keys", { id: my_id, keys: pressed });
            }
            camera.position.x =
                player.cube.position.x - Math.sin(player.cube.rotation.y) * 4;
            camera.position.z =
                player.cube.position.z - Math.cos(player.cube.rotation.y) * 4;
            camera.position.y = player.cube.position.y + 1.7;
            camera.lookAt(player.cube.position);
            const minimapEntities: MinimapEntity[] = [];
            for (const oplayer of Object.values(playersCubes)) {
                if (oplayer.cube) {
                    oplayer.updateLabel(tri(player.cube.position, oplayer.cube.position));
                    if (oplayer.id !== my_id) {
                        minimapEntities.push({
                            id: `player:${oplayer.id}`,
                            kind: "player",
                            x: oplayer.cube.position.x,
                            z: oplayer.cube.position.z,
                            alive: oplayer.isalive,
                            selected: selected === oplayer,
                        });
                    }
                }
            }
            if (monstersCubes != null) {
                for (const omonster of Object.values(monstersCubes)) {
                    if (omonster.isalive && omonster.cube) {
                        omonster.updateLabel(
                            tri(player.cube.position, omonster.cube.position)
                        );
                        if (
                            omonster.lerpStart &&
                            omonster.lerpTarget &&
                            omonster.lerpTargetR &&
                            omonster.lerpStartTime !== undefined &&
                            omonster.lerpDuration !== undefined
                        ) {
                            const now = performance.now();
                            const t = Math.min(
                                1,
                                (now - omonster.lerpStartTime) / omonster.lerpDuration
                            );
                            omonster.cube.position.lerpVectors(
                                omonster.lerpStart,
                                omonster.lerpTarget,
                                t
                            );
                            omonster.cube.quaternion.slerp(omonster.lerpTargetR, t);
                            if (t === 1) {
                                omonster.lerpStart = null;
                                omonster.lerpTarget = null;
                                omonster.lerpStartR = null;
                                omonster.lerpTargetR = null;
                            }
                        }
                        minimapEntities.push({
                            id: `monster:${omonster.id}`,
                            kind: "monster",
                            x: omonster.cube.position.x,
                            z: omonster.cube.position.z,
                            alive: omonster.isalive,
                            selected: selected === omonster,
                        });
                    }
                }
            }
            if (selected?.cube && selectionRing.parent !== selected.cube) {
                selected.cube.add(selectionRing);
            }
            minimap?.render(
                player.cube.position.x,
                player.cube.position.z,
                player.cube.rotation.y,
                minimapEntities
            );
        }
        renderer.render(scene, camera);
        labelRenderer.render(scene, camera);
    }

    window.addEventListener("keydown", (event) => {
        if (!chatopen && !pressed.includes(event.key)) {
            pressed.push(event.key);
        }
    });

    let chatobj = document.getElementById("chat");
    let enterInput = document.getElementById("chatInput");
    let chatopen = false;
    window.addEventListener("keyup", (event) => {
        pressed = pressed.filter((key) => key !== event.key);
        if (event.key === "Enter") {
            if (chatopen) {
                sendMessage();
                chatopen = false;
                if (enterInput) {
                    enterInput.style.zIndex = "99";
                    enterInput.style.opacity = "0";
                }
                if (chatobj) {
                    chatobj.style.opacity = "0.5";
                }
            } else {
                chatopen = true;
                if (enterInput) {
                    enterInput.style.zIndex = "101";
                    enterInput.style.opacity = "1";
                    enterInput.focus();
                }
                if (chatobj) {
                    chatobj.style.opacity = "1";
                }
            }
        }
        if (!chatopen && event.key === "Escape") {
            setSelected(null);
        }
        if (!chatopen && ["1", "2", "3", "4"].includes(event.key)) {
            castAbility(event.key);
        }
    });

    if (enterInput) {
        enterInput.addEventListener("blur", (_event) => {
            if (chatopen && enterInput) {
                enterInput.focus();
            }
        });
    }

    window.addEventListener("click", (event) => {
        if (chatopen) {
            const clicked = event.target as HTMLElement;
            if (clicked && clicked.id !== "chat" && clicked.id !== "chatInput") {
                chatopen = false;
                if (enterInput) {
                    (enterInput as HTMLInputElement).value = "";
                    enterInput.style.zIndex = "99";
                    enterInput.style.opacity = "0";
                }
                if (chatobj) {
                    chatobj.style.opacity = "0.5";
                }
            }
        }
    });

    function sendMessage() {
        if (enterInput) {
            const message = (enterInput as HTMLInputElement).value.trim();
            if (message) {
                socket.emit("new_msg", [message, my_username]);
                (enterInput as HTMLInputElement).value = "";
            }
        }
    }
    animate();
}
