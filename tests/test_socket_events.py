import json
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path

from character import Character
from monster import Monster
from socket_events import (
    load_users,
    on_connect,
    on_new_msg,
    on_offline,
    on_player_hit,
    on_player_move,
    on_respawn,
    process_hit,
)


class FakeSocket:
    def __init__(self):
        self.events = []
        self.targeted_events = []
        self.background_tasks = []

    def emit(self, event, data, **kwargs):
        if kwargs:
            self.targeted_events.append((event, data, kwargs))
        else:
            self.events.append((event, data))

    def start_background_task(self, fn):
        self.background_tasks.append(fn)


class TestSocketMessages(unittest.TestCase):
    def setUp(self):
        self.socket = FakeSocket()
        self.player = Character(
            1,
            {"x": 0, "y": 0, "z": 0},
            {"xr": 0, "yr": 0, "zr": 0},
            10,
            10,
            "alice",
            "/static/models/player.glb",
        )
        self.players = {1: self.player}

    def test_private_message_targets_recipient_and_sender_only(self):
        on_new_msg(["/pm alice hello there", "bob"], self.players, self.socket)
        self.assertEqual(self.socket.events, [])
        self.assertEqual(
            self.socket.targeted_events,
            [
                ("private_msg", ["hello there", "alice", "bob"], {"to": "alice"}),
                ("private_msg", ["hello there", "alice", "bob"], {"to": "bob"}),
            ],
        )

    def test_private_message_to_self_emits_once(self):
        on_new_msg(["/pm alice note to self", "alice"], self.players, self.socket)
        self.assertEqual(
            self.socket.targeted_events,
            [("private_msg", ["note to self", "alice", "alice"], {"to": "alice"})],
        )

    def test_private_message_requires_body(self):
        on_new_msg(["/pm alice", "bob"], self.players, self.socket)
        self.assertEqual(
            self.socket.targeted_events,
            [("pm_fail", "bob", {"to": "bob"})],
        )

    def test_private_message_unknown_target_fails(self):
        on_new_msg(["/pm charlie hi", "bob"], self.players, self.socket)
        self.assertEqual(
            self.socket.targeted_events,
            [("pm_fail", "bob", {"to": "bob"})],
        )

    def test_empty_message_is_ignored(self):
        on_new_msg(["   ", "bob"], self.players, self.socket)
        self.assertEqual(self.socket.events, [])
        self.assertEqual(self.socket.targeted_events, [])

    def test_public_message(self):
        on_new_msg(["hello", "bob"], self.players, self.socket)
        self.assertEqual(self.socket.events, [("append_msg", ["hello", "bob"])])


