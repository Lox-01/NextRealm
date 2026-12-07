# Next Feature Plan: Class, Faction & Race Selection with Loadout Integration

## Why This Is the Best Next Logical Step

With the **Unified Game HUD & Range-Checked Combat** complete (documented in `LAST_FEATURE.md`), NextRealm now has:
- A medieval fantasy cartography minimap (`minimap.ts`)
- A target frame, 3D selection ring, and HUD feedback (`script.ts`, `templates/game.html`)
- A data-driven ability engine (`data/abilities.json`, `socket_events.py`, `character.py`) and 4-slot hotbar

The missing piece connecting all of this to the world vision in `design.txt` is **identity and progression differentiation**: right now, every player signs up with identical `50` HP and the exact same 4 abilities. `design.txt` already defines the factions, races, and classes (`Arcanists`, `Sentinels`, `Pathfinders`, `Mystics`, `Quickblades`).

Implementing **Class, Faction & Race Selection** builds directly on `data/abilities.json`, `data/users.example.json`, and `#hotbar` without throwing away any existing work.

---

## Scope of the Feature

### 1. Data-Driven Archetype Definitions (`data/classes.json`)
- Define starter classes mapped from `design.txt` (for example: **Arcanist / Pyromancer**, **Sentinel / Vanguard**, **Mystic / Healer**, **Quickblade / Assassin**, **Pathfinder / Hunter**), plus factions (`Celestial Council`, `Terran Union`, `Shadow Alliance`) and their races.
- Give each class:
  - Base `totalhp` and movement/combat modifiers (or base attack/defense scaling)
  - Visual tint or model variant / nameplate badge
  - A curated 4-slot `abilities` loadout referencing IDs in `data/abilities.json` (extending `data/abilities.json` with class-flavored abilities like `Firebolt`, `Shield Bash`, `Quick Slash`, `Rejuvenate`, etc.).

### 2. Signup Selection UI & Persistence (`templates/index.html`, `signscript.ts`, `main.py`, `socket_events.py`)
- Extend the `/signup` form in `templates/index.html` with faction, race (filtered by faction), and class selectors, showing a brief preview of starting HP and abilities.
- Persist `faction`, `race`, `class_name`, and `abilities` on user records in `data/users.json` (with safe defaults in `data/users.example.json` and `on_connect()` so existing accounts like `test`/`test2` continue working seamlessly).
- Expose `class_name`, `faction`, `race`, and `abilities` in `Character.to_dict()` so the server enforces that a player can only cast abilities belonging to their class loadout.

### 3. Dynamic Hotbar & Character HUD (`templates/game.html`, `_blocks.scss`, `script.ts`)
- Populate `#hotbar` slot labels, icons, tooltips, and range metadata dynamically from the connected player's class ability list on `render_players` (or an initial `player_loadout` payload) instead of hardcoding slots `1`–`4` in `templates/game.html`.
- Add a compact **Player Unit Frame** (top-left, styled in the same parchment-and-bronze theme as `#target-frame` and `#minimap`) displaying the player's name, class/faction, and live HP bar.
- Show class/faction info in `#target-frame` when targeting another player.

---

## Suggested Implementation Order (on `feat/classes-and-factions`)
1. **Define `data/classes.json` & extend `data/abilities.json`**: Add starter classes, factions, races, and class-specific ability entries.
2. **Backend validation & persistence (`character.py`, `main.py`, `socket_events.py`)**: Store class/faction/race on signup, validate faction-race pairs, expose loadout in `Character`, and enforce ability ownership in `on_player_hit()`.
3. **Python tests (`tests/test_main.py`, `tests/test_character.py`, `tests/test_socket_events.py`)**: Test signup validation, default fallbacks for legacy user records, and unauthorized ability rejection.
4. **Signup UI & dynamic HUD (`templates/index.html`, `templates/game.html`, `_blocks.scss`, `signscript.ts`, `script.ts`)**: Wire faction→race filtering, dynamic hotbar rendering, and the player unit frame + Vitest tests.

## Follow-Up After This Feature
Once players have distinct classes, stats, and abilities, the next step is **Expanded World Terrain, Landmarks & Monster Encounters** (populating `data/mons.json` and `MinimapTerrainRect` regions so different factions/zones have distinct terrain and enemies on both the 3D scene and fantasy minimap).
