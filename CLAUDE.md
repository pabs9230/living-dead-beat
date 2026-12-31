# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Living Dead Beats** is a multiplayer real-time horde survival game. Players pick a "Nihilia Creep" (playable character) and cooperate to clear waves of undead monsters across fantasy maps, then face a stage boss. The server is authoritative; the client predicts movement and animates locally.

This is an **npm workspaces monorepo** with three packages:
- `client/` — Vite + TypeScript browser game (Canvas 2D, no WebGL)
- `server/` — Node.js WebSocket game server (ts-node)
- `shared/` — Shared types and game logic (imported by both)

## Commands

### Development
```bash
# Client dev server (port 4040)
cd client && npm run dev

# Server dev (ts-node, port 4041)
cd server && npm run dev
```

### Build & Lint
```bash
# Client
cd client && npm run build   # tsc + vite build
cd client && npm run lint

# Server
cd server && npm run build   # tsc to dist/
cd server && npm run start   # run compiled output (production)
cd server && npm run lint
```

`cd server && npm test` checks movement rules, every hidden ability and enhancement, the break between waves, every map and enemy attack, and the whole life of a lobby. Everything else is verified by running the game manually.

## Architecture

### Network Protocol

WebSocket (raw JSON, no library abstraction). All message types are defined in `shared/src/types.ts`.

- **Client → Server:** `lobby_create`, `lobby_join`, `lobby_select_creep`, `lobby_set_public`, `lobby_start`, `lobby_enter`, `player_move`, `player_attack`, `player_dodge`, `ability_cast`, `ability_hold`, `chat_message`, `player_toggle_pvp`, `ascension_pick`
- **Server → Client:** `lobby_list` (every second, only to clients outside a lobby), `lobby_update`, `lobby_error`, `game_over`, `join_success`, `game_state_update`, `chat_broadcast`

The server broadcasts a filtered `GameState` snapshot every 50ms (20 FPS tick). Client connects to `VITE_WS_URL` env var; falls back to `wss://hostname` (HTTPS) or `ws://hostname:4041` (HTTP).

### Game Loop

**Server** (`server/src/index.ts`): `setInterval(50ms)` → `LobbyManager.Tick()` → every lobby advances its games and sends each member their visible state.

**Client** (`client/src/main.ts`): `requestAnimationFrame` render loop interpolates between server snapshots. Inputs are sent immediately (not locked to tick). Movement has a 50ms send throttle.

**Lost connections:** the server pings every client and drops the ones that do not answer. `GameClient` reports a closed or silent socket, and the player gets a button that reloads the page and joins the same lobby again.

### Lobbies (`server/src/lobby/`)

**Room with a Registry** pattern. `LobbyManager` is the registry: it finds lobbies by code or by player, lists the public ones and saves the runs. Each `Lobby` is isolated and owns up to two `GameStateManager`:
- `room` — peaceful, always there. Members walk around, change creep and, when they arrive late, choose one card per beaten wave (`GrantPicks`).
- `match` — exists only while it is played. It starts after the master's 10 second countdown and ends when nobody is alive; everyone then goes back to the room.

Everyone enters a match with 3 seconds of immunity (`GrantEntryImmunity`), which ends at once if they attack. Dashing does not end it unless it hits someone.

The master is always the oldest member. Dead players are ghosts: they move through everything but cannot act, and come back with 20% HP when the wave falls.

### Authority & Prediction

The server (`server/src/gameState.ts`, ~2200 lines) is the single source of truth. It validates all movement, resolves all damage, and runs all ability logic. Movement tolerance is ±18 units to account for latency. Dashes and respawns bump `Player.moveEpoch`; the client echoes it in `player_move` and the server drops moves from an older epoch. Both sides share `ResolveMove` for collision and `ResolveDash` for dashes, which the client shows at once and undoes if the server does not confirm them. Client does position interpolation and plays ability animations optimistically — the server confirms or corrects.

### Shared Logic Flow

```
shared/src/types.ts          — all interfaces and enums
shared/src/creeps/catalog.ts — per-creep stats (HP, DMG, SPD, DOD)
shared/src/combat/catalog.ts — per-creep ability kits (4 abilities each)
shared/src/world/obstacles.ts — collision half-widths for server + client
shared/src/world/movement.ts  — movement math (statSpeed → units/sec)
shared/src/abilityCatalog.ts  — ability metadata referenced by both sides
shared/src/scenarios/         — maps, enemies and their attacks
shared/src/ascension/         — hidden abilities and enhancements: names, texts, tiers, cooldowns, stack limits
```

### Server Game State (`server/src/gameState.ts`)

`GameStateManager` owns the entire simulation. Key public methods used by the message handler:
- `addPlayer / removePlayer / getPlayer`
- `updatePlayerPosition(playerId, x, y)` — validates movement + obstacle collision with sliding
- `tryCastAbility(playerId, slot, x, y)` — checks cooldowns, resolves hit detection
- `incrementTick()` — advances all status timers, runs enemy AI, handles deaths
- `getVisibleStateForPlayer(playerId)` — returns fog-of-war-filtered `GameState`

### Client Rendering (`client/src/rendering/`)

Canvas 2D only — no image files, all sprites are **procedural drawing** via `sprites.ts`. Functions like `drawCat()`, `drawMedusa()`, `drawSphynx()` etc. take an animation state and draw directly to the canvas context. The renderer in `renderer.ts` manages a camera, fog-of-war overlay, telegraphs, status overlays, minimap, and all HUD elements.

### Creep System

7 playable characters (called "Creeps" or "Nihilia Creeps"):

