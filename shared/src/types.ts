import type { EnemyType, MapId } from './scenarios';
import type { EnhancementId, HiddenAbilityId, HiddenPath } from './ascension';

export type PlayerAction = 'idle' | 'move' | 'attack' | 'dodge' | 'special' | 'ultimate';

export type AbilitySlot = 'basic' | 'hidden' | 'dodge' | 'special' | 'ultimate';
export type PlayerRole = 'vanguard' | 'assassin' | 'chaos' | 'arcane_bruiser' | 'sustain_fighter' | 'sustain_mage' | 'pending';
export type StatusKind = 'bleed' | 'golden_armor' | 'cat_rage' | 'petrify' | 'slow' | 'hidden' | 'vampire_puddle' | 'heal_pack_blessing'
  | 'poison' | 'toxic' | 'guard' | 'haste' | 'marked' | 'exposed' | 'weakened' | 'untouchable' | 'shield' | 'regen';
export type EnemyTier = 'normal' | 'medium' | 'high' | 'boss';

export const WORLD_WIDTH = 3200;
export const WORLD_HEIGHT = 2400;
export const VISIBILITY_RADIUS = 980;
export const TICK_INTERVAL_MS = 50;
export const MAX_LOBBY_PLAYERS = 10;

export type CreepDesign = 'ghost' | 'bat' | 'cat' | 'vampire' | 'zombie' | 'medusa' | 'sphynx';
export type { EnemyType, MapId };

export interface CooldownState {
  slot: AbilitySlot;
  durationMs: number;
  expiresAtMs: number;
}

export interface ActiveStatus {
  id: string;
  kind: StatusKind;
  sourcePlayerId?: string;
  remainingMs: number;
  tickIntervalMs?: number;
  tickTimerMs?: number;
  value?: number;
}

export interface AbilityCastState {
  slot: AbilitySlot;
  startedAtMs: number;
  castDurationMs: number;
  targetX?: number;
  targetY?: number;
}

export interface Summon {
  id: string;
  ownerPlayerId: string;
  type: 'sphynx_pyramid';
  x: number;
  y: number;
  createdAtMs: number;
  lifeMs: number;
  data?: {
    pullRadius?: number;
    missileRadius?: number;
    pullStrength?: number;
    missileDamage?: number;
    missileIntervalMs?: number;
    missileTimerMs?: number;
  };
}

export interface Enemy {
  id: string;
  type: EnemyType;
  isBoss: boolean;
  tier: EnemyTier;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  homeX: number;
  homeY: number;
  speed: number;
  maxHealth: number;
  health: number;
  aggroRange: number;
  attackRange: number;
  damage: number;
  attackCooldownMs: number;
  lastAttackTime: number;
  activeStatuses?: ActiveStatus[];
  // Optional ability timings for AI-driven specials/ultimates
  specialCooldownMs?: number;
  lastSpecialTime?: number;
  ultimateCooldownMs?: number;
  lastUltimateTime?: number;
  windupUntilMs?: number;
  windupKind?: 'special' | 'ultimate';
  windupTelegraphId?: string;
}

export interface HealPack {
  id: string;
  x: number;
  y: number;
  healAmount: number;
  spawnedAtMs: number;
}

export type TelegraphShape = 'circle' | 'cone' | 'line';

export interface EnemyTelegraph {
  id: string;
  enemyId: string;
  shape: TelegraphShape;
  x: number;
  y: number;
  radius?: number;
  length?: number;
  width?: number;
  angle?: number;
  arc?: number;
  createdAtMs: number;
  expiresAtMs: number;
}

export type EnemyTriggerEffectKind = 'skeleton_rib' | 'ghoul_putrid_burst' | 'gravekeeper_coffin' | 'skitterfang_quill' | 'vilehowler_miasma' | 'thornmaw_gore';

