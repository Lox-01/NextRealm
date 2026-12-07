import math
import time

from character import Character


class Monster(Character):
    def __init__(
        self,
        name,
        hp,
        totalhp,
        attack,
        arange,
        cooldown,
        origin,
        rotation,
        aggrorange,
        followrange,
        speed,
        id,
        modelpath,
    ):
        super().__init__(
            id, origin.copy(), rotation.copy(), hp, totalhp, name, modelpath
        )
        self.attack = attack
        self.arange = arange
        self.cooldown = cooldown
        self.origin = origin
        self.orotation = rotation
        self.aggrorange = aggrorange
        self.followrange = followrange
        self.speed = speed
        self.target = None
        self.threats = {}
        self.dead_at = None

    @staticmethod
    def distance_between(pos_a, pos_b):
        """Return Euclidean distance between two {x, y, z} position dicts."""
        return math.sqrt(
            (pos_a["x"] - pos_b["x"]) ** 2
            + (pos_a["y"] - pos_b["y"]) ** 2
            + (pos_a["z"] - pos_b["z"]) ** 2
        )

    def is_in_arange(self, player):
        return self.arange >= self.distance_between(self.position, player.position)

    def is_in_aggrorange(self, player):
        return self.aggrorange >= self.distance_between(self.position, player.position)

    def is_in_followrange(self):
        return self.followrange >= self.distance_between(self.origin, self.position)

    def decay_threat(self, player):
        if player.id not in self.threats:
            return

        curr = time.time()
        threat = self.threats[player.id]
        if curr - threat[1] > 2:
            threat[0] = round(threat[0] - 0.2, 2)
            threat[1] = curr
        if threat[0] <= 0:
            del self.threats[player.id]

    def _face_direction(self, direction):
        self.rotation["yr"] = math.atan2(direction["x"], direction["z"])
        self.rotation["xr"] = math.atan2(
            direction["y"], math.hypot(direction["x"], direction["z"])
        )

    def _move_towards(self, target_pos, target_rot):
        direction = {
            axis: target_pos[axis] - self.position[axis] for axis in ("x", "y", "z")
        }
        distance = math.sqrt(sum(value**2 for value in direction.values()))
        if distance > 0:
            for axis, value in direction.items():
                direction[axis] = value / distance
                self.position[axis] += direction[axis] * self.speed
            self._face_direction(direction)
            if distance <= self.speed:
                self.position = target_pos.copy()
                self.rotation = target_rot.copy()

    def move_to_origin(self):
        self._move_towards(self.origin, self.orotation)

    def move_to_player(self, player):
        self._move_towards(player.position, player.rotation)

    def turn_to_player(self, player):
        direction = {
            axis: player.position[axis] - self.position[axis]
            for axis in ("x", "y", "z")
        }
        self._face_direction(direction)

    def try_respawn(self, socketio):
        if self.dead_at and round(time.time()) - self.dead_at >= 15:
            self.dead_at = None
            self.hp = self.totalhp
            self.alive = True
            self.position = self.origin.copy()
            self.rotation = self.orotation.copy()
            socketio.emit("monster_position_update", self.to_dict())

    def to_dict(self):
        base_dict = super().to_dict()
        base_dict.update(
            {
                "attack": self.attack,
                "arange": self.arange,
                "cooldown": self.cooldown,
                "origin": self.origin,
                "aggrorange": self.aggrorange,
                "followrange": self.followrange,
                "speed": self.speed,
                "threats": self.threats,
                "modelpath": self.modelpath,
            }
        )
        return base_dict
