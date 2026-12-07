import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import main
from character import Character
from monster import Monster


class TestFlaskRoutesAndLoop(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.users_path = Path(self.tmpdir.name) / "users.json"
        self.users_path.write_text(
            json.dumps(
                {
                    "existing": {
                        "id": 0,
                        "pos": {"x": 0, "y": 0, "z": 0},
                        "rot": {"xr": 0, "yr": 0, "zr": 0},
                        "hp": 10,
                        "totalhp": 10,
                        "modelpath": "/static/models/player.glb",
                    }
                }
            ),
            encoding="utf-8",
        )
        main.players.clear()
        main.client_ids.clear()
        main.app.config["TESTING"] = True
        self.client = main.app.test_client()

    def tearDown(self):
        main.players.clear()
        main.client_ids.clear()
        self.tmpdir.cleanup()

    def test_index_renders(self):
        resp = self.client.get("/")
        self.assertEqual(resp.status_code, 200)

    def test_signup_creates_user_with_modelpath_and_redirects(self):
        with patch.object(main, "USERS_FILE", self.users_path):
            resp = self.client.post(
                "/signup",
                data={"username": "new_hero", "client_id": "cid-123"},
                follow_redirects=False,
            )
            self.assertEqual(resp.status_code, 302)
            self.assertIn("/game", resp.location)
            saved = json.loads(self.users_path.read_text(encoding="utf-8"))
            self.assertIn("new_hero", saved)
            self.assertEqual(saved["new_hero"]["modelpath"], "/static/models/player.glb")

    def test_signup_rejects_duplicate_or_blank_username(self):
        with patch.object(main, "USERS_FILE", self.users_path):
            dup = self.client.post(
                "/signup",
                data={"username": "existing", "client_id": "cid-1"},
                follow_redirects=True,
            )
            self.assertIn(b"Username already exists", dup.data)

            blank = self.client.post(
                "/signup",
                data={"username": "   ", "client_id": "cid-2"},
                follow_redirects=True,
            )
            self.assertIn(b"Username is required", blank.data)

    def test_login_prevents_session_overwrite_when_already_online(self):
        main.players[0] = Character(
            0,
            {"x": 0, "y": 0, "z": 0},
            {"xr": 0, "yr": 0, "zr": 0},
            10,
            10,
            "existing",
            "/static/models/player.glb",
        )
        with patch.object(main, "USERS_FILE", self.users_path):
            resp = self.client.post(
                "/login",
                data={"username": "existing", "client_id": "cid-9"},
                follow_redirects=True,
            )
            self.assertIn(b"already logged in", resp.data)
            game_resp = self.client.get("/game", follow_redirects=False)
            self.assertEqual(game_resp.status_code, 302)

    def test_login_and_game_route(self):
        unauth = self.client.get("/game", follow_redirects=False)
        self.assertEqual(unauth.status_code, 302)

        with patch.object(main, "USERS_FILE", self.users_path):
            login_resp = self.client.post(
                "/login",
                data={"username": "existing", "client_id": "cid-10"},
                follow_redirects=False,
            )
            self.assertEqual(login_resp.status_code, 302)
            self.assertIn("/game", login_resp.location)

        game_resp = self.client.get("/game")
        self.assertEqual(game_resp.status_code, 200)

    def test_max_threat_handles_empty_and_ties_by_distance(self):
        monster = Monster(
            "Wolf",
            10,
            10,
            2,
            5,
            1,
            {"x": 0, "y": 0, "z": 0},
            {"xr": 0, "yr": 0, "zr": 0},
            20,
            40,
            1,
            "wolf",
            "/static/models/wolf.glb",
        )
        monster.threats[999] = [5, 100.0]
        self.assertIsNone(main.max_threat(monster))

        main.players[1] = Character(
            1, {"x": 10, "y": 0, "z": 0}, {"xr": 0, "yr": 0, "zr": 0}, 10, 10, "far", "m"
        )
        main.players[2] = Character(
            2, {"x": 2, "y": 0, "z": 0}, {"xr": 0, "yr": 0, "zr": 0}, 10, 10, "near", "m"
        )
        monster.threats = {1: [5, 100.0], 2: [5, 100.0]}
        self.assertEqual(main.max_threat(monster), 2)

    def test_socketio_connect_requires_session_cookie(self):
        unauth_socket = main.socketio.test_client(main.app, flask_test_client=self.client)
        self.assertFalse(unauth_socket.is_connected())

        with patch.object(main, "USERS_FILE", self.users_path), patch(
            "main.on_connect"
        ) as mock_on_connect:
            self.client.post(
                "/login",
                data={"username": "existing", "client_id": "cid-11"},
                follow_redirects=False,
            )
            auth_socket = main.socketio.test_client(
                main.app, flask_test_client=self.client
            )
            self.assertTrue(auth_socket.is_connected())
            mock_on_connect.assert_called_once()
            self.assertEqual(mock_on_connect.call_args[0][1], 0)
            auth_socket.disconnect()


if __name__ == "__main__":
    unittest.main()