class TestSocketGameplay(unittest.TestCase):
    def setUp(self):
        self.socket = FakeSocket()
        self.player = Character(
            1,
            {"x": 0.0, "y": 0.0, "z": 0.0},
            {"xr": 0.0, "yr": 0.0, "zr": 0.0},
            10,
            10,
            "alice",
            "/static/models/player.glb",
        )
        self.monster = Monster(
            name="Wolf",
            hp=4,
            totalhp=10,
            attack=5,
            arange=5,
            cooldown=1,
            origin={"x": 0.0, "y": 0.0, "z": 0.0},
            rotation={"xr": 0.0, "yr": 0.0, "zr": 0.0},
            aggrorange=20,
            followrange=40,
            speed=0.5,
            id="wolf",
            modelpath="/static/models/wolf.glb",
        )
        self.players = {1: self.player}
        self.monsters = {"wolf": self.monster}

    def test_load_users_seeds_from_example_when_missing(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            example_path = Path(tmpdir) / "users.example.json"
            users_path = Path(tmpdir) / "users.json"
            example_path.write_text(
                json.dumps({"seed": {"id": 0, "hp": 10, "totalhp": 10}}),
                encoding="utf-8",
            )
            loaded = load_users(users_path)
            self.assertIn("seed", loaded)
            self.assertTrue(users_path.exists())

    def test_connect_and_offline_lifecycle(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            users_path = Path(tmpdir) / "users.json"
            users_path.write_text(
                json.dumps(
                    {
                        "alice": {
                            "id": 1,
                            "pos": {"x": 1, "y": 0, "z": 2},
                            "rot": {"xr": 0, "yr": 0, "zr": 0},
                            "hp": 10,
                            "totalhp": 10,
                        }
                    }
                ),
                encoding="utf-8",
            )
            players = {}
            client_ids = ["cid-1"]
            on_connect(self.socket, "1", players, self.monsters, users_path=users_path)
            self.assertIn(1, players)
            self.assertEqual(players[1].modelpath, "/static/models/player.glb")
            self.assertEqual(
                [e[0] for e in self.socket.events],
                ["render_players", "render_monsters"],
            )

            players[1].position["x"] = 9
            self.monster.threats[1] = [4, 100.0]
            on_offline(
                "1",
                players,
                self.socket,
                "cid-1",
                client_ids,
                self.monsters,
                users_path=users_path,
            )
            self.assertNotIn(1, players)
            self.assertEqual(client_ids, [])
            self.assertNotIn(1, self.monster.threats)
            saved = json.loads(users_path.read_text(encoding="utf-8"))
            self.assertEqual(saved["alice"]["pos"]["x"], 9)

            # Calling offline again for missing player should not raise KeyError
            on_offline(
                "1",
                players,
                self.socket,
                "cid-1",
                client_ids,
                self.monsters,
                users_path=users_path,
            )

    def test_on_player_move_and_dead_guard(self):
        on_player_move({"id": "1", "keys": ["w", "a"]}, self.players, self.socket)
        self.assertGreater(self.player.position["z"], 0)
        self.assertGreater(self.player.rotation["yr"], 0)
        self.assertEqual(self.socket.events[-1][0], "render_players")

        self.player.alive = False
        pos_before = self.player.position.copy()
        on_player_move({"id": "1", "keys": ["w", "s", "q", "e", "d"]}, self.players, self.socket)
        self.assertEqual(self.player.position, pos_before)

    def test_player_kills_monster_emits_monster_dead_and_sets_dead_at(self):
        on_player_hit(
            "player", "wolf", self.players, self.socket, "1", self.monsters, "monster"
        )
        self.assertEqual(self.monster.hp, 2)
        self.assertIn(1, self.monster.threats)
        self.assertEqual(self.monster.threats[1][0], 2)

        # Second hit within cooldown is ignored
        on_player_hit(
            "player", "wolf", self.players, self.socket, "1", self.monsters, "monster"
        )
        self.assertEqual(self.monster.hp, 2)

        # Expire cooldown and deliver lethal hit
        self.player.spell_last_used["1"] = datetime.now() - timedelta(seconds=3)
        on_player_hit(
            "player", "wolf", self.players, self.socket, "1", self.monsters, "monster"
        )
        self.assertEqual(self.monster.hp, 0)
        self.assertFalse(self.monster.alive)
        self.assertIsNotNone(self.monster.dead_at)
        event_names = [e[0] for e in self.socket.events]
        self.assertIn("monster_dead", event_names)

    def test_range_validation_and_independent_ability_cooldowns(self):
        self.monster.position = {"x": 12.0, "y": 0.0, "z": 0.0}
        # Basic Strike (range 6) is out of range at distance 12
        on_player_hit(
            "player", "wolf", self.players, self.socket, "1", self.monsters, "monster", spell_id="1"
        )
        self.assertEqual(self.monster.hp, 4)
        self.assertEqual(
            self.socket.targeted_events[-1],
            ("ability_failed", {"spell_id": "1", "reason": "out_of_range"}, {"to": "alice"}),
        )

        # Arcane Bolt (range 18) succeeds at distance 12
        on_player_hit(
            "player", "wolf", self.players, self.socket, "1", self.monsters, "monster", spell_id="2"
        )
        self.assertEqual(self.monster.hp, 1)

        # Casting Arcane Bolt again immediately fails with on_cooldown
        on_player_hit(
            "player", "wolf", self.players, self.socket, "1", self.monsters, "monster", spell_id="2"
        )
        self.assertEqual(
            self.socket.targeted_events[-1],
            ("ability_failed", {"spell_id": "2", "reason": "on_cooldown"}, {"to": "alice"}),
        )

    def test_mend_heals_self_and_provoke_adds_high_threat(self):
        self.player.hp = 5
        on_player_hit(
            "player", "wolf", self.players, self.socket, "1", self.monsters, "monster", spell_id="3"
        )
        self.assertEqual(self.player.hp, 9)

        on_player_hit(
            "player", "wolf", self.players, self.socket, "1", self.monsters, "monster", spell_id="4"
        )
        self.assertEqual(self.monster.threats[1][0], 6)
        self.assertEqual(self.monster.hp, 3)

    def test_monster_attack_uses_monster_attack_and_emits_player_dead(self):
        self.player.hp = 5
        process_hit(self.player, self.monster, self.socket, "player", self.players)
        self.assertEqual(self.player.hp, 0)
        self.assertFalse(self.player.alive)
        self.assertIn("player_dead", [e[0] for e in self.socket.events])
        # Monster attacks should not schedule player spell_ready tasks
        self.assertEqual(self.socket.background_tasks, [])

    def test_on_respawn_resets_player(self):
        self.player.position = {"x": 5, "y": 2, "z": 5}
        self.player.hp = 0
        self.player.alive = False
        self.player.last_hit = datetime.now()
        on_respawn(self.players, "1", self.socket)
        self.assertEqual(self.player.position, {"x": 0, "y": 0, "z": 0})
        self.assertEqual(self.player.hp, self.player.totalhp)
        self.assertTrue(self.player.alive)
        self.assertIsNone(self.player.last_hit)
        self.assertEqual(self.socket.events[-1][0], "render_players")


if __name__ == "__main__":
    unittest.main()