| Creep | Role | Status |
|-------|------|--------|
| Ghost | — | WIP / pending |
| Bat | Sustain Mage | Implemented |
| Cat | Assassin | Implemented |
| Vampire | Sustain Fighter | WIP |
| Zombie | Chaos | WIP |
| Medusa | Arcane Bruiser | Implemented |
| Sphynx | Vanguard | Implemented |

WIP creeps cannot be picked: the client and the server both check `IsPlayableCreep`. When one is ready, remove it from `WIP_CREEPS` in `shared/src/creeps/catalog.ts`.

Each creep has 5 ability slots: `basic`, `hidden`, `dodge`, `special`, `ultimate`. The `hidden` one changes during the run (see Crimson Ascension). Definitions live in `shared/src/combat/catalog.ts` (server logic) and stats in `shared/src/creeps/catalog.ts`.

### Crimson Ascension

After each horde and boss there is a 15 second break where every player picks 1 of 3 cards: an enhancement, or a hidden ability (upgrade one tier on the same path, or change path at the same tier). Upgrades last the whole run. Creeps marked WIP have no hidden abilities and only get general enhancements.

**Strategy** pattern: each entry of the shared catalog has one strategy with the same id in `server/src/ascension/`.
- `hidden_strategies.ts` — what each hidden ability does, built from the shapes in `HiddenCast.ts`.
- `enhancement_strategies.ts` — `tune` changes a number (`TuneKey`), the `On...` hooks react to casts, hits, kills and damage taken.
- `combat_api.ts` — what strategies may ask of `GameStateManager`. All player damage goes through `DealDamage`.
- `offers.ts` — how the three cards are drawn.

Line shots pierce everyone by default. To make one stop, set `maxHits` in its entry of `shared/src/ascension/hidden_abilities.ts` (`maxHits: 1` stops on the first impact).

To add one, write its catalog entry and its strategy; TypeScript fails if either is missing.

### Scenarios

**Strategy with a Registry**: each map (`MapId`) has one entry with the same id in three places. TypeScript fails if one is missing.

- `shared/src/scenarios/` — `scenarios.ts`: name, subtitle, the three enemies and the boss. `enemies.ts`: stats and attacks of every enemy, as data (`EnemyAttack`).
- `server/src/scenarios/` — one file per map builds its obstacles (registry in `layouts.ts`). `ScenarioManager` owns the run: map rotation, hordes, boss phase and difficulty. `enemy_spawner.ts` holds the horde scaling.
- `client/src/rendering/scenarios/` — one `ScenarioTheme` per map: ground, props, fog, chime (registry in `index.ts`).

Enemy sprites are in `client/src/rendering/enemies/`; the ones not listed there are still drawn in `renderer.ts`.

| Map | Enemies | Boss |
|-----|---------|------|
| `graveyard` | skeleton, ghoul, gravekeeper | reaper |
| `satania` | skitterfang, vilehowler, thornmaw | cinderdrake |
| `blood_temple` | blood_acolyte, bloated_leech, flayed_templar | gargoyle |
| `cloister` | choir_wisp, shattered_nun, bell_warden | hollow_abbess |
| `mire` | thorn_spitter, drowned_one, moss_hulk | mire_mother |

**Session flow:** each cycle picks 3 of the 5 maps at random. 3 hordes per map → boss → next map, with an ascension break after each. Every 3 cleared maps `difficultyTier` increases, which scales enemy HP, damage, count and cooldowns.

### Key World Constants (`shared/src/types.ts`)

```
WORLD_WIDTH = 3200
WORLD_HEIGHT = 2400
VISIBILITY_RADIUS = 980   // fog-of-war cutoff
MAX_LOBBY_PLAYERS = 10
TICK_INTERVAL_MS = 50     // 20 FPS server tick
```

### Status Effects

Defined by `StatusKind`: `bleed`, `golden_armor`, `cat_rage`, `petrify`, `slow`, `hidden`, `vampire_puddle`, `heal_pack_blessing`, plus those used by ascensions: `poison`, `toxic`, `guard`, `haste`, `marked`, `exposed`, `weakened`, `untouchable`, `shield`, `regen`. Status effects carry a `statusId` (string), `sourcePlayerId`, `remainingMs`, and kind-specific data. Processed each tick in `incrementTick()`.

### Input

- **Desktop:** WASD/arrows = move, LMB = basic attack, RMB = hidden ability, Space = dash, Q = special, E = ultimate, 1-3 = pick a card
- **Mobile:** the left half is a joystick that appears under the thumb. On the right half, tap = attack the nearest enemy, hold = keep attacking, swipe = dash. Three buttons (hidden, special, ultimate): tap aims by itself, drag chooses the direction. All in `client/src/ui/touchControls.ts`

### Audio (`client/src/audio/`)

- `sounds.ts` — every effect as data (`SOUNDS`): layers of tones and filtered noise that `Mixer` plays with Web Audio. To change a sound, edit its numbers.
- `ambiences.ts` — one background per `MapId`; TypeScript fails if one is missing. Recordings are in `recordings/`, with their licences in `CREDITS.md`.
- `GameSounds.ts` — compares server snapshots and plays what changed, so the server knows nothing about sound.

### Tutorial

`client/src/ui/Tutorial.ts` only runs from the `Tutorial` button of the main screen. It opens a private lobby for that player and returns to the main screen at the end. Each step ends when the server confirms the action. The texts follow the last input used, touch or keyboard and mouse.

### Rankings

Persisted to `server/data/rankings.json` via `server/src/ranking.ts`. Top 5 entries by cycles cleared. Loaded at server start, updated every time a boss falls, sent to clients in `lobby_list` and `lobby_update`.