export interface EnemyTriggerEffect {
  id: string;
  enemyId: string;
  sourceType: EnemyType;
  kind: EnemyTriggerEffectKind;
  x: number;
  y: number;
  targetX?: number;
  targetY?: number;
  angle?: number;
  radius?: number;
  length?: number;
  width?: number;
  createdAtMs: number;
  expiresAtMs: number;
}

export type AbilityEffectShape = 'circle' | 'zone' | 'cone' | 'line' | 'bolt';

export interface AbilityEffect {
  id: string;
  shape: AbilityEffectShape;
  theme: HiddenPath;
  x: number;
  y: number;
  targetX?: number;
  targetY?: number;
  radius?: number;
  length?: number;
  width?: number;
  arc?: number;
  angle?: number;
  followPlayerId?: string;
  durationMs: number;
  expiresAtMs: number;
}

export type AscensionCard =
  | { kind: 'hidden'; id: HiddenAbilityId }
  | { kind: 'enhancement'; id: EnhancementId };

export type ObstacleType = 'tomb' | 'dead_tree' | 'dry_branch' | 'bone_throne' | 'bone_mast' | 'blood_fountain' | 'mutant_tree' | 'planter' | 'thorn_coral' | 'void_disc';
// Add 'lake' as a new obstacle type for scenario features
export type ExtendedObstacleType = ObstacleType | 'lake' | 'bush';

export interface Obstacle {
  id: number;
  type: ExtendedObstacleType;
  x: number;
  y: number;
  // optional size for elliptical obstacles (like lakes)
  rx?: number;
  ry?: number;
  // optional shape hint: 'ellipse' | 'irregular'
  shape?: string;
}

export interface Player {
  id: string;
  nickname: string;
  x: number;
  y: number;
  action: PlayerAction;
  spriteVariant: number; // 0-3 for different sprite variations
  // Character design assigned by server
  design: CreepDesign;
  // Index into client palette (SPRITE_COLORS)
  colorIdx: number;
  maxHealth: number;
  health: number;
  statDamage: number;
  statSpeed: number;
  statDodge: number;
  lastActionTime: number;
  role: PlayerRole;
  activeCooldowns: Record<AbilitySlot, CooldownState | null>;
  activeStatuses: ActiveStatus[];
  castState: AbilityCastState | null;
  isDead: boolean;
  deathStartedAtMs: number;
  deathDeadlineMs: number;
  pvpEnabled: boolean;
  // Bumped on every server-driven displacement (dash, respawn, map change)
  moveEpoch: number;
  movementLocked: boolean;
  hiddenAbilityId: HiddenAbilityId | null;
  enhancements: Partial<Record<EnhancementId, number>>;
  damageMultiplier: number;
  pendingPicks: number;
  ascensionOffer: AscensionCard[] | null;
}

export interface SessionStateMeta {
  mapId: MapId;
  mapName: string;
  hordeIndex: number; // 1-3
  bossPhase: boolean;
  cycleCount: number; // maps cleared in this run
  difficultyTier: number; // increases every 3 map clears
  ascensionRemainingMs: number | null;
}

export interface RankingEntry {
  nickname: string;
  cycles: number;
  achievedAt: number;
}

export interface GameState {
  players: Record<string, Player>;
  enemies: Record<string, Enemy>;
  summons: Record<string, Summon>;
  totalPlayers: number;
  tick: number;
  obstacles: Obstacle[];
  visibilityRadius: number;
  healPacks?: Record<string, HealPack>;
  telegraphs?: EnemyTelegraph[];
  enemyEffects?: EnemyTriggerEffect[];
  abilityEffects?: AbilityEffect[];
  session?: SessionStateMeta;
}

export type LobbyPhase = 'waiting' | 'countdown' | 'playing';

export interface LobbyMember {
  id: string;
  nickname: string;
  design: CreepDesign;
  status: 'room' | 'alive' | 'ghost';
  hiddenAbilityId: HiddenAbilityId | null;
  enhancements: Partial<Record<EnhancementId, number>>;
  pendingPicks: number;
}

