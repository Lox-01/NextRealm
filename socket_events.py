import json
import math
import time
from datetime import datetime, timedelta
from pathlib import Path

from character import Character

BASE_DIR = Path(__file__).resolve().parent
USERS_FILE = BASE_DIR / "data" / "users.json"


def load_users(users_path=USERS_FILE):
    """Load persisted user records from JSON, seeding from users.example.json if missing."""
    path = Path(users_path)
    if not path.exists():
        example_path = path.with_name("users.example.json")
        if example_path.exists():
            path.write_text(example_path.read_text(encoding="utf-8"), encoding="utf-8")
        else:
            return None
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def save_users(users, users_path=USERS_FILE):
    """Persist user records to JSON."""
    path = Path(users_path)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(users, f, indent=2)


def on_connect(socketio, player_id, players, mons, users_path=USERS_FILE):
    if player_id is None:
        return
    try:
        pid = int(player_id)
    except (TypeError, ValueError):
        return

    users = load_users(users_path)
    username_save = None
    user = None
    if users:
        for username, record in users.items():
            if record["id"] == pid:
                user = record
                username_save = username
                break
        if user:
            players[pid] = Character(
                pid,
                user["pos"].copy(),
                user["rot"].copy(),
                user["hp"],
                user["totalhp"],
                str(username_save),
                user.get("modelpath", "/static/models/player.glb"),
            )
            socketio.emit(
                "render_players",
                {p_id: player.to_dict() for p_id, player in players.items()},
            )
            socketio.emit(
                "render_monsters",
                {m_id: monster.to_dict() for m_id, monster in mons.items()},
            )


def on_offline(
    player_id, players, socketio, client_id, client_ids, monsters, users_path=USERS_FILE
):
    try:
        pid = int(player_id)
    except (TypeError, ValueError):
        return

    users = load_users(users_path)
    if users and pid in players:
        player = players[pid]
        for username, record in users.items():
            if record["id"] == pid:
                users[username] = {
                    "id": player.id,
                    "pos": player.position,
                    "rot": player.rotation,
                    "hp": player.hp,
                    "totalhp": player.totalhp,
                    "modelpath": player.modelpath,
                }
                break
        save_users(users, users_path)

    if pid in players:
        del players[pid]
    if client_id in client_ids:
        client_ids.remove(client_id)
    for monster in monsters.values():
        if pid in monster.threats:
            del monster.threats[pid]
    socketio.emit(
        "render_players", {p_id: player.to_dict() for p_id, player in players.items()}
    )


def on_player_move(data, players, socketio):
    player_id = int(data["id"])
    keys = data["keys"]
    if player_id in players:
        player = players[player_id]
        if player.alive:
            moved = False
            a = player.rotation["yr"]
            if "w" in keys:
                b = math.sin(a) / 20
                c = math.cos(a) / 20
                player.position["z"] += c
                player.position["x"] += b
                moved = True
            if "s" in keys:
                b = -math.sin(a) / 40
                c = -math.cos(a) / 40
                player.position["z"] += c
                player.position["x"] += b
                moved = True
            if "q" in keys:
                a2 = a + math.pi / 2
                b = math.sin(a2) / 20
                c = math.cos(a2) / 20
                player.position["z"] += c
                player.position["x"] += b
                moved = True
            if "e" in keys:
                a2 = a - math.pi / 2
                b = math.sin(a2) / 20
                c = math.cos(a2) / 20
                player.position["z"] += c
                player.position["x"] += b
                moved = True
            if "a" in keys:
                player.rotation["yr"] += math.pi / 150
                moved = True
            if "d" in keys:
                player.rotation["yr"] -= math.pi / 150
                moved = True
            if moved:
                socketio.emit(
                    "render_players", {pid: p.to_dict() for pid, p in players.items()}
                )


def on_new_msg(vals, players, socketio):
    msg = str(vals[0]).strip()
    sender_name = vals[1]
    parts = msg.split()
    if not parts:
        return
    if parts[0].lower() == "/pm":
        if len(parts) < 3:
            socketio.emit("pm_fail", sender_name, to=sender_name)
            return
        target_name = parts[1]
        if target_name not in [player.name for player in players.values()]:
            socketio.emit("pm_fail", sender_name, to=sender_name)
            return
        payload = [" ".join(parts[2:]), target_name, sender_name]
        socketio.emit("private_msg", payload, to=target_name)
        if sender_name != target_name:
            socketio.emit("private_msg", payload, to=sender_name)
    else:
        socketio.emit("append_msg", vals)


def on_debug(data):
    print(data)


def process_hit(hit, hitter, socketio, entity_type, entity_dict):
    spell_id = "1"
    spell_cooldown = 2
    if not (hitter.alive and hit.alive):
        return
    d = datetime.now()
    hit_interval = getattr(hitter, "cooldown", 1)
    damage = getattr(hitter, "attack", 2)

    should_hit = False
    if hitter.last_hit:
        if d - hitter.last_hit >= timedelta(seconds=hit_interval):
            should_hit = True
    else:
        should_hit = True

    if should_hit:
        was_alive = hit.alive
        hit.decrease_hp(damage)
        hitter.last_hit = d
        if entity_type == "player":
            socketio.emit(
                "render_players",
                {pid: player.to_dict() for pid, player in entity_dict.items()},
            )
        else:
            socketio.emit(
                "render_monsters",
                {pid: monster.to_dict() for pid, monster in entity_dict.items()},
            )
        if was_alive and not hit.alive:
            if entity_type == "player":
                socketio.emit("player_dead", hit.to_dict())
            else:
                hit.dead_at = round(time.time())
                socketio.emit("monster_dead", hit.to_dict())

        if not hasattr(hitter, "attack"):
            def send_spell_ready():
                socketio.emit("spell_ready", [hitter.id, spell_id])

            socketio.start_background_task(
                lambda: (time.sleep(spell_cooldown), send_spell_ready())
            )


def on_player_hit(
    hittertype, player_id, players, socketio, hitter_id, monsters, targettype
):
    if hittertype == "player":
        if targettype == "player":
            if int(player_id) in players and int(hitter_id) in players:
                hit = players[int(player_id)]
                hitter = players[int(hitter_id)]
                process_hit(hit, hitter, socketio, "player", players)
        elif (
            targettype == "monster"
            and str(player_id) in monsters
            and int(hitter_id) in players
        ):
            hit = monsters[str(player_id)]
            hitter = players[int(hitter_id)]
            hitter_pid = int(hitter_id)
            existing_threat = hit.threats.get(hitter_pid, [0, 0])[0]
            hit.threats[hitter_pid] = [existing_threat + 2, time.time()]
            process_hit(hit, hitter, socketio, "monster", monsters)
    else:
        if int(player_id) in players and str(hitter_id) in monsters:
            hit = players[int(player_id)]
            hitter = monsters[str(hitter_id)]
            process_hit(hit, hitter, socketio, "player", players)


def on_respawn(players, id, socketio):
    pid = int(id)
    if pid in players:
        player = players[pid]
        player.position = {"x": 0, "y": 0, "z": 0}
        player.rotation = {"xr": 0, "yr": 0, "zr": 0}
        player.hp = player.totalhp
        player.alive = True
        player.last_hit = None
        socketio.emit(
            "render_players", {p_id: p.to_dict() for p_id, p in players.items()}
        )
