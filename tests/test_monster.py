# //python
import unittest
from unittest.mock import patch
from character import Character
from monster import Monster
import time


class TestMonster(unittest.TestCase):
    def setUp(self):
        self.monster = Monster(
            name="Goblin",
            hp=100,
            totalhp=150,
            attack=15,
            arange=20,
            cooldown=3,
            origin={"x": 0, "y": 0, "z": 0},
            rotation={"yr": 0, "xr": 0},
            aggrorange=30,
            followrange=50,
            speed=5,
            id=123,
            modelpath="/static/models/wolf.glb",
        )
        self.player = Character(
            id=321,
            position={"x": 10, "y": 10, "z": 10},
            rotation={"yr": 90, "xr": 0},
            hp=80,
            totalhp=80,
            name="TestPlayer",
            modelpath="/static/models/player.glb",
        )

    def test_is_in_arange_true(self):
        self.assertTrue(self.monster.is_in_arange(self.player))

    def test_is_in_arange_false(self):
        self.player.position = {"x": 30, "y": 30, "z": 30}
        self.assertFalse(self.monster.is_in_arange(self.player))

    def test_is_in_aggrorange_true(self):
        self.assertTrue(self.monster.is_in_aggrorange(self.player))

    def test_is_in_aggrorange_false(self):
        self.player.position = {"x": 50, "y": 50, "z": 50}
        self.assertFalse(self.monster.is_in_aggrorange(self.player))

    def test_is_in_followrange_true(self):
        self.monster.position = {"x": 5, "y": 5, "z": 5}
        self.assertTrue(self.monster.is_in_followrange())

    def test_is_in_followrange_false(self):
        self.monster.position = {"x": 60, "y": 60, "z": 60}
        self.assertFalse(self.monster.is_in_followrange())

    def test_decay_threat(self):
        self.monster.threats[self.player.id] = [1.0, time.time() - 3]
        self.monster.decay_threat(self.player)
        self.assertIn(self.player.id, self.monster.threats)
        self.assertEqual(self.monster.threats[self.player.id][0], 0.8)

    def test_decay_threat_removes_elapsed_threat_at_zero(self):
        self.monster.threats[self.player.id] = [0.1, time.time() - 3]
        self.monster.decay_threat(self.player)
        self.assertNotIn(self.player.id, self.monster.threats)

    def test_decay_threat_ignores_other_player(self):
        self.monster.threats[999] = [1.0, time.time() - 3]
        self.monster.decay_threat(self.player)
        self.assertIn(999, self.monster.threats)

    def test_move_to_origin_not_moved(self):
        self.monster.move_to_origin()
        self.assertEqual(self.monster.position, self.monster.origin)
        self.assertEqual(self.monster.rotation, self.monster.orotation)

    def test_move_to_origin_snaps_near_destination(self):
        self.monster.position = {"x": 1, "y": 0, "z": 0}
        self.monster.move_to_origin()
        self.assertEqual(self.monster.position, self.monster.origin)

    def test_move_to_player(self):
        self.monster.move_to_player(self.player)
        self.assertGreater(self.monster.position["x"], 0)
        self.assertGreater(self.monster.position["y"], 0)
        self.assertGreater(self.monster.position["z"], 0)
        self.assertNotEqual(self.monster.rotation["yr"], 0)

    def test_move_to_player_snaps_near_destination(self):
        self.monster.position = {"x": 9, "y": 10, "z": 10}
        self.monster.move_to_player(self.player)
        self.assertEqual(self.monster.position, self.player.position)

    def test_turn_to_player_updates_rotation(self):
        self.monster.turn_to_player(self.player)
        self.assertNotEqual(self.monster.rotation["yr"], 0)

    def test_try_respawn_waits_until_15_seconds(self):
        class FakeSocket:
            def __init__(self):
                self.events = []

            def emit(self, event, data):
                self.events.append((event, data))

        socket = FakeSocket()
        self.monster.alive = False
        self.monster.hp = 0
        self.monster.position = {"x": 15, "y": 0, "z": 15}
        self.monster.dead_at = 100

        with patch("monster.time.time", return_value=110):
            self.monster.try_respawn(socket)
        self.assertFalse(self.monster.alive)
        self.assertEqual(socket.events, [])

        with patch("monster.time.time", return_value=115):
            self.monster.try_respawn(socket)
        self.assertTrue(self.monster.alive)
        self.assertEqual(self.monster.hp, self.monster.totalhp)
        self.assertEqual(self.monster.position, self.monster.origin)
        self.assertIsNone(self.monster.dead_at)
        self.assertEqual(len(socket.events), 1)
        self.assertEqual(socket.events[0][0], "monster_position_update")

    def test_to_dict(self):
        result = {
            "id": 123,
            "alive": True,
            "hp": 100,
            "totalhp": 150,
            "pos": {"x": 0, "y": 0, "z": 0},
            "rot": {"yr": 0, "xr": 0},
            "name": "Goblin",
            "attack": 15,
            "arange": 20,
            "cooldown": 3,
            "origin": {"x": 0, "y": 0, "z": 0},
            "aggrorange": 30,
            "followrange": 50,
            "speed": 5,
            "threats": {},
            "modelpath": "/static/models/wolf.glb",
        }
        self.assertEqual(self.monster.to_dict(), result)


if __name__ == "__main__":
    unittest.main()
# //