export interface LobbyView {
  code: string;
  isPublic: boolean;
  phase: LobbyPhase;
  masterId: string;
  countdownRemainingMs: number | null;
  members: LobbyMember[];
  match: SessionStateMeta | null;
}

export interface LobbySummary {
  code: string;
  masterNickname: string;
  players: number;
  match: SessionStateMeta | null;
}

export type LobbyError = 'not_found' | 'lobby_full' | 'server_full';

// Client -> Server events
export interface LobbyCreateEvent {
  type: 'lobby_create';
  nickname: string;
  creepDesign: CreepDesign;
}

export interface LobbyJoinEvent {
  type: 'lobby_join';
  code: string;
  nickname: string;
  creepDesign: CreepDesign;
}

export interface LobbySelectCreepEvent {
  type: 'lobby_select_creep';
  creepDesign: CreepDesign;
}

export interface LobbySetPublicEvent {
  type: 'lobby_set_public';
  isPublic: boolean;
}

// The master starts the countdown
export interface LobbyStartEvent {
  type: 'lobby_start';
}

// A late arrival leaves the room for the ongoing match
export interface LobbyEnterEvent {
  type: 'lobby_enter';
}

export interface PlayerMoveEvent {
  type: 'player_move';
  x: number;
  y: number;
  epoch: number;
}

export interface PlayerAttackEvent {
  type: 'player_attack';
  x?: number;
  y?: number;
}

export interface PlayerDodgeEvent {
  type: 'player_dodge';
  // Optional target world coordinates for a dash towards the mouse
  x?: number;
  y?: number;
}

export interface AbilityCastEvent {
  type: 'ability_cast';
  slot: AbilitySlot;
  x?: number;
  y?: number;
}

export interface AbilityHoldEvent {
  type: 'ability_hold';
  slot: AbilitySlot;
  isHolding: boolean;
  x?: number;
  y?: number;
}

export interface ChatMessageEvent {
  type: 'chat_message';
  text: string;
}

export interface PlayerTogglePvpEvent {
  type: 'player_toggle_pvp';
  enabled: boolean;
}

export interface AscensionPickEvent {
  type: 'ascension_pick';
  cardIndex: number;
}

export type ClientToServerEvent = 
  | LobbyCreateEvent
  | LobbyJoinEvent
  | LobbySelectCreepEvent
  | LobbySetPublicEvent
  | LobbyStartEvent
  | LobbyEnterEvent
  | PlayerMoveEvent 
  | PlayerAttackEvent 
  | PlayerDodgeEvent 
  | AbilityCastEvent
  | AbilityHoldEvent
  | ChatMessageEvent
  | PlayerTogglePvpEvent
  | AscensionPickEvent;

// Server -> Client events
export interface GameStateUpdateEvent {
  type: 'game_state_update';
  state: GameState;
}

export interface LobbyListEvent {
  type: 'lobby_list';
  lobbies: LobbySummary[];
  rankingTop: RankingEntry[];
}

export interface LobbyUpdateEvent {
  type: 'lobby_update';
  lobby: LobbyView;
  rankingTop: RankingEntry[];
}

export interface LobbyErrorEvent {
  type: 'lobby_error';
  reason: LobbyError;
}

export interface GameOverEvent {
  type: 'game_over';
  mapName: string;
  cycles: number;
}

export interface ChatBroadcastEvent {
  type: 'chat_broadcast';
  playerId: string;
  nickname: string;
  text: string;
  timestamp: number;
}

export interface JoinSuccessEvent {
  type: 'join_success';
  playerId: string;
  state: GameState;
}

export type ServerToClientEvent = 
  | GameStateUpdateEvent 
  | LobbyListEvent
  | LobbyUpdateEvent
  | LobbyErrorEvent
  | GameOverEvent
  | ChatBroadcastEvent 
  | JoinSuccessEvent;
