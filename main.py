import json
import mimetypes
import os
import threading
import time
from pathlib import Path

from assets_blueprint import assets_blueprint
from flask import Flask, flash, redirect, render_template, request, session, url_for
from flask_socketio import SocketIO, join_room  # type: ignore
from monster import Monster
from socket_events import (
    USERS_FILE,
    load_users,
    on_connect,
    on_debug,
    on_new_msg,
    on_offline,
    on_player_hit,
    on_player_move,
    on_respawn,
    save_users,
)

BASE_DIR = Path(__file__).resolve().parent
MONS_FILE = BASE_DIR / "data" / "mons.json"

mimetypes.add_type("application/javascript", ".js")
app = Flask(
    __name__,
    static_url_path="/static",
    static_folder="static",
    template_folder="templates",
)
app.config["SECRET_KEY"] = os.getenv("SECRET_KEY") or os.urandom(32)

# Provide Vite context processors and static assets directory.
app.register_blueprint(assets_blueprint)

default_cors_origins = [
    "http://45.90.12.32:6052",
    "http://localhost:6052",
    "http://127.0.0.1:6052",
]
cors_env = os.getenv("CORS_ALLOWED_ORIGINS")
cors_origins = (
    [origin.strip() for origin in cors_env.split(",") if origin.strip()]
    if cors_env
    else default_cors_origins
)

socketio = SocketIO(app, cors_allowed_origins=cors_origins)

players = {}
monsters = {}
client_ids = []
state_lock = threading.Lock()


def load_monsters(mons_path=MONS_FILE):
    """Load monster definitions from JSON into a dictionary of Monster objects."""
    loaded = {}
    path = Path(mons_path)
    if path.exists():
        with open(path, "r", encoding="utf-8") as f:
            tempmons = json.load(f)
        for mon, tm in tempmons.items():
            loaded[mon] = Monster(
                tm["name"],
                tm["totalhp"],
                tm["totalhp"],
                tm["attack"],
                tm["arange"],
                tm["cooldown"],
                tm["origin"],
                tm["rotation"],
                tm["aggrorange"],
                tm["followrange"],
                tm["speed"],
                mon,
                tm["modelpath"],
            )
    return loaded


monsters.update(load_monsters())


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/signup", methods=["POST"])
def signup():
    username = request.form.get("username", "").strip()
    client_id = request.form.get("client_id", "")
    if not username:
        flash("Username is required", "error")
        return redirect(url_for("index"))
    if client_id and client_id not in client_ids:
        client_ids.append(client_id)

    users = load_users(USERS_FILE)
    if users is not None:
        if username not in users:
            permid = max((user["id"] for user in users.values()), default=-1) + 1
            users[username] = {
                "id": permid,
                "pos": {"x": 0, "y": 0, "z": 0},
                "rot": {"xr": 0, "yr": 0, "zr": 0},
                "hp": 50,
                "totalhp": 50,
                "modelpath": "/static/models/player.glb",
            }
            save_users(users, USERS_FILE)
            session["id"] = users[username]["id"]
            session["username"] = username
            return redirect(url_for("game"))
        else:
            flash("Username already exists", "error")
            return redirect(url_for("index"))
    else:
        flash("An error occurred, please try again later", "error")
        return redirect(url_for("index"))


@app.route("/login", methods=["POST"])
def login():
    username = request.form.get("username", "").strip()
    client_id = request.form.get("client_id", "")
    if not username:
        flash("Username is required", "error")
        return redirect(url_for("index"))
    if client_id and client_id not in client_ids:
        client_ids.append(client_id)

    users = load_users(USERS_FILE)
    if users is not None:
        if username not in users:
            flash("Username does not exist", "error")
            return redirect(url_for("index"))
        with state_lock:
            already_online = int(users[username]["id"]) in players
        if already_online:
            flash("You are already logged in somewhere", "error")
            return redirect(url_for("index"))
        session["id"] = users[username]["id"]
        session["username"] = username
        return redirect(url_for("game"))
    else:
        flash("An error occurred, please try again later", "error")
        return redirect(url_for("index"))


