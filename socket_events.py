import json
import math
import time
from datetime import datetime, timedelta
from pathlib import Path

from character import Character
from monster import Monster

BASE_DIR = Path(__file__).resolve().parent
USERS_FILE = BASE_DIR / "data" / "users.json"
ABILITIES_FILE = BASE_DIR / "data" / "abilities.json"


def load_abilities(abilities_path=ABILITIES_FILE):
    """Load ability definitions from JSON."""
    path = Path(abilities_path)
    if not path.exists():
        return {
            "1": {
                "name": "Basic Strike",
                "type": "damage",
                "power": 2,
                "threat": 2,
                "range": 6,
                "cooldown": 2,
                "requires_target": True,
                "allow_self": False,
            }
        }
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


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


def _emit_entity_state(socketio, entity_type, entity_dict):
    event_name = "render_players" if entity_type == "player" else "render_monsters"
    socketio.emit(
        event_name,
        {eid: entity.to_dict() for eid, entity in entity_dict.items()},
    )


def _schedule_spell_ready(socketio, caster, spell_id, cooldown_seconds):
    def send_spell_ready():
        socketio.emit("spell_ready", [caster.id, spell_id])

    socketio.start_background_task(
        lambda: (time.sleep(cooldown_seconds), send_spell_ready())
    )


def process_hit(hit, hitter, socketio, entity_type, entity_dict):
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
        _emit_entity_state(socketio, entity_type, entity_dict)
        if was_alive and not hit.alive:
            if entity_type == "player":
                socketio.emit("player_dead", hit.to_dict())
            else:
                hit.dead_at = round(time.time())
                socketio.emit("monster_dead", hit.to_dict())

        if not hasattr(hitter, "attack"):
            _schedule_spell_ready(socketio, hitter, "1", 2)


def _cast_player_ability(
    caster, target, target_type, target_dict, socketio, spell_id, ability
):
    if not caster.alive:
        return
    now = datetime.now()
    cooldown = float(ability.get("cooldown", 2))
    last_used = caster.spell_last_used.get(spell_id)
    if last_used and now - last_used < timedelta(seconds=cooldown):
        socketio.emit(
            "ability_failed",
            {"spell_id": spell_id, "reason": "on_cooldown"},
            to=caster.name,
        )
        return

    if target is None or not target.alive:
        socketio.emit(
            "ability_failed",
            {"spell_id": spell_id, "reason": "invalid_target"},
            to=caster.name,
        )
        return

    max_range = float(ability.get("range", 6))
    if Monster.distance_between(caster.position, target.position) > max_range:
        socketio.emit(
            "ability_failed",
            {"spell_id": spell_id, "reason": "out_of_range"},
            to=caster.name,
        )
        return

    power = int(ability.get("power", 2))
    caster.spell_last_used[spell_id] = now
    caster.last_hit = now

    if ability.get("type") == "heal":
        target.heal(power)
        _emit_entity_state(socketio, "player", target_dict)
    else:
        if target_type == "monster":
            threat_gain = int(ability.get("threat", power))
            existing_threat = target.threats.get(caster.id, [0, 0])[0]
            target.threats[caster.id] = [existing_threat + threat_gain, time.time()]
        was_alive = target.alive
        target.decrease_hp(power)
        _emit_entity_state(socketio, target_type, target_dict)
        if was_alive and not target.alive:
            if target_type == "player":
                socketio.emit("player_dead", target.to_dict())
            else:
                target.dead_at = round(time.time())
                socketio.emit("monster_dead", target.to_dict())

    _schedule_spell_ready(socketio, caster, spell_id, cooldown)


def on_player_hit(
    hittertype,
    player_id,
    players,
    socketio,
    hitter_id,
    monsters,
    targettype,
    spell_id="1",
    abilities=None,
):
    if hittertype == "player":
        try:
            caster_pid = int(hitter_id)
        except (TypeError, ValueError):
            return
        if caster_pid not in players:
            return
        caster = players[caster_pid]
        ability_map = abilities if abilities is not None else load_abilities()
        spell_key = str(spell_id)
        ability = ability_map.get(spell_key)
        if not ability:
            socketio.emit(
                "ability_failed",
                {"spell_id": spell_key, "reason": "unknown_ability"},
                to=caster.name,
            )
            return

        if ability.get("type") == "heal":
            target_player = None
            if targettype == "player" and player_id is not None:
                try:
                    target_player = players.get(int(player_id))
                except (TypeError, ValueError):
                    target_player = None
            if target_player is None and ability.get("allow_self"):
                target_player = caster
            _cast_player_ability(
                caster, target_player, "player", players, socketio, spell_key, ability
            )
            return

        if targettype == "player" and player_id is not None:
            try:
                target_pid = int(player_id)
            except (TypeError, ValueError):
                target_pid = None
            target = players.get(target_pid) if target_pid is not None else None
            if target is caster:
                target = None
            _cast_player_ability(
                caster, target, "player", players, socketio, spell_key, ability
            )
        elif targettype == "monster" and player_id is not None:
            target = monsters.get(str(player_id))
            _cast_player_ability(
                caster, target, "monster", monsters, socketio, spell_key, ability
            )
        else:
            _cast_player_ability(
                caster, None, "monster", monsters, socketio, spell_key, ability
            )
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
        player.spell_last_used.clear()
        socketio.emit(
            "render_players", {p_id: p.to_dict() for p_id, p in players.items()}
        )
