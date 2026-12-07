import unittest
from character import Character


class TestCharacter(unittest.TestCase):

    def setUp(self):
        """Set up a Character instance for testing."""
        self.character = Character(
            id="char1",
            position={"x": 0, "y": 0, "z": 0},
            rotation={"xr": 0, "yr": 0, "zr": 0},
            hp=100,
            totalhp=150,
            name="TestCharacter",
            modelpath="/static/models/player.glb",
        )

    def test_update_position(self):
        """Test updating the position of the character."""
        new_position = {"x": 5, "y": 10, "z": -3}
        self.character.update_position(new_position)
        self.assertEqual(self.character.position, new_position)

    def test_update_rotation(self):
        """Test updating the rotation of the character."""
        new_rotation = {"xr": 45, "yr": 30, "zr": 90}
        self.character.update_rotation(new_rotation)
        self.assertEqual(self.character.rotation, new_rotation)

    def test_decrease_hp(self):
        """Test decreasing the character's HP."""
        self.character.decrease_hp(30)
        self.assertEqual(self.character.hp, 70)

        # Test decreasing HP below zero
        self.character.decrease_hp(100)
        self.assertEqual(self.character.hp, 0)

    def test_decrease_hp_marks_character_dead_at_zero(self):
        """Test that the character is marked as dead when HP reaches zero."""
        self.character.decrease_hp(150)
        self.assertEqual(self.character.hp, 0)
        self.assertFalse(self.character.alive)

    def test_decrease_hp_rejects_negative_amount(self):
        """Test that decreasing HP by a negative amount raises an error."""
        with self.assertRaises(ValueError):
            self.character.decrease_hp(-1)
        self.assertEqual(self.character.hp, 100)

    def test_initial_hp_at_zero_is_dead(self):
        """Test that a character with initial HP of zero is dead."""
        character = Character("dead", {"x": 0, "y": 0, "z": 0}, {"xr": 0, "yr": 0, "zr": 0}, 0, 100, "Dead", "model.glb")
        self.assertFalse(character.alive)

    def test_heal_restores_up_to_totalhp(self):
        self.character.heal(20)
        self.assertEqual(self.character.hp, 120)
        self.character.heal(100)
        self.assertEqual(self.character.hp, 150)

    def test_heal_ignores_dead_and_rejects_negative(self):
        with self.assertRaises(ValueError):
            self.character.heal(-5)
        self.character.decrease_hp(150)
        self.character.heal(20)
        self.assertEqual(self.character.hp, 0)
        self.assertFalse(self.character.alive)

    def test_to_dict(self):
        """Test converting the character to a dictionary."""
        character_dict = self.character.to_dict()
        expected_dict = {
            "id": "char1",
            "hp": 100,
            "totalhp": 150,
            "pos": {"x": 0, "y": 0, "z": 0},
            "rot": {"xr": 0, "yr": 0, "zr": 0},
            "alive": True,
            "name": "TestCharacter",
            "modelpath": "/static/models/player.glb",
        }
        self.assertEqual(character_dict, expected_dict)


if __name__ == "__main__":
    unittest.main()