@app.route("/game")
def game():
    if "id" not in session:
        flash("You need to be signed in to access the game", "error")
        return redirect(url_for("index"))
    else:
        return render_template("game.html")


@socketio.on("connect")
def connect():
    player_id = session.get("id")
    if player_id is None:
        return False
    with state_lock:
        try:
            pid = int(player_id)
        except (TypeError, ValueError):
            return False
        on_connect(socketio, pid, players, monsters)
        if pid in players:
            join_room(players[pid].name)


@socketio.on("offline")
def offline(vals):
    player_id, client_id = vals[0], vals[1]
    with state_lock:
        on_offline(player_id, players, socketio, client_id, client_ids, monsters)


@socketio.on("player_keys")
def player_moved(data):
    with state_lock:
        on_player_move(data, players, socketio)


@socketio.on("new_msg")
def send_msg(vals):
    with state_lock:
        on_new_msg(vals, players, socketio)


@socketio.on("debug")
def debug(data):
    on_debug(data)


@socketio.on("player_hit")
def player_hit(ids):
    spell_id = str(ids[3]) if len(ids) > 3 else "1"
    with state_lock:
        on_player_hit(
            "player", ids[0], players, socketio, ids[1], monsters, ids[2], spell_id=spell_id
        )


@socketio.on("respawn")
def respawn(id):
    with state_lock:
        on_respawn(players, id, socketio)


def monster_to_origin(monster):
    monster.move_to_origin()
    socketio.emit("monster_position_update", monster.to_dict())


def monster_threats(monster):
    for player_id, player in list(players.items()):
        if monster.is_in_aggrorange(player):
            if player_id not in monster.threats:
                monster.threats[player_id] = [1, time.time()]
            else:
                monster.threats[player_id][1] = time.time()
        elif player_id in monster.threats:
            monster.decay_threat(player)


def monster_behavior(monster, monster_id):
    if not monster.threats:
        if monster.position != monster.origin:
            monster_to_origin(monster)
        return
    maxthreatid = max_threat(monster)
    if maxthreatid is None or maxthreatid not in players:
        if monster.position != monster.origin:
            monster_to_origin(monster)
        return
    target = players[maxthreatid]
    if monster.is_in_arange(target):
        on_player_hit(
            "monster", maxthreatid, players, socketio, monster_id, monsters, "player"
        )
        monster.turn_to_player(target)
    elif monster.is_in_aggrorange(target):
        monster.move_to_player(target)
        socketio.emit("monster_position_update", monster.to_dict())


def max_threat(monster):
    active_threats = {
        pid: threat for pid, threat in monster.threats.items() if pid in players
    }
    if not active_threats:
        return None
    maxthreat = max(active_threats.values(), key=lambda threat: threat[0])[0]
    candidates = [
        pid for pid, threat in active_threats.items() if threat[0] == maxthreat
    ]
    if len(candidates) > 1:
        return min(
            candidates,
            key=lambda pid: Monster.distance_between(
                monster.position, players[pid].position
            ),
        )
    return candidates[0]


def distance(monster, player):
    return Monster.distance_between(monster.position, player.position)


def game_loop():
    while True:
        with state_lock:
            for monster_id, monster in list(monsters.items()):
                if not monster.alive:
                    monster.try_respawn(socketio)
                    continue
                if not monster.is_in_followrange():
                    monster_to_origin(monster)
                    continue
                monster_threats(monster)
                monster_behavior(monster, monster_id)
            socketio.emit(
                "render_monsters",
                {pid: monster.to_dict() for pid, monster in monsters.items()},
            )
            socketio.emit(
                "render_players",
                {pid: player.to_dict() for pid, player in players.items()},
            )
        time.sleep(0.1)


if __name__ == "__main__":
    socketio.start_background_task(game_loop)
    socketio.run(app, host="0.0.0.0", port=6052, allow_unsafe_werkzeug=True)
