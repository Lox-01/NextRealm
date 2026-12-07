# Next Feature Plan: Unified Game HUD (Minimap Modernization, Target Frame, Range-Checked Combat & Multi-Ability Hotbar)

## Overview & Current State

NextRealm (`master`) now has a clean, strict-TypeScript, vulnerability-free foundation (`5eb9c45`):
- **Auth & session security**: Flask session cookie auth on `/game` and Socket.IO `connect()`, XSS-escaped chat, room-scoped `/pm`, and `state_lock` concurrency safety (`main.py`, `socket_events.py`).
- **3D client & build**: Strict TypeScript (`noImplicitAny`, `noUnusedLocals`, `noUnusedParameters`), Vite 8.4.1 build, clean `DamageNumber` lifecycle, and 72 passing tests (41 Python + 31 Vitest).
- **Existing remote branch (`origin/feature-minimap`, commit `50a00a9`)**: Contains an initial minimap implementation (`assets_source/scripts/src/minimap.ts`, `static/playerMarker.svg`, and hooks in `templates/game.html` and `assets_source/scripts/src/script.ts`).

### Important Git Note Before Implementing
`origin/feature-minimap` diverged from an older `master` (`0e998c5`) and includes later commits (`cb36644`–`80fcf7c`) that carry outdated `requirements.txt` (`pyramid`/`setuptools`), outdated `yarn.lock` (`ws` vulnerability), and pre-fix versions of `script.ts`, `character.ts`, `vite.config.js`, and tests. **Do not merge `origin/feature-minimap` directly.** Instead, extract and modernize only the minimap pieces (`minimap.ts`, `playerMarker.svg`, and the `#minimap` element/hooks) on top of current `master`.

---

## Audit of `origin/feature-minimap` (`50a00a9`) — Bugs & Required Fixes

Inspecting `origin/feature-minimap:assets_source/scripts/src/minimap.ts` and its `script.ts` integration revealed five concrete issues to fix while bringing it into `master`:

1. **Remote players never move on the minimap**
   - `script.ts` calls `minimap.addIcon(id, "blue", ...)` when another player spawns, but inside `animate()` it only calls `minimap.updateIcon(my_id, ...)`. Other players' icons stay frozen at `(0, 0)`.
   - **Fix**: Update every active player icon in `animate()` (or on `render_players` updates) and handle dead/respawned players consistently.

2. **Dead monsters vanish permanently after respawning**
   - `monster_dead` calls `minimap.removeIcon(monster.id)`, and `monster_position_update` / `respawn()` never re-adds the icon when the monster respawns 15 seconds later.
   - **Fix**: Either hide/toggle visibility on death and show on respawn, or re-add the icon in `monster_position_update` / `render_monsters` when `isalive` becomes `true`.

3. **Icon ID collisions between players and monsters**
   - `minimap.icons` is keyed by raw `id` (`"0"`, `"1"`, `"wolf"`). If a monster ever has a numeric ID matching a player ID, `minimap.addIcon(id, ...)` silently no-ops (`if (this.icons.has(id)) return;`).
   - **Fix**: Namespace icon IDs (`player:${id}` and `monster:${id}`).

4. **Finite `mapLayer` background clips + layout thrashing (`left`/`top`) + 90° arrow offset**
   - `minimap.ts` puts `background: rgba(0,0,0,0.3)` on the sliding `mapLayer` (`200px` x `200px`) instead of `this.container`. When the player walks away from `(0, 0)`, `centerOnPlayer()` shifts `mapLayer` and slices the dark background out of the circular frame.
   - `updateIcon()` and `centerOnPlayer()` mutate CSS `left`/`top` every animation frame (causing layout recalculation—matching the commit note *"need more optimization"*).
   - In `script.ts`, `adjustedRotation = -player.cube.rotation.y + Math.PI / 2` rotates the upward-pointing `static/playerMarker.svg` by `+90°` even though `rotation.y = 0` moves along `+z` (upward on the map where `pz = (-z + worldSize/2) * scale`).
   - **Fix**:
     - Put the circular background/border on `#minimap` (`_blocks.scss`), position `#minimap` cleanly in the top-right corner inside `#ui` (removing the inline `style="z-index: 200"` in `templates/game.html`).
     - Position icons relative to the player (`dx`, `dz`) using GPU-composited `transform: translate3d(...)` (and skip DOM writes when position/rotation hasn't changed), eliminating the sliding finite `mapLayer` clipping bug and layout thrashing.
     - Verify player marker angle against `rotation.y` (`0` rad = `+z` = up on map) with unit tests.

5. **Strict TypeScript & missing tests**
   - `minimap.ts` casts `document.getElementById(containerId) as HTMLDivElement` without checking for `null`, and has zero Vitest unit tests.
   - **Fix**: Guard missing container, type `Minimap` strictly under `tsconfig.json`, and add `minimap.spec.ts`.

---

## Combined Next Feature Scope (HUD + Combat Loop)

### Part 1: Modernized Minimap HUD (`minimap.ts`, `playerMarker.svg`, `templates/game.html`, `_blocks.scss`, `script.ts`)
- Port `static/playerMarker.svg` and a refactored `Minimap` class onto `master` with all 5 fixes above:
  - Fixed top-right HUD placement in `#ui` via `_blocks.scss` (`pointer-events: auto` on `#minimap` if interactive, or `none` so it never blocks camera/target clicks).
  - Namespaced icons for local player (directional arrow), remote players, monsters (alive vs. dead/respawned), and highlighted marker for the currently `selected` target.
  - Optional zoom/clamp ring so out-of-range entities either clamp to the edge or hide cleanly outside `worldSize / 2`.

### Part 2: Visual Target Frame & In-World Selection (`templates/game.html`, `_blocks.scss`, `script.ts`)
- Add a target HUD panel in `#ui` when `selected` is non-null showing target name, HP bar, and `Esc` / close button to clear selection.
- Add a 3D ground selection ring on `selected.cube` and highlight the selected entity's icon on the minimap.
- Show brief HUD feedback (`"Out of range"`, `"On cooldown"`) when an ability cannot fire.

### Part 3: Range-Checked, Data-Driven Abilities & Multi-Slot Hotbar (`data/abilities.json`, `character.py`, `socket_events.py`, `damagenumber.ts`, `templates/game.html`, `script.ts`)
- Replace the hardcoded `spell_id = "1"`, `damage = 2`, `spell_cooldown = 2` in `process_hit()` (`socket_events.py`) with a data-driven ability config (3–4 starter abilities):
  - **`1` — Basic Strike** (melee range, short cooldown, moderate damage)
  - **`2` — Arcane Bolt** (ranged, medium cooldown, moderate damage)
  - **`3` — Mend / Heal** (self-cast or friendly target via `Character.heal()`, longer cooldown)
  - **`4` — Taunt / Heavy Strike** (high-threat ability to exercise monster threat mechanics)
- Enforce server-side validation on every cast: alive checks, per-ability cooldowns, and Euclidean distance (`Monster.distance_between(...)`) within ability range.
- Wire hotbar slots `1`–`4` in `#ui` using `script.ts`'s existing `spellconversion`/`spellcools` maps (keyboard `1`–`4` + click), render green `+amount` healing numbers in `damagenumber.ts`, and emit per-spell `spell_ready`.

---

## Suggested Implementation Order
1. **Extract & modernize Minimap from `origin/feature-minimap`**: Port `playerMarker.svg` + fixed `minimap.ts`, style `#minimap` in `_blocks.scss`, wire all players/monsters/respawns in `script.ts`, and add `minimap.spec.ts`.
2. **Backend ability & range validation**: Add `data/abilities.json`, `Character.heal()`, and per-spell range/cooldown validation in `socket_events.py`, plus Python tests in `tests/test_socket_events.py` and `tests/test_character.py`.
3. **Target HUD & 4-slot hotbar**: Add the target frame, 3D/minimap selection highlight, 4-slot hotbar UI, and green heal numbers in `templates/game.html`, `_blocks.scss`, `damagenumber.ts`, and `script.ts`, plus Vitest tests.

## Follow-Up After This Feature
With the unified HUD (minimap + target frame + hotbar) and range-checked combat in place, the next logical step is **Class & Faction Selection on Signup** (from `design.txt`), assigning each class its starting stats and ability loadout.
