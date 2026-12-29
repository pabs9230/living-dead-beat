import {
  AbilityEffect,
  AbilitySlot,
  ActiveStatus,
  CreepDesign,
  Enemy,
  EnemyTier,
  EnemyType,
  GameState,
  HealPack,
  MapId,
  Obstacle,
  ObstacleType,
  Player,
  PlayerAction,
  SessionStateMeta,
  StatusKind,
  EnemyTelegraph,
  EnemyTriggerEffect,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  VISIBILITY_RADIUS,
} from '../../shared/src/types';
import { CREEP_KITS, createEmptyCooldowns } from '../../shared/src/combat';
import {
  OverlapsObstacle,
  PLAYER_COLLISION_HALF_WIDTH as PLAYER_HALF_W,
  SERVER_OBSTACLE_HALF_HEIGHTS as OBSTACLE_HALF_H,
  SERVER_OBSTACLE_HALF_WIDTHS as OBSTACLE_HALF_W,
  ResolveMove,
  getMoveDistanceForElapsed,
} from '../../shared/src/world';
import { ENHANCEMENTS, Enhancement, EnhancementId, GetStartingHiddenAbility, HIDDEN_ABILITIES } from '../../shared/src/ascension';
import { CREEP_STATS } from '../../shared/src/creeps';
import {
  CombatApi, CombatTarget, DamageSource, FindStatus, GetAngle, IsAlive, IsEnemy, PlayerMemory, Point, ResolvedCast,
} from './ascension/combat_api';
import { ENHANCEMENT_STRATEGIES, EnhancementStrategy, TuneKey } from './ascension/enhancement_strategies';
import { HIDDEN_STRATEGIES } from './ascension/hidden_strategies';
import { HiddenCast } from './ascension/HiddenCast';
import { BuildOffer, GetMaxHiddenTier } from './ascension/offers';
import { recordCyclesForPlayers, readRankingTop } from './ranking';

const ACTION_COOLDOWN_MS = 500; // 500ms cooldown on attack/dodge
const MIN_MOVEMENT_WINDOW_MS = 16;
const MAX_MOVEMENT_WINDOW_MS = 250;
const MOVEMENT_TOLERANCE_UNITS = 18;

const OBSTACLE_VISIBILITY_PADDING = 56;

// Obstacle placement constants
const OBSTACLE_PLACEMENT_MARGIN = 60;
const OBSTACLE_CENTER_CLEAR_RADIUS = 80; // keep the center start area clear
const MAX_PLACEMENT_ATTEMPTS_MULTIPLIER = 20;
const ENEMY_SEPARATION_DISTANCE = 72;
const ENEMY_PLAYER_SPAWN_BUFFER = 84;
const SERVER_TICK_MS = 50;

const SPHYNX_GOLDEN_ARMOR_DURATION_MS = 15000;
const CAT_RAGE_DURATION_MS = 15000;
const ZOMBIE_DODGE_HIDDEN_MS = 2000;
const VAMPIRE_PUDDLE_MS = 3000;
const BAT_SPECIAL_PARALYZE_MS = 2000;
const BAT_CHANNEL_MAX_MS = 5000;
const BAT_CHANNEL_TICK_MS = 220;
const BAT_CHANNEL_RADIUS = 220;
const ENEMY_BASIC_ATTACK_WINDUP_MS = 240;
const MEDUSA_SPECIAL_CAST_LOCK_MS = 1000;
const MEDUSA_SPECIAL_RETURN_ANIM_MS = 450;
const MEDUSA_SPECIAL_FRONT_MIN_DISTANCE = 24;
const MEDUSA_SPECIAL_HALF_WIDTH = 39;
const MEDUSA_DODGE_TRIGGER_RATIO = 0.52;
const MEDUSA_ULTIMATE_PETRIFY_MS = 2000;
const MEDUSA_ULTIMATE_CONE_RANGE = 220;
const MEDUSA_ULTIMATE_CONE_ARC_DEGREES = 54;
const HEAL_PACK_DROP_CHANCE = 0.4;
const HEAL_PACK_MIN = 15;
const HEAL_PACK_MAX = 20;
const HEAL_PACK_RADIUS = 26;
const HEAL_PACK_BLESSING_MS = 900;
const SPHYNX_PYRAMID_SUMMON_DISTANCE = 96;

const PLAYER_RADIUS = 18;
const ENEMY_RADIUS = 20;
const ASCENSION_BREAK_MS = 15000;
const ASCENSION_CLOSE_MS = 1500;
const MAX_CATCH_UP_PICKS = 4;
const HIDDEN_CAST_MS = 200;
const DECOY_RANGE = 260;

type BasicAttack = { flatDamage: number; ratio: number; extraRange: number; arc: number; lifeSteal: number };

const BASIC_ATTACKS: Record<CreepDesign, BasicAttack> = {
  cat: { flatDamage: 10, ratio: 0.72, extraRange: 0, arc: 95, lifeSteal: 0 },
  sphynx: { flatDamage: 0, ratio: 0.82, extraRange: 0, arc: 110, lifeSteal: 0 },
  vampire: { flatDamage: 0, ratio: 0.8, extraRange: 2, arc: 105, lifeSteal: 0.22 },
  bat: { flatDamage: 0, ratio: 0.68, extraRange: 16, arc: 82, lifeSteal: 0.35 },
  medusa: { flatDamage: 0, ratio: 0.76, extraRange: 10, arc: 98, lifeSteal: 0 },
  zombie: { flatDamage: 0, ratio: 0.88, extraRange: 4, arc: 122, lifeSteal: 0 },
  ghost: { flatDamage: 0, ratio: 0.78, extraRange: 0, arc: 145, lifeSteal: 0 },
};

type PendingAction = { ownerId: string; triggerAtMs: number; run: () => void };
type Decoy = Point & { expiresAtMs: number };

type PendingEnemyStrike = {
  id: string;
  sourceId: string;
  sourceType: EnemyType;
  triggerAtMs: number;
  shape: 'circle' | 'line';
  originX: number;
  originY: number;
  targetX: number;
  targetY: number;
  length?: number;
  width?: number;
  radius?: number;
  damage: number;
  slowPct?: number;
  repeatIntervalMs?: number;
  ticksRemaining?: number;
  telegraphId?: string;
};

type PendingAreaStrike = {
  id: string;
  ownerPlayerId: string;
  kind: 'medusa_special';
  triggerAtMs: number;
  originX: number;
  originY: number;
  dirX: number;
  dirY: number;
  depth: number;
  halfWidth: number;
  damage: number;
};

type PendingMedusaDodge = {
  playerId: string;
  triggerAtMs: number;
  dashTargetX: number;
  dashTargetY: number;
  dodgeDistance: number;
};

type PendingEnemyBasicAttack = {
  enemyId: string;
  targetPlayerId: string;
  triggerAtMs: number;
  damage: number;
  range: number;
};

type BatChannelState = {
  playerId: string;
  startedAtMs: number;
  lastTickAtMs: number;
  targetX: number;
  targetY: number;
};

type EnemyArchetype = {
  type: EnemyType;
  tier: EnemyTier;
  count: number;
  speed: number;
  maxHealth: number;
  aggroRange: number;
  attackRange: number;
  damage: number;
  attackCooldownMs: number;
  specialCooldownMs?: number;
  ultimateCooldownMs?: number;
  visualScale?: number;
};

type MapDefinition = {
  id: MapId;
  name: string;
  bossType: EnemyType;
  explorationOnly?: boolean;
};

const MAPS_PER_CYCLE = 3;

const MAP_POOL: MapDefinition[] = [
  { id: 'graveyard', name: 'Graves of Nihilia', bossType: 'reaper' },
  { id: 'crypt', name: 'Plains of Satania', bossType: 'cinderdrake' },
  { id: 'ossuary', name: 'The Blood Temple', bossType: 'gargoyle', explorationOnly: true },
  { id: 'cloister', name: 'Cloister of Static', bossType: 'gargoyle', explorationOnly: true },
  { id: 'mire', name: 'Mire of Thorns', bossType: 'reaper', explorationOnly: true },
];

// Maps without enemies are skipped: a run could never leave them.
function selectMapsForCycle(): MapDefinition[] {
  const playableMaps = MAP_POOL.filter((map) => !map.explorationOnly);
  if (playableMaps.length <= MAPS_PER_CYCLE) return playableMaps;

  for (let i = playableMaps.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [playableMaps[i], playableMaps[j]] = [playableMaps[j], playableMaps[i]];
  }
  return playableMaps.slice(0, MAPS_PER_CYCLE);
}

const GRAVEYARD_ENEMY_ARCHETYPES: EnemyArchetype[] = [
  { type: 'skeleton', tier: 'normal', count: 10, speed: 2.1, maxHealth: 85, aggroRange: 420, attackRange: 34, damage: 7, attackCooldownMs: 1680, specialCooldownMs: 5200 },
  { type: 'ghoul', tier: 'medium', count: 7, speed: 2.6, maxHealth: 95, aggroRange: 460, attackRange: 40, damage: 9, attackCooldownMs: 1540, specialCooldownMs: 6200 },
  { type: 'gravekeeper', tier: 'high', count: 4, speed: 1.7, maxHealth: 140, aggroRange: 500, attackRange: 48, damage: 12, attackCooldownMs: 1880, specialCooldownMs: 6800 },
];

const SATANIA_ENEMY_ARCHETYPES: EnemyArchetype[] = [
  { type: 'skitterfang', tier: 'normal', count: 11, speed: 2.35, maxHealth: 82, aggroRange: 435, attackRange: 36, damage: 8, attackCooldownMs: 1600, specialCooldownMs: 5000 },
  { type: 'vilehowler', tier: 'medium', count: 7, speed: 2.72, maxHealth: 108, aggroRange: 480, attackRange: 42, damage: 10, attackCooldownMs: 1500, specialCooldownMs: 5900 },
  { type: 'thornmaw', tier: 'high', count: 4, speed: 1.9, maxHealth: 158, aggroRange: 525, attackRange: 54, damage: 13, attackCooldownMs: 1820, specialCooldownMs: 6600 },
];

// Only boss-capable enemy types live here, so use Partial to avoid forcing all EnemyType keys
const BOSS_ARCHETYPES: Partial<Record<EnemyType, EnemyArchetype>> = {
  gargoyle: { type: 'gargoyle', tier: 'boss', count: 1, speed: 1.85, maxHealth: 520, aggroRange: 720, attackRange: 68, damage: 22, attackCooldownMs: 2140, specialCooldownMs: 5200, ultimateCooldownMs: 9800, visualScale: 1.2 },
  reaper: { type: 'reaper', tier: 'boss', count: 1, speed: 2.05, maxHealth: 620, aggroRange: 760, attackRange: 82, damage: 26, attackCooldownMs: 2050, specialCooldownMs: 5200, ultimateCooldownMs: 11000, visualScale: 1.35 },
  cinderdrake: { type: 'cinderdrake', tier: 'boss', count: 1, speed: 2.1, maxHealth: 560, aggroRange: 740, attackRange: 74, damage: 24, attackCooldownMs: 2120, specialCooldownMs: 5100, ultimateCooldownMs: 9600, visualScale: 1.26 },
};

const MAP_NORMAL_ARCHETYPES: Partial<Record<MapId, EnemyArchetype[]>> = {
  crypt: SATANIA_ENEMY_ARCHETYPES,
};

function getNormalArchetypesForMap(mapId: MapId): EnemyArchetype[] {
  return MAP_NORMAL_ARCHETYPES[mapId] ?? GRAVEYARD_ENEMY_ARCHETYPES;
}

function isLineCasterEnemy(type: EnemyType): boolean {
  return type === 'skeleton' || type === 'skitterfang';
}

function isBurstEnemy(type: EnemyType): boolean {
  return type === 'ghoul' || type === 'vilehowler';
}

function isBruiserEnemy(type: EnemyType): boolean {
  return type === 'gravekeeper' || type === 'thornmaw';
}

function isHoverBossEnemy(type: EnemyType): boolean {
  return type === 'gargoyle' || type === 'cinderdrake';
}

function lineCasterEffectKind(type: EnemyType): 'skeleton_rib' | 'skitterfang_quill' | null {
  if (type === 'skeleton') return 'skeleton_rib';
  if (type === 'skitterfang') return 'skitterfang_quill';
  return null;
}

function burstEffectKind(type: EnemyType): 'ghoul_putrid_burst' | 'vilehowler_miasma' | null {
  if (type === 'ghoul') return 'ghoul_putrid_burst';
  if (type === 'vilehowler') return 'vilehowler_miasma';
  return null;
}

function bruiserEffectKind(type: EnemyType): 'gravekeeper_coffin' | 'thornmaw_gore' | null {
  if (type === 'gravekeeper') return 'gravekeeper_coffin';
  if (type === 'thornmaw') return 'thornmaw_gore';
  return null;
}

type HordeScalingProfile = {
  countMultiplier: number;
  healthMultiplier: number;
  damageMultiplier: number;
  speedMultiplier: number;
  aggroBonus: number;
  attackRangeBonus: number;
  cooldownMultiplier: number;
};

const HORDE_SCALING_PROFILES: Record<number, HordeScalingProfile> = {
  1: {
    countMultiplier: 1,
    healthMultiplier: 1,
    damageMultiplier: 1,
    speedMultiplier: 1,
    aggroBonus: 0,
    attackRangeBonus: 0,
    cooldownMultiplier: 1,
  },
  2: {
    countMultiplier: 1.3,
    healthMultiplier: 1.35,
    damageMultiplier: 1.25,
    speedMultiplier: 1.08,
    aggroBonus: 45,
    attackRangeBonus: 4,
    cooldownMultiplier: 0.93,
  },
  3: {
    countMultiplier: 1.65,
    healthMultiplier: 1.8,
    damageMultiplier: 1.6,
    speedMultiplier: 1.16,
    aggroBonus: 95,
    attackRangeBonus: 8,
    cooldownMultiplier: 0.86,
  },
};

function getObstacleHalfExtents(obstacle: Obstacle): { rx: number; ry: number } {
  const rx = typeof obstacle.rx === 'number' && obstacle.rx > 0
    ? obstacle.rx
    : (OBSTACLE_HALF_W[obstacle.type] || 12);
  const ry = typeof obstacle.ry === 'number' && obstacle.ry > 0
    ? obstacle.ry
    : (OBSTACLE_HALF_H[obstacle.type] || 8);
  return { rx, ry };
}

function distanceSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.sqrt(distanceSq(ax, ay, bx, by));
}

function statusId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

function hasStatus(target: { activeStatuses?: ActiveStatus[] }, kind: ActiveStatus['kind']): boolean {
  return Boolean(target.activeStatuses?.some((s) => s.kind === kind && s.remainingMs > 0));
}

function addOrRefreshStatus(target: { activeStatuses?: ActiveStatus[] }, next: ActiveStatus): void {
  if (!target.activeStatuses) target.activeStatuses = [];
  const existing = target.activeStatuses.find((s) => s.kind === next.kind && s.sourcePlayerId === next.sourcePlayerId);
  if (existing) {
    existing.remainingMs = Math.max(existing.remainingMs, next.remainingMs);
    existing.value = next.value ?? existing.value;
    existing.tickIntervalMs = next.tickIntervalMs ?? existing.tickIntervalMs;
    existing.tickTimerMs = 0;
    return;
  }
  target.activeStatuses.push(next);
}

function tickStatuses(target: { activeStatuses?: ActiveStatus[] }, deltaMs: number, onTick?: (status: ActiveStatus) => void): void {
  if (!target.activeStatuses || target.activeStatuses.length === 0) return;
  const next: ActiveStatus[] = [];
  for (const status of target.activeStatuses) {
    status.remainingMs -= deltaMs;
    if (status.tickIntervalMs && status.tickIntervalMs > 0) {
      status.tickTimerMs = (status.tickTimerMs ?? 0) + deltaMs;
      while (status.tickTimerMs >= status.tickIntervalMs && status.remainingMs > 0) {
        status.tickTimerMs -= status.tickIntervalMs;
        onTick?.(status);
      }
    }
    if (status.remainingMs > 0) next.push(status);
  }
  target.activeStatuses = next;
}

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) - hash + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function generateGraveyardObstacles(): Obstacle[] {
  const obstacles: Obstacle[] = [];
  let id = 0;

  // Helper: check whether a candidate obstacle at (x,y) would intersect any already-placed obstacle.
  // Uses simple AABB tests; lakes use their rx/ry as half-sizes. Accept an optional extraBuffer
  // to increase separation (used for lakes).
  const intersectsExisting = (x: number, y: number, type: Obstacle['type'], rx?: number, ry?: number, extraBuffer = 12): boolean => {
    const buffer = extraBuffer; // extra spacing to keep obstacles visually separate
    const candHW = (type === 'lake' && rx && rx > 0) ? rx : (OBSTACLE_HALF_W[type] || 12);
    const candHH = (type === 'lake' && ry && ry > 0) ? ry : (OBSTACLE_HALF_H[type] || 8);

    for (const o of obstacles) {
      const { rx: otherHW, ry: otherHH } = getObstacleHalfExtents(o);
      if (Math.abs(x - o.x) < candHW + otherHW + buffer && Math.abs(y - o.y) < candHH + otherHH + buffer) return true;
    }
    return false;
  };

  const spawn = (type: ObstacleType, count: number) => {
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * MAX_PLACEMENT_ATTEMPTS_MULTIPLIER) {
      attempts++;
      const x = OBSTACLE_PLACEMENT_MARGIN + Math.random() * (WORLD_WIDTH - OBSTACLE_PLACEMENT_MARGIN * 2);
      const y = OBSTACLE_PLACEMENT_MARGIN + Math.random() * (WORLD_HEIGHT - OBSTACLE_PLACEMENT_MARGIN * 2);
      // Avoid spawning obstacles in the center starting area
      if (Math.abs(x - WORLD_WIDTH / 2) < OBSTACLE_CENTER_CLEAR_RADIUS &&
          Math.abs(y - WORLD_HEIGHT / 2) < OBSTACLE_CENTER_CLEAR_RADIUS) continue;
      // Avoid overlaps with previously placed obstacles
      if (intersectsExisting(x, y, type)) continue;
      obstacles.push({ id: id++, type, x: Math.round(x), y: Math.round(y) });
      placed++;
    }
  };

  // Add a deterministic medium lake at map center for Graves of Nihilia.
  // Place it before random obstacles so subsequent placement avoids overlaps.
  obstacles.push({
    id: id++,
    type: 'lake',
    x: Math.round(WORLD_WIDTH / 2),
    y: Math.round(WORLD_HEIGHT / 2),
    rx: 96,
    ry: 52,
    shape: 'ellipse'
  });

  spawn('tomb', 18);
  spawn('dead_tree', 14);
  spawn('dry_branch', 24);
  // Add several lakes with varied, singular forms near the moon area (center-top quarter).
  const lakeBaseX = Math.round(WORLD_WIDTH / 2);
  const lakeBaseY = Math.round(WORLD_HEIGHT / 4);
  // Place three smaller lakes near the moon area so they are visible easily
  const LAKE_COUNT = 3; // place three small lakes
  const lakeSizes = [
    { rx: 80, ry: 30 }, // small elongated
    { rx: 60, ry: 60 }, // small round pond
    { rx: 70, ry: 36 }, // small oval
  ];
  let lakesPlaced = 0;
  let lakeAttempts = 0;
  const LAKE_ATTEMPT_LIMIT = 1200;
  while (lakesPlaced < LAKE_COUNT && lakeAttempts < LAKE_ATTEMPT_LIMIT) {
    lakeAttempts++;
    // keep lakes relatively close to the moon area (smaller jitter)
    const dx = (Math.random() - 0.5) * 360;
    const dy = (Math.random() - 0.5) * 220;
    const x = lakeBaseX + dx;
    const y = lakeBaseY + dy;
    if (Math.abs(x - WORLD_WIDTH / 2) < OBSTACLE_CENTER_CLEAR_RADIUS && Math.abs(y - WORLD_HEIGHT / 2) < OBSTACLE_CENTER_CLEAR_RADIUS) continue;
    const sz = lakeSizes[lakesPlaced % lakeSizes.length];
    const jitterX = -12 + Math.round(Math.random() * 24);
    const jitterY = -8 + Math.round(Math.random() * 16);
    const rx = Math.max(30, sz.rx + jitterX);
    const ry = Math.max(20, sz.ry + jitterY);
    const shape = Math.random() < 0.6 ? 'ellipse' : 'irregular';
    if (intersectsExisting(x, y, 'lake', rx, ry, 64)) continue;
    obstacles.push({ id: id++, type: 'lake', x: Math.round(x), y: Math.round(y), rx, ry, shape });
    lakesPlaced++;
  }

  // Add two targeted small lakes with deterministic base positions (center-south and north-east).
  // Try jittered placement to avoid collisions; skip if suitable spot isn't found after attempts.
  const extraLakes = [
    { x: Math.round(WORLD_WIDTH / 2), y: Math.round(WORLD_HEIGHT * 0.85), rx: 64, ry: 28, shape: 'ellipse' },
    { x: Math.round(WORLD_WIDTH * 0.85), y: Math.round(WORLD_HEIGHT * 0.15), rx: 56, ry: 24, shape: 'ellipse' },
  ];
  for (const el of extraLakes) {
    let placed = false;
    for (let a = 0; a < 24 && !placed; a++) {
      const jitterX = (Math.random() - 0.5) * 80;
      const jitterY = (Math.random() - 0.5) * 60;
      const ex = Math.round(el.x + jitterX);
      const ey = Math.round(el.y + jitterY);
      if (ex < OBSTACLE_PLACEMENT_MARGIN || ex > WORLD_WIDTH - OBSTACLE_PLACEMENT_MARGIN) continue;
      if (ey < OBSTACLE_PLACEMENT_MARGIN || ey > WORLD_HEIGHT - OBSTACLE_PLACEMENT_MARGIN) continue;
      if (Math.abs(ex - WORLD_WIDTH / 2) < OBSTACLE_CENTER_CLEAR_RADIUS && Math.abs(ey - WORLD_HEIGHT / 2) < OBSTACLE_CENTER_CLEAR_RADIUS) continue;
      if (intersectsExisting(ex, ey, 'lake', el.rx, el.ry, 64)) continue;
      obstacles.push({ id: id++, type: 'lake', x: ex, y: ey, rx: el.rx, ry: el.ry, shape: el.shape });
      placed = true;
    }
    if (!placed) {
      // last-ditch: try the exact base location with a smaller buffer before giving up
      if (!intersectsExisting(el.x, el.y, 'lake', el.rx, el.ry, 12) &&
          el.x > OBSTACLE_PLACEMENT_MARGIN && el.x < WORLD_WIDTH - OBSTACLE_PLACEMENT_MARGIN &&
          el.y > OBSTACLE_PLACEMENT_MARGIN && el.y < WORLD_HEIGHT - OBSTACLE_PLACEMENT_MARGIN) {
        obstacles.push({ id: id++, type: 'lake', x: Math.round(el.x), y: Math.round(el.y), rx: el.rx, ry: el.ry, shape: el.shape });
      }
    }
  }

  // Surround each lake with decorative obstacles (bushes / occasional dead trees)
  const SURROUND_BUSHES = 6;
  const lakeObjs = obstacles.filter(o => o.type === 'lake');
  for (const lake of lakeObjs) {
    const { rx: lr, ry: lry } = getObstacleHalfExtents(lake);
    const ringBase = Math.max(lr, lry) + 28;
    for (let k = 0; k < SURROUND_BUSHES; k++) {
      const angle = (k / SURROUND_BUSHES) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const dist = ringBase + Math.round(Math.random() * 36);
      const px = lake.x + Math.cos(angle) * dist;
      const py = lake.y + Math.sin(angle) * dist;
      if (px < OBSTACLE_PLACEMENT_MARGIN || px > WORLD_WIDTH - OBSTACLE_PLACEMENT_MARGIN) continue;
      if (py < OBSTACLE_PLACEMENT_MARGIN || py > WORLD_HEIGHT - OBSTACLE_PLACEMENT_MARGIN) continue;
      if (Math.abs(px - WORLD_WIDTH / 2) < OBSTACLE_CENTER_CLEAR_RADIUS && Math.abs(py - WORLD_HEIGHT / 2) < OBSTACLE_CENTER_CLEAR_RADIUS) continue;
      const placeType = Math.random() < 0.18 ? 'dead_tree' : 'bush';
      if (intersectsExisting(px, py, placeType)) continue;
      obstacles.push({ id: id++, type: placeType as ObstacleType, x: Math.round(px), y: Math.round(py) });
    }
  }

  // Add several purple bushes as decorative obstacles
  const BUSH_COUNT = 28;
  let bushPlaced = 0;
  let bushAttempts = 0;
  while (bushPlaced < BUSH_COUNT && bushAttempts < BUSH_COUNT * 40) {
    bushAttempts++;
    const x = OBSTACLE_PLACEMENT_MARGIN + Math.random() * (WORLD_WIDTH - OBSTACLE_PLACEMENT_MARGIN * 2);
    const y = OBSTACLE_PLACEMENT_MARGIN + Math.random() * (WORLD_HEIGHT - OBSTACLE_PLACEMENT_MARGIN * 2);
    // Avoid center start area
    if (Math.abs(x - WORLD_WIDTH / 2) < OBSTACLE_CENTER_CLEAR_RADIUS && Math.abs(y - WORLD_HEIGHT / 2) < OBSTACLE_CENTER_CLEAR_RADIUS) continue;
    // avoid placing directly overlapping any existing obstacle (including lakes)
    if (intersectsExisting(x, y, 'bush')) continue;
    obstacles.push({ id: id++, type: 'bush', x: Math.round(x), y: Math.round(y) });
    bushPlaced++;
  }

  return obstacles;
}

function generateCloisterObstacles(): Obstacle[] {
  const obstacles: Obstacle[] = [];
  let id = 0;
  const add = (type: Obstacle['type'], x: number, y: number, extra: Partial<Obstacle> = {}) => {
    obstacles.push({ id: id++, type, x: Math.round(x), y: Math.round(y), ...extra });
  };

  const topY = 420;
  const bottomY = WORLD_HEIGHT - 420;
  const leftX = 520;
  const rightX = WORLD_WIDTH - 520;
  const topBottomXs = [620, 840, 1060, 1280, 1920, 2140, 2360, 2580];
  const sideYs = [560, 790, 1020, 1380, 1610, 1840];

  for (const x of topBottomXs) {
    add('tomb', x, topY);
    add('tomb', x, bottomY);
  }
  for (const y of sideYs) {
    add('tomb', leftX, y);
    add('tomb', rightX, y);
  }

  add('dead_tree', 430, 330);
  add('dead_tree', WORLD_WIDTH - 430, 330);
  add('dead_tree', 430, WORLD_HEIGHT - 330);
  add('dead_tree', WORLD_WIDTH - 430, WORLD_HEIGHT - 330);

  add('dead_tree', 980, 820);
  add('dead_tree', WORLD_WIDTH - 980, 820);
  add('dead_tree', 980, WORLD_HEIGHT - 820);
  add('dead_tree', WORLD_WIDTH - 980, WORLD_HEIGHT - 820);

  const cloisterBushes = [
    [720, 330], [WORLD_WIDTH - 720, 330], [720, WORLD_HEIGHT - 330], [WORLD_WIDTH - 720, WORLD_HEIGHT - 330],
    [1180, 660], [WORLD_WIDTH - 1180, 660], [1180, WORLD_HEIGHT - 660], [WORLD_WIDTH - 1180, WORLD_HEIGHT - 660],
  ];
  for (const [x, y] of cloisterBushes) add('bush', x, y);

  const aisleBranches = [
    [WORLD_WIDTH / 2, 440],
    [WORLD_WIDTH / 2, WORLD_HEIGHT - 440],
    [760, WORLD_HEIGHT / 2],
    [WORLD_WIDTH - 760, WORLD_HEIGHT / 2],
    [WORLD_WIDTH / 2 - 180, WORLD_HEIGHT / 2 - 320],
    [WORLD_WIDTH / 2 + 180, WORLD_HEIGHT / 2 + 320],
  ];
  for (const [x, y] of aisleBranches) add('dry_branch', x, y);

  return obstacles;
}

function generateSataniaObstacles(): Obstacle[] {
  const obstacles: Obstacle[] = [];
  let id = 0;
  const add = (type: Obstacle['type'], x: number, y: number, extra: Partial<Obstacle> = {}) => {
    obstacles.push({ id: id++, type, x: Math.round(x), y: Math.round(y), ...extra });
  };

  const mutantTrees = [
    [360, 760], [420, 1620], [920, 2240],
    [1540, 430], [2080, 1970], [2680, 690],
    [WORLD_WIDTH - 360, 1160], [WORLD_WIDTH - 420, 2050],
  ];
  for (const [x, y] of mutantTrees) add('mutant_tree', x, y);

  const planters = [
    [560, 360], [640, 320], [720, 380],
    [1200, 620], [1290, 590], [1380, 650],
    [2040, 520], [2140, 550], [2240, 510],
    [2600, 860], [2700, 820], [2800, 890],
    [820, 1280], [920, 1240], [1020, 1310],
    [1500, 1560], [1600, 1520], [1705, 1585],
    [2310, 1770], [2410, 1730], [2510, 1800],
    [980, 2100], [1080, 2060], [1170, 2130],
  ];
  for (const [x, y] of planters) add('planter', x, y);

  const brokenTreeClusters = [
    [420, 500], [540, 860], [760, 1960], [940, 420], [1260, 940], [1840, 520], [2220, 1180], [2700, 1640], [2860, 420],
  ];
  for (const [x, y] of brokenTreeClusters) add('dead_tree', x, y);

  const thornStrands = [
    [520, 700], [690, 1040], [910, 1480], [1190, 1880], [1380, 520], [1690, 920], [1920, 1340], [2240, 1620], [2480, 2080], [2760, 1180],
    [1470, 1140], [1710, 1760], [2140, 760], [980, 820], [620, 2280], [2520, 420],
  ];
  for (const [x, y] of thornStrands) add('dry_branch', x, y);

  const corruptedGrowths = [
    [780, 320], [1090, 760], [1560, 680], [2320, 420], [2660, 920], [760, 1660], [1180, 1260], [1850, 1500], [2280, 2060], [2870, 1340],
  ];
  for (const [x, y] of corruptedGrowths) add('bush', x, y);

  const thornCorals = [
    [835, 300], [1460, 610], [1880, 500], [2860, 820], [1180, 1190], [1760, 1490], [2620, 1710], [1240, 2030],
  ];
  for (const [x, y] of thornCorals) add('thorn_coral', x, y);

  const voidDiscs = [
    [905, 365], [1540, 575], [2350, 575], [2910, 900], [1090, 1325], [1760, 1595], [2580, 1820], [1240, 2160],
  ];
  for (const [x, y] of voidDiscs) add('void_disc', x, y);

  const scatteredMarkers = [
    [980, 2180], [1480, 2080], [1980, 2120], [2500, 1960], [2900, 2280], [350, 1740], [410, 1260], [1740, 340],
  ];
  for (const [x, y] of scatteredMarkers) add('tomb', x, y);

  return obstacles;
}

function generateBloodTempleObstacles(): Obstacle[] {
  const obstacles: Obstacle[] = [];
  let id = 0;
  const add = (type: Obstacle['type'], x: number, y: number, extra: Partial<Obstacle> = {}) => {
    obstacles.push({ id: id++, type, x: Math.round(x), y: Math.round(y), ...extra });
  };

  const thrones = [
    [1600, 620], [1600, 1780], [1120, 1180], [2080, 1180], [1120, 1420], [2080, 1420],
  ];
  for (const [x, y] of thrones) add('bone_throne', x, y);

  const masts = [
    [820, 520], [1160, 520], [2040, 520], [2380, 520],
    [820, 1880], [1160, 1880], [2040, 1880], [2380, 1880],
    [1600, 900], [1600, 1500],
  ];
  for (const [x, y] of masts) add('bone_mast', x, y);

  const mutantTrees = [
    [310, 760], [360, WORLD_HEIGHT / 2], [310, 1640],
    [WORLD_WIDTH - 310, 760], [WORLD_WIDTH - 360, WORLD_HEIGHT / 2], [WORLD_WIDTH - 310, 1640],
  ];
  for (const [x, y] of mutantTrees) add('mutant_tree', x, y);

  const fountains = [
    [1600, 1200], [1600, 1020], [1600, 1380], [1320, 1200], [1880, 1200],
  ];
  for (const [x, y] of fountains) add('blood_fountain', x, y);

  const rails = [
    [980, 760], [1280, 760], [1920, 760], [2220, 760],
    [980, 1640], [1280, 1640], [1920, 1640], [2220, 1640],
    [860, 1200], [2340, 1200], [860, 1360], [2340, 1360],
  ];
  for (const [x, y] of rails) add('dry_branch', x, y);

  const bloodGrowth = [
    [760, 280], [2440, 280], [760, 2120], [2440, 2120], [1600, 300], [1600, 2100],
  ];
  for (const [x, y] of bloodGrowth) add('bush', x, y);

  return obstacles;
}

function generateMireObstacles(): Obstacle[] {
  const obstacles: Obstacle[] = [];
  let id = 0;
  const add = (type: Obstacle['type'], x: number, y: number, extra: Partial<Obstacle> = {}) => {
    obstacles.push({ id: id++, type, x: Math.round(x), y: Math.round(y), ...extra });
  };

  const lakes = [
    { x: 760, y: 700, rx: 110, ry: 50, shape: 'ellipse' },
    { x: 2330, y: 760, rx: 148, ry: 70, shape: 'irregular' },
    { x: 1500, y: 1760, rx: 178, ry: 82, shape: 'ellipse' },
    { x: 2740, y: 1820, rx: 94, ry: 44, shape: 'ellipse' },
  ];
  for (const lake of lakes) add('lake', lake.x, lake.y, lake);

  for (const lake of lakes) {
    const orbitCount = lake.rx > 140 ? 8 : 6;
    const ring = Math.max(lake.rx, lake.ry) + 34;
    for (let i = 0; i < orbitCount; i++) {
      const angle = (Math.PI * 2 * i) / orbitCount;
      const px = lake.x + Math.cos(angle) * ring;
      const py = lake.y + Math.sin(angle) * (ring * 0.72);
      add(i % 3 === 0 ? 'dead_tree' : 'bush', px, py);
    }
  }

  const causewayBranches = [
    [980, 1180], [1180, 1140], [1380, 1100], [1580, 1080], [1780, 1120], [1980, 1160],
    [1120, 1500], [1320, 1530], [1520, 1570], [1720, 1610], [1920, 1650],
  ];
  for (const [x, y] of causewayBranches) add('dry_branch', x, y);

  const perimeterTrees = [
    [420, 480], [540, 1220], [410, 1940], [980, 2140], [2220, 2140], [2790, 1580], [2740, 420], [1680, 320],
  ];
  for (const [x, y] of perimeterTrees) add('dead_tree', x, y);

  return obstacles;
}

function generateObstacles(map: MapDefinition): Obstacle[] {
  if (map.id === 'crypt') return generateSataniaObstacles();
  if (map.id === 'ossuary') return generateBloodTempleObstacles();
  if (map.id === 'cloister') return generateCloisterObstacles();
  if (map.id === 'mire') return generateMireObstacles();
  return generateGraveyardObstacles();
}

function generateEnemies(
  obstacles: Obstacle[],
  hordeLevel: number,
  map: MapDefinition,
  opts: { bossPhase?: boolean; difficultyTier?: number } = {}
): Record<string, Enemy> {
  if (map.explorationOnly) return {};
  const enemies: Record<string, Enemy> = {};
  const placed: Enemy[] = [];
  let enemyId = 0;
  const profile = HORDE_SCALING_PROFILES[hordeLevel] ?? HORDE_SCALING_PROFILES[1];
  const difficultyTier = Math.max(0, opts.difficultyTier ?? 0);
  const difficultyScale = 1 + difficultyTier * 0.18;
  const countScale = 1 + difficultyTier * 0.12;
  const bossPhase = Boolean(opts.bossPhase);
  const bossArchetype = BOSS_ARCHETYPES[map.bossType] ?? BOSS_ARCHETYPES.gargoyle;
  const archetypes: EnemyArchetype[] = bossPhase
    ? (bossArchetype ? [bossArchetype] : [])
    : getNormalArchetypesForMap(map.id);

  const canPlace = (x: number, y: number, enemyType: EnemyType, ignoreObstacles = false): boolean => {
    if (x < OBSTACLE_PLACEMENT_MARGIN || x > WORLD_WIDTH - OBSTACLE_PLACEMENT_MARGIN) return false;
    if (y < OBSTACLE_PLACEMENT_MARGIN || y > WORLD_HEIGHT - OBSTACLE_PLACEMENT_MARGIN) return false;
    if (Math.abs(x - WORLD_WIDTH / 2) < OBSTACLE_CENTER_CLEAR_RADIUS && Math.abs(y - WORLD_HEIGHT / 2) < OBSTACLE_CENTER_CLEAR_RADIUS) return false;
    if (!ignoreObstacles && obstacles.some(o => OverlapsObstacle(x, y, o))) return false;
    if (placed.some(e => distanceSq(x, y, e.x, e.y) < ENEMY_SEPARATION_DISTANCE * ENEMY_SEPARATION_DISTANCE)) return false;
    return true;
  };

  const addEnemy = (archetype: EnemyArchetype, x: number, y: number, isBoss: boolean) => {
    const id = `enemy_${enemyId++}`;
    const maxHealth = Math.max(1, Math.round(archetype.maxHealth * profile.healthMultiplier * difficultyScale));
    const enemy: Enemy = {
      id,
      type: archetype.type,
      isBoss,
      tier: archetype.tier,
      x,
      y,
      targetX: x,
      targetY: y,
      homeX: x,
      homeY: y,
      speed: archetype.speed * profile.speedMultiplier * (isBoss ? 1.02 : 1),
      maxHealth,
      health: maxHealth,
      aggroRange: archetype.aggroRange + profile.aggroBonus,
      attackRange: archetype.attackRange + profile.attackRangeBonus,
      damage: Math.max(1, Math.round(archetype.damage * profile.damageMultiplier * difficultyScale)),
      attackCooldownMs: Math.max(250, Math.round(archetype.attackCooldownMs * profile.cooldownMultiplier * Math.max(0.82, 1 - difficultyTier * 0.04))),
      lastAttackTime: 0,
      activeStatuses: [],
      specialCooldownMs: archetype.specialCooldownMs,
      ultimateCooldownMs: archetype.ultimateCooldownMs,
      lastSpecialTime: 0,
      lastUltimateTime: 0,
      visualScale: archetype.visualScale,
    };
    enemies[id] = enemy;
    placed.push(enemy);
  };

  for (const archetype of archetypes) {
    const countForHorde = bossPhase ? 1 : Math.max(1, Math.round(archetype.count * profile.countMultiplier * countScale));
    for (let i = 0; i < countForHorde; i++) {
      let spawnX = Math.round(OBSTACLE_PLACEMENT_MARGIN + Math.random() * (WORLD_WIDTH - OBSTACLE_PLACEMENT_MARGIN * 2));
      let spawnY = Math.round(OBSTACLE_PLACEMENT_MARGIN + Math.random() * (WORLD_HEIGHT - OBSTACLE_PLACEMENT_MARGIN * 2));

      if (bossPhase) {
        spawnX = Math.round(WORLD_WIDTH * 0.5 + (map.id === 'graveyard' ? 0 : (Math.random() - 0.5) * 260));
        spawnY = Math.round(WORLD_HEIGHT * 0.22 + (map.id === 'graveyard' ? 0 : (Math.random() - 0.5) * 160));
      }

      let placedEnemy = false;
      for (let attempt = 0; attempt < 420; attempt++) {
        if (canPlace(spawnX, spawnY, archetype.type, bossPhase)) {
          addEnemy(archetype, spawnX, spawnY, bossPhase);
          placedEnemy = true;
          break;
        }

        if (bossPhase) {
          spawnX = Math.round(WORLD_WIDTH * 0.5 + (Math.random() - 0.5) * 360);
          spawnY = Math.round(WORLD_HEIGHT * 0.18 + (Math.random() - 0.5) * 220);
        } else {
          spawnX = Math.round(OBSTACLE_PLACEMENT_MARGIN + Math.random() * (WORLD_WIDTH - OBSTACLE_PLACEMENT_MARGIN * 2));
          spawnY = Math.round(OBSTACLE_PLACEMENT_MARGIN + Math.random() * (WORLD_HEIGHT - OBSTACLE_PLACEMENT_MARGIN * 2));
        }
      }

      if (!placedEnemy) {
        addEnemy(
          archetype,
          Math.max(OBSTACLE_PLACEMENT_MARGIN, Math.min(WORLD_WIDTH - OBSTACLE_PLACEMENT_MARGIN, spawnX)),
          Math.max(OBSTACLE_PLACEMENT_MARGIN, Math.min(WORLD_HEIGHT - OBSTACLE_PLACEMENT_MARGIN, spawnY)),
          bossPhase,
        );
      }
    }
  }

  return enemies;
}

function IsDamageOverTime(status: ActiveStatus): boolean {
  return status.kind === 'bleed' || status.kind === 'poison' || status.kind === 'toxic';
}

function GetBodyRadius(target: CombatTarget): number {
  return IsEnemy(target) ? ENEMY_RADIUS : PLAYER_RADIUS;
}

export class GameStateManager implements CombatApi {
  private pendingActions: PendingAction[] = [];
  private decoys: Decoy[] = [];
  private memories: Record<string, PlayerMemory> = {};
  private nextEffectId = 1;
  private ascensionEndsAtMs: number | null = null;
  private ascensionCount = 0;
  private sphynxPyramidOrder: Record<string, string[]> = {};
  private pendingAreaStrikes: PendingAreaStrike[] = [];
  private pendingEnemyStrikes: PendingEnemyStrike[] = [];
  private pendingEnemyBasicAttacks: PendingEnemyBasicAttack[] = [];
  private pendingMedusaDodges: PendingMedusaDodge[] = [];
  private batChannels: Record<string, BatChannelState> = {};
  private enemyWindups: Record<string, { kind: 'special' | 'ultimate'; shape: 'circle' | 'cone' | 'line'; resolveAt: number; telegraphId?: string; targetX: number; targetY: number; radius?: number; arc?: number; angle?: number; width?: number; length?: number; damage: number; slowPct?: number; sourceType: EnemyType; }> = {};
  private lastAcceptedMoveAtMs: Record<string, number> = {};
  private sessionWipePendingRejoin = false;
  private currentHordeLevel = 1;
  private readonly maxHordeLevel = 3;
  private currentCycleMaps: MapDefinition[] = selectMapsForCycle();
  private currentMapIndex = 0;
  private cycleCount = 0; // maps cleared in current run
  private inBossPhase = false;

  private state: GameState = {
    players: {},
    enemies: {},
    summons: {},
    totalPlayers: 0,
    tick: 0,
    obstacles: generateObstacles(this.currentMap()),
    visibilityRadius: VISIBILITY_RADIUS,
    healPacks: {},
    telegraphs: [],
    enemyEffects: [],
    abilityEffects: [],
    session: undefined,
    rankingTop: readRankingTop(),
  };

  constructor() {
    this.state.enemies = generateEnemies(this.state.obstacles, this.currentHordeLevel, this.currentMap(), { bossPhase: false, difficultyTier: this.difficultyTier });
    this.state.session = this.buildSessionMeta();
  }

  private get difficultyTier(): number {
    return Math.floor(this.cycleCount / MAPS_PER_CYCLE);
  }

  private currentMap(): MapDefinition {
    if (this.currentCycleMaps.length === 0) return MAP_POOL[0] ?? { id: 'graveyard', name: 'Graves of Nihilia', bossType: 'reaper' };
    return this.currentCycleMaps[this.currentMapIndex % this.currentCycleMaps.length];
  }

  private startNewMapCycle(): void {
    this.currentCycleMaps = selectMapsForCycle();
    this.currentMapIndex = 0;
  }

  private buildSessionMeta(): SessionStateMeta {
    const map = this.currentMap();
    return {
      mapId: map.id,
      mapName: map.name,
      hordeIndex: this.currentHordeLevel,
      bossPhase: this.inBossPhase,
      cycleCount: this.cycleCount,
      difficultyTier: this.difficultyTier,
      ascensionRemainingMs: this.ascensionEndsAtMs === null ? null : Math.max(0, this.ascensionEndsAtMs - Date.now()),
    };
  }

  resetSessionState(): void {
    this.sphynxPyramidOrder = {};
    this.pendingAreaStrikes = [];
    this.pendingEnemyStrikes = [];
    this.pendingEnemyBasicAttacks = [];
    this.pendingMedusaDodges = [];
    this.batChannels = {};
    this.pendingActions = [];
    this.decoys = [];
    this.memories = {};
    this.ascensionEndsAtMs = null;
    this.ascensionCount = 0;
    this.lastAcceptedMoveAtMs = {};
    this.sessionWipePendingRejoin = false;
    this.currentHordeLevel = 1;
    this.cycleCount = 0;
    this.startNewMapCycle();
    this.inBossPhase = false;
    const map = this.currentMap();
    const obstacles = generateObstacles(map);

    this.state = {
      players: {},
      enemies: generateEnemies(obstacles, this.currentHordeLevel, map, { bossPhase: false, difficultyTier: this.difficultyTier }),
      summons: {},
      totalPlayers: 0,
      tick: 0,
      obstacles,
      visibilityRadius: VISIBILITY_RADIUS,
      healPacks: {},
      telegraphs: [],
      enemyEffects: [],
      abilityEffects: [],
      session: this.buildSessionMeta(),
      rankingTop: readRankingTop(),
    };
  }

  private spawnNextEnemyHorde(): void {
    if (this.inBossPhase) return;
    const map = this.currentMap();
    if (map.explorationOnly) {
      this.state.enemies = {};
      this.state.session = this.buildSessionMeta();
      return;
    }
    if (this.currentHordeLevel >= this.maxHordeLevel) {
      // Time for boss phase
      this.inBossPhase = true;
      this.state.enemies = generateEnemies(this.state.obstacles, this.currentHordeLevel, map, { bossPhase: true, difficultyTier: this.difficultyTier });
      this.state.session = this.buildSessionMeta();
      return;
    }
    const nextHordeLevel = this.currentHordeLevel + 1;
    this.state.enemies = generateEnemies(this.state.obstacles, nextHordeLevel, map, { bossPhase: false, difficultyTier: this.difficultyTier });
    this.currentHordeLevel = nextHordeLevel;
    this.state.session = this.buildSessionMeta();
  }

  addPlayer(player: Player): void {
    player.activeCooldowns = player.activeCooldowns || createEmptyCooldowns();
    player.activeStatuses = player.activeStatuses || [];
    player.castState = player.castState ?? null;
    player.isDead = Boolean(player.isDead);
    player.deathStartedAtMs = player.deathStartedAtMs || 0;
    player.deathDeadlineMs = player.deathDeadlineMs || 0;
    player.pvpEnabled = Boolean(player.pvpEnabled);
    player.hiddenAbilityId = GetStartingHiddenAbility(player.design);
    // Late arrivals catch up during the next break.
    player.pendingPicks = Math.min(MAX_CATCH_UP_PICKS, this.ascensionCount);
    if (this.ascensionEndsAtMs !== null) this.OfferAscension(player);
    this.lastAcceptedMoveAtMs[player.id] = Date.now();
    this.state.players[player.id] = player;
    this.state.totalPlayers = Object.keys(this.state.players).length;
    this.sphynxPyramidOrder[player.id] = [];
  }

  // Find a safe spawn position that does not overlap obstacles or other players
  findSpawnPosition(): { x: number; y: number } {
    const attempts = 1000;
    for (let i = 0; i < attempts; i++) {
      const x = OBSTACLE_PLACEMENT_MARGIN + Math.floor(Math.random() * (WORLD_WIDTH - OBSTACLE_PLACEMENT_MARGIN * 2));
      const y = OBSTACLE_PLACEMENT_MARGIN + Math.floor(Math.random() * (WORLD_HEIGHT - OBSTACLE_PLACEMENT_MARGIN * 2));

      // Keep center clear as in obstacle placement
      if (Math.abs(x - WORLD_WIDTH / 2) < OBSTACLE_CENTER_CLEAR_RADIUS && Math.abs(y - WORLD_HEIGHT / 2) < OBSTACLE_CENTER_CLEAR_RADIUS) continue;

      // Avoid obstacles
      const hitObs = this.state.obstacles.some(o => OverlapsObstacle(x, y, o));
      if (hitObs) continue;

      // Avoid spawning on top of other players (simple distance check)
      const tooCloseToPlayer = Object.values(this.state.players).some(p => {
        if (p.isDead) return false;
        const dx = p.x - x;
        const dy = p.y - y;
        return Math.sqrt(dx * dx + dy * dy) < (PLAYER_HALF_W + 8); // buffer
      });
      if (tooCloseToPlayer) continue;

      // Avoid spawning on top of enemies
      const tooCloseToEnemy = Object.values(this.state.enemies).some(e => {
        return distanceSq(e.x, e.y, x, y) < ENEMY_PLAYER_SPAWN_BUFFER * ENEMY_PLAYER_SPAWN_BUFFER;
      });
      if (tooCloseToEnemy) continue;

      return { x, y };
    }

    // Fallback: return a clamped random position
    return {
      x: Math.max(0, Math.min(WORLD_WIDTH, Math.floor(Math.random() * WORLD_WIDTH))),
      y: Math.max(0, Math.min(WORLD_HEIGHT, Math.floor(Math.random() * WORLD_HEIGHT))),
    };
  }

  removePlayer(playerId: string): void {
    this.stopBatUltimateChannel(playerId, false);
    this.pendingAreaStrikes = this.pendingAreaStrikes.filter((s) => s.ownerPlayerId !== playerId);
    this.pendingMedusaDodges = this.pendingMedusaDodges.filter((d) => d.playerId !== playerId);
    delete this.lastAcceptedMoveAtMs[playerId];
    delete this.memories[playerId];
    delete this.state.players[playerId];
    delete this.sphynxPyramidOrder[playerId];
    for (const [id, summon] of Object.entries(this.state.summons)) {
      if (summon.ownerPlayerId === playerId) delete this.state.summons[id];
    }
    this.state.totalPlayers = Object.keys(this.state.players).length;
  }

  getPlayer(playerId: string): Player | undefined {
    return this.state.players[playerId];
  }

  private markPlayerDead(player: Player): void {
    this.stopBatUltimateChannel(player.id, false);
    player.health = 0;
    player.action = 'idle';
    player.activeStatuses = [];
    player.castState = null;
    player.isDead = true;
    player.deathStartedAtMs = Date.now();
    player.deathDeadlineMs = 0;
  }

  reenterPlayer(playerId: string): boolean {
    const player = this.state.players[playerId];
    if (!player || !player.isDead) return false;
    this.respawnPlayer(player);
    return true;
  }

  getExpiredDeadPlayerIds(now = Date.now()): string[] {
    void now;
    const expired: string[] = [];
    return expired;
  }

  private isCooldownReady(player: Player, slot: AbilitySlot, now: number): boolean {
    const cooldown = player.activeCooldowns[slot];
    return !cooldown || cooldown.expiresAtMs <= now;
  }

  private setCooldown(player: Player, slot: AbilitySlot, durationMs: number, now: number): void {
    player.activeCooldowns[slot] = {
      slot,
      durationMs,
      expiresAtMs: now + durationMs,
    };
  }

  private directionFromPlayer(player: Player, targetX?: number, targetY?: number): { x: number; y: number } {
    if (typeof targetX === 'number' && typeof targetY === 'number') {
      const dx = targetX - player.x;
      const dy = targetY - player.y;
      const mag = Math.hypot(dx, dy);
      if (mag > 0.001) return { x: dx / mag, y: dy / mag };
    }
    return { x: 1, y: 0 };
  }

  private clampTargetToRange(player: Player, maxRange: number, targetX?: number, targetY?: number): { x: number; y: number } {
    if (typeof targetX !== 'number' || typeof targetY !== 'number') {
      return { x: player.x, y: player.y };
    }

    const dx = targetX - player.x;
    const dy = targetY - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= 0.001) return { x: player.x, y: player.y };
    if (dist <= maxRange) {
      return {
        x: Math.max(0, Math.min(WORLD_WIDTH, targetX)),
        y: Math.max(0, Math.min(WORLD_HEIGHT, targetY)),
      };
    }

    const nx = dx / dist;
    const ny = dy / dist;
    return {
      x: Math.max(0, Math.min(WORLD_WIDTH, player.x + nx * maxRange)),
      y: Math.max(0, Math.min(WORLD_HEIGHT, player.y + ny * maxRange)),
    };
  }

  private computeCatSpecialAirTarget(player: Player, range: number, targetX?: number, targetY?: number): { x: number; y: number } {
    const maxRange = Math.max(24, range);
    if (typeof targetX === 'number' && typeof targetY === 'number') {
      return this.clampTargetToRange(player, maxRange, targetX, targetY);
    }

    const dir = this.directionFromPlayer(player, targetX, targetY);
    return {
      x: Math.max(0, Math.min(WORLD_WIDTH, player.x + dir.x * maxRange)),
      y: Math.max(0, Math.min(WORLD_HEIGHT, player.y + dir.y * maxRange)),
    };
  }

  private resolveCatSpecialVisualTarget(player: Player, range: number, targetX?: number, targetY?: number): { x: number; y: number } {
    const airTarget = this.computeCatSpecialAirTarget(player, range, targetX, targetY);
    const aim = this.directionFromPlayer(player, airTarget.x, airTarget.y);
    const arcCos = Math.cos((120 * Math.PI / 180) / 2);

    let best: { x: number; y: number } | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    const consider = (tx: number, ty: number, radiusPad: number) => {
      const dist = distance(player.x, player.y, tx, ty);
      if (dist > range + radiusPad) return;

      const safeDist = Math.max(0.001, dist);
      const dirX = (tx - player.x) / safeDist;
      const dirY = (ty - player.y) / safeDist;
      if ((dirX * aim.x + dirY * aim.y) < arcCos) return;

      const score = distanceSq(tx, ty, airTarget.x, airTarget.y) + dist * dist * 0.2;
      if (score < bestScore) {
        bestScore = score;
        best = { x: tx, y: ty };
      }
    };

    for (const enemy of Object.values(this.state.enemies)) {
      consider(enemy.x, enemy.y, ENEMY_RADIUS);
    }
    for (const target of Object.values(this.state.players)) {
      if (target.id === player.id || target.isDead) continue;
      if (!this.isPvpAllowed(player, target)) continue;
      consider(target.x, target.y, PLAYER_RADIUS);
    }

    return best ?? airTarget;
  }

  private isPvpAllowed(attacker: Player, target: Player): boolean {
    if (attacker.id === target.id) return false;
    if (attacker.isDead || target.isDead) return false;
    return attacker.pvpEnabled && target.pvpEnabled;
  }

  private resolveMeleeVisualTarget(
    caster: Player,
    range: number,
    targetX?: number,
    targetY?: number,
    arcDegrees = 150
  ): { x: number; y: number } {
    const hasAim = typeof targetX === 'number' && typeof targetY === 'number';
    const fallback = hasAim
      ? this.clampTargetToRange(caster, Math.max(24, range), targetX, targetY)
      : { x: Math.max(0, Math.min(WORLD_WIDTH, caster.x + Math.max(18, range * 0.68))), y: caster.y };
    const aim = hasAim ? this.directionFromPlayer(caster, targetX, targetY) : { x: 1, y: 0 };
    const arcCos = Math.cos((Math.max(15, Math.min(359, arcDegrees)) * Math.PI / 180) / 2);

    let best: { x: number; y: number } | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    const consider = (tx: number, ty: number, radiusPad: number) => {
      const dist = distance(caster.x, caster.y, tx, ty);
      if (dist > range + radiusPad) return;

      if (hasAim && arcDegrees < 359) {
        const safeDist = Math.max(0.001, dist);
        const dirX = (tx - caster.x) / safeDist;
        const dirY = (ty - caster.y) / safeDist;
        if ((dirX * aim.x + dirY * aim.y) < arcCos) return;
      }

      const score = distanceSq(tx, ty, fallback.x, fallback.y) + dist * dist * 0.14;
      if (score < bestScore) {
        bestScore = score;
        best = { x: tx, y: ty };
      }
    };

    for (const enemy of Object.values(this.state.enemies)) {
      consider(enemy.x, enemy.y, ENEMY_RADIUS);
    }

    for (const target of Object.values(this.state.players)) {
      if (target.id === caster.id || target.isDead) continue;
      if (!this.isPvpAllowed(caster, target)) continue;
      consider(target.x, target.y, PLAYER_RADIUS);
    }

    return best ?? fallback;
  }

  GetTargets(caster: Player): CombatTarget[] {
    const rivals = Object.values(this.state.players).filter((target) => this.isPvpAllowed(caster, target));
    return [...Object.values(this.state.enemies), ...rivals];
  }

  TargetsInCircle(caster: Player, center: Point, radius: number): CombatTarget[] {
    return this.GetTargets(caster).filter((target) =>
      distance(center.x, center.y, target.x, target.y) <= radius + GetBodyRadius(target));
  }

  TargetsInCone(caster: Player, angle: number, length: number, arcDegrees: number): CombatTarget[] {
    const nearby = this.TargetsInCircle(caster, caster, length);
    if (arcDegrees >= 359) return nearby;
    const arcCos = Math.cos((Math.max(15, arcDegrees) * Math.PI / 180) / 2);
    return nearby.filter((target) => {
      const dist = Math.max(0.001, distance(caster.x, caster.y, target.x, target.y));
      return ((target.x - caster.x) * Math.cos(angle) + (target.y - caster.y) * Math.sin(angle)) / dist >= arcCos;
    });
  }

  TargetsInLine(caster: Player, from: Point, angle: number, length: number, width: number): CombatTarget[] {
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    return this.GetTargets(caster).filter((target) => {
      const pad = GetBodyRadius(target);
      const forward = (target.x - from.x) * dirX + (target.y - from.y) * dirY;
      const lateral = Math.abs((target.y - from.y) * dirX - (target.x - from.x) * dirY);
      return forward >= -pad && forward <= length + pad && lateral <= width / 2 + pad;
    });
  }

  GetAllies(center: Point, radius: number): Player[] {
    return Object.values(this.state.players).filter((player) =>
      !player.isDead && distance(center.x, center.y, player.x, player.y) <= radius + PLAYER_RADIUS);
  }

  DealDamage(caster: Player, target: CombatTarget, baseDamage: number, source: DamageSource): number {
    if (!IsAlive(target)) return 0;
    let damage = baseDamage * caster.damageMultiplier;
    if (hasStatus(caster, 'cat_rage')) damage *= this.Tune(caster, 'ultimate.rage', 1.18);
    if (source !== 'dot' && source !== 'proc') damage = this.Tune(caster, `${source}.damage`, damage);
    damage *= 1 + (FindStatus(target, 'exposed')?.value ?? 0);
    this.ForEachEnhancement(caster, (strategy, stacks) => {
      damage *= strategy.GetDamageFactor?.(this, caster, target, source, stacks) ?? 1;
    });

    const amount = Math.max(1, Math.round(damage));
    if (IsEnemy(target)) this.damageEnemyTarget(target, amount, caster, source);
    else this.damagePlayerTarget(target, amount, caster);

    if (source !== 'dot' && source !== 'proc') {
      this.ForEachEnhancement(caster, (strategy, stacks) => strategy.OnHit?.(this, caster, target, source, amount, stacks));
    }
    return amount;
  }

  ApplyDamageOverTime(caster: Player, target: CombatTarget, kind: 'bleed' | 'poison' | 'toxic', totalDamage: number, durationMs: number, intervalMs = 500): void {
    if (!target.activeStatuses) target.activeStatuses = [];
    const value = Math.max(1, Math.round(totalDamage * caster.damageMultiplier * intervalMs / durationMs));
    // The extra millisecond lets the last tick land before the status expires.
    const remainingMs = durationMs + 1;
    const existing = target.activeStatuses.find((status) =>
      status.kind === kind && status.sourcePlayerId === caster.id && status.tickIntervalMs === intervalMs);
    if (existing) {
      existing.remainingMs = Math.max(existing.remainingMs, remainingMs);
      existing.value = Math.max(existing.value ?? 0, value);
      return;
    }
    target.activeStatuses.push({
      id: statusId(kind), kind, sourcePlayerId: caster.id, remainingMs, tickIntervalMs: intervalMs, tickTimerMs: 0, value,
    });
  }

  AddStatus(target: CombatTarget, kind: StatusKind, remainingMs: number, extra: Partial<ActiveStatus> = {}): void {
    addOrRefreshStatus(target, { id: statusId(kind), kind, remainingMs, value: 1, ...extra });
  }

  // Bosses are only slowed: hidden abilities come back too fast to allow a permanent freeze.
  Petrify(caster: Player, target: CombatTarget, durationMs: number): void {
    if (IsEnemy(target) && target.isBoss) this.Slow(target, durationMs);
    else this.AddStatus(target, 'petrify', durationMs, { sourcePlayerId: caster.id });
  }

  Slow(target: CombatTarget, durationMs: number): void {
    this.AddStatus(target, 'slow', durationMs);
  }

  Push(target: CombatTarget, from: Point, pushDistance: number): void {
    if (IsEnemy(target) && target.isBoss) return;
    const angle = GetAngle(from, target);
    const to = {
      x: Math.max(0, Math.min(WORLD_WIDTH, target.x + Math.cos(angle) * pushDistance)),
      y: Math.max(0, Math.min(WORLD_HEIGHT, target.y + Math.sin(angle) * pushDistance)),
    };
    const resolved = ResolveMove(target, to, this.state.obstacles);
    if (IsEnemy(target)) {
      target.x = resolved.x;
      target.y = resolved.y;
    } else {
      this.DisplacePlayer(target, resolved.x, resolved.y);
    }
  }

  Blink(player: Player, to: Point): void {
    const x = Math.max(0, Math.min(WORLD_WIDTH, to.x));
    const y = Math.max(0, Math.min(WORLD_HEIGHT, to.y));
    if (this.state.obstacles.some((obstacle) => OverlapsObstacle(x, y, obstacle))) return;
    this.DisplacePlayer(player, x, y);
  }

  AddDecoy(at: Point, durationMs: number): void {
    this.decoys.push({ ...at, expiresAtMs: Date.now() + durationMs });
  }

  Later(owner: Player, delayMs: number, run: () => void): void {
    this.pendingActions.push({ ownerId: owner.id, triggerAtMs: Date.now() + delayMs, run });
  }

  AddEffect(effect: Omit<AbilityEffect, 'id' | 'expiresAtMs'>): void {
    (this.state.abilityEffects ??= []).push({ ...effect, id: `effect_${this.nextEffectId++}`, expiresAtMs: Date.now() + effect.durationMs });
  }

  ReduceCooldown(player: Player, slot: AbilitySlot, amountMs: number): void {
    const cooldown = player.activeCooldowns[slot];
    if (cooldown) cooldown.expiresAtMs -= amountMs;
  }

  GetMemory(player: Player): PlayerMemory {
    return (this.memories[player.id] ??= {});
  }

  Tune(player: Player, key: TuneKey, baseValue: number): number {
    let value = baseValue;
    this.ForEachEnhancement(player, (strategy, stacks) => {
      value = strategy.tune?.[key]?.(value, stacks, player, this.GetMemory(player)) ?? value;
    });
    return value;
  }

  private ForEachEnhancement(player: Player, visit: (strategy: EnhancementStrategy, stacks: number) => void): void {
    for (const [id, stacks] of Object.entries(player.enhancements) as [EnhancementId, number][]) {
      visit(ENHANCEMENT_STRATEGIES[id], stacks);
    }
  }

  private Resolve(player: Player, cast: ResolvedCast): void {
    this.ForEachEnhancement(player, (strategy) => strategy.OnResolve?.(this, player, cast));
  }

  private RunPendingActions(now: number): void {
    const due = this.pendingActions.filter((action) => action.triggerAtMs <= now);
    this.pendingActions = this.pendingActions.filter((action) => action.triggerAtMs > now);
    for (const action of due) {
      const owner = this.state.players[action.ownerId];
      if (owner && !owner.isDead) action.run();
    }
  }

  private RefreshStats(player: Player): void {
    const base = CREEP_STATS[player.design];
    const previousMaxHealth = player.maxHealth;
    player.maxHealth = Math.round(this.Tune(player, 'maxHealth', base.maxHealth));
    player.damageMultiplier = this.Tune(player, 'damage', 1);
    if (!player.isDead) {
      const gained = Math.max(0, player.maxHealth - previousMaxHealth);
      player.health = Math.min(player.maxHealth, player.health + gained);
    }
  }

  private OfferAscension(player: Player): void {
    player.ascensionOffer = null;
    if (player.pendingPicks <= 0) return;
    const offer = BuildOffer(player, GetMaxHiddenTier(this.ascensionCount));
    if (offer.length > 0) player.ascensionOffer = offer;
    else player.pendingPicks = 0;
  }

  PickAscension(playerId: string, cardIndex: number): boolean {
    const player = this.state.players[playerId];
    if (!player?.ascensionOffer || this.ascensionEndsAtMs === null) return false;
    if (!Number.isInteger(cardIndex)) return false;
    const card = player.ascensionOffer[cardIndex];
    if (!card) return false;

    if (card.kind === 'hidden') {
      player.hiddenAbilityId = card.id;
    } else {
      const enhancement: Enhancement = ENHANCEMENTS[card.id];
      player.enhancements[card.id] = Math.min(enhancement.maxStacks, (player.enhancements[card.id] ?? 0) + 1);
      this.RefreshStats(player);
    }
    player.pendingPicks -= 1;
    this.OfferAscension(player);
    return true;
  }

  private StartAscension(now: number): void {
    this.ascensionCount += 1;
    this.ascensionEndsAtMs = now + ASCENSION_BREAK_MS;
    for (const player of Object.values(this.state.players)) {
      player.pendingPicks += 1;
      this.OfferAscension(player);
    }
  }

  private IsAscensionOver(now: number): boolean {
    if (this.ascensionEndsAtMs === null) return true;
    const players = Object.values(this.state.players);
    if (players.every((player) => player.pendingPicks === 0)) {
      this.ascensionEndsAtMs = Math.min(this.ascensionEndsAtMs, now + ASCENSION_CLOSE_MS);
    }
    if (now < this.ascensionEndsAtMs) return false;

    for (const player of players) {
      while (player.ascensionOffer) this.PickAscension(player.id, Math.floor(Math.random() * player.ascensionOffer.length));
    }
    this.ascensionEndsAtMs = null;
    return true;
  }

  private applyConeDamageAndPetrify(caster: Player, damage: number, targetX?: number, targetY?: number): void {
    const range = this.Tune(caster, 'ultimate.range', MEDUSA_ULTIMATE_CONE_RANGE);
    const arc = this.Tune(caster, 'ultimate.arc', MEDUSA_ULTIMATE_CONE_ARC_DEGREES);
    const petrifyMs = this.Tune(caster, 'ultimate.petrifyMs', MEDUSA_ULTIMATE_PETRIFY_MS);
    const hasAim = typeof targetX === 'number' && typeof targetY === 'number';
    const aim = this.directionFromPlayer(caster, targetX, targetY);
    const angle = Math.atan2(aim.y, aim.x);

    if (range !== MEDUSA_ULTIMATE_CONE_RANGE || arc !== MEDUSA_ULTIMATE_CONE_ARC_DEGREES) {
      this.AddEffect({ shape: 'cone', theme: 'gorgon', x: caster.x, y: caster.y, angle, length: range, arc, durationMs: 420 });
    }
    for (const target of this.TargetsInCone(caster, angle, range, hasAim ? arc : 360)) {
      this.DealDamage(caster, target, damage, 'ultimate');
      this.Paralyze(caster, target, petrifyMs, MEDUSA_ULTIMATE_PETRIFY_MS);
    }
  }

  private Paralyze(caster: Player, target: CombatTarget, durationMs: number, bossLimitMs: number): void {
    const remainingMs = IsEnemy(target) && target.isBoss ? Math.min(durationMs, bossLimitMs) : durationMs;
    this.AddStatus(target, 'petrify', remainingMs, { sourcePlayerId: caster.id });
  }

  private addTelegraph(telegraph: Omit<EnemyTelegraph, 'id' | 'createdAtMs'>): string {
    const id = `tel_${Math.random().toString(36).slice(2, 8)}_${Date.now().toString(36)}`;
    const createdAtMs = Date.now();
    const next: EnemyTelegraph = { id, createdAtMs, ...telegraph };
    if (!this.state.telegraphs) this.state.telegraphs = [];
    this.state.telegraphs.push(next);
    return id;
  }

  private removeTelegraph(id?: string): void {
    if (!id || !this.state.telegraphs) return;
    this.state.telegraphs = this.state.telegraphs.filter((t) => t.id !== id);
  }

  private clearTelegraphForEnemy(enemyId: string): void {
    if (!this.state.telegraphs) return;
    this.state.telegraphs = this.state.telegraphs.filter((t) => t.enemyId !== enemyId);
  }

  private addEnemyTriggerEffect(effect: Omit<EnemyTriggerEffect, 'id' | 'createdAtMs'>): string {
    const id = `fx_${Math.random().toString(36).slice(2, 8)}_${Date.now().toString(36)}`;
    const createdAtMs = Date.now();
    const next: EnemyTriggerEffect = { id, createdAtMs, ...effect };
    if (!this.state.enemyEffects) this.state.enemyEffects = [];
    this.state.enemyEffects.push(next);
    return id;
  }

  private pruneTelegraphs(now: number): void {
    if (!this.state.telegraphs || this.state.telegraphs.length === 0) return;
    this.state.telegraphs = this.state.telegraphs.filter((t) => t.expiresAtMs > now);
  }

  private pruneEnemyTriggerEffects(now: number): void {
    if (!this.state.enemyEffects || this.state.enemyEffects.length === 0) return;
    this.state.enemyEffects = this.state.enemyEffects.filter((effect) => effect.expiresAtMs > now);
  }

  private trySpawnHealPack(enemy: Enemy, killer?: Player): void {
    const dropChance = killer ? this.Tune(killer, 'healPackChance', HEAL_PACK_DROP_CHANCE) : HEAL_PACK_DROP_CHANCE;
    if (Math.random() > dropChance) return;
    const healAmount = HEAL_PACK_MIN + Math.floor(Math.random() * (HEAL_PACK_MAX - HEAL_PACK_MIN + 1));
    const id = `heal_${enemy.id}_${Date.now().toString(36)}`;
    this.state.healPacks = this.state.healPacks || {};
    this.state.healPacks[id] = {
      id,
      x: enemy.x,
      y: enemy.y,
      healAmount,
      spawnedAtMs: Date.now(),
    };
  }

  private handleEnemyDeath(enemy: Enemy, killer?: Player): void {
    const id = enemy.id;
    delete this.state.enemies[id];
    this.clearTelegraphForEnemy(id);
    this.state.enemyEffects = (this.state.enemyEffects || []).filter((effect) => effect.enemyId !== id);
    this.pendingEnemyStrikes = this.pendingEnemyStrikes.filter((strike) => {
      const keep = strike.sourceId !== id;
      if (!keep && strike.telegraphId) this.removeTelegraph(strike.telegraphId);
      return keep;
    });
    this.trySpawnHealPack(enemy, killer);
  }

  private damagePlayersInCircle(cx: number, cy: number, radius: number, damage: number, slowPct?: number, attacker?: Enemy): number {
    let hits = 0;
    for (const player of Object.values(this.state.players)) {
      if (player.isDead) continue;
      if (distance(cx, cy, player.x, player.y) <= radius + PLAYER_RADIUS) {
        this.damagePlayerTarget(player, damage, attacker);
        if (slowPct && slowPct > 0) {
          addOrRefreshStatus(player, {
            id: statusId('slow'),
            kind: 'slow',
            remainingMs: 1400,
            value: Math.min(1, Math.max(0.05, slowPct)),
          });
        }
        hits++;
      }
    }
    return hits;
  }

  private damagePlayersInCone(originX: number, originY: number, dirX: number, dirY: number, range: number, arcDegrees: number, damage: number, attacker?: Enemy): number {
    const arcCos = Math.cos((Math.max(15, Math.min(359, arcDegrees)) * Math.PI / 180) / 2);
    let hits = 0;
    for (const player of Object.values(this.state.players)) {
      if (player.isDead) continue;
      const dist = distance(originX, originY, player.x, player.y);
      if (dist > range + PLAYER_RADIUS) continue;
      const safe = Math.max(0.001, dist);
      const pdx = (player.x - originX) / safe;
      const pdy = (player.y - originY) / safe;
      if ((pdx * dirX + pdy * dirY) < arcCos) continue;
      this.damagePlayerTarget(player, damage, attacker);
      hits++;
    }
    return hits;
  }

  private damagePlayersInLine(originX: number, originY: number, targetX: number, targetY: number, length: number, width: number, damage: number, slowPct?: number, attacker?: Enemy): number {
    let hits = 0;
    const dx = targetX - originX;
    const dy = targetY - originY;
    const dist = Math.max(0.001, Math.sqrt(dx * dx + dy * dy));
    const nx = dx / dist;
    const ny = dy / dist;
    const halfW = Math.max(4, width / 2);
    const len = Math.max(1, length);

    for (const player of Object.values(this.state.players)) {
      if (player.isDead) continue;
      const vx = player.x - originX;
      const vy = player.y - originY;
      const proj = vx * nx + vy * ny;
      if (proj < -PLAYER_RADIUS || proj > len + PLAYER_RADIUS) continue;
      const perp = Math.abs(vx * ny - vy * nx);
      if (perp > halfW + PLAYER_RADIUS) continue;
      this.damagePlayerTarget(player, damage, attacker);
      if (slowPct && slowPct > 0) {
        addOrRefreshStatus(player, {
          id: statusId('slow'),
          kind: 'slow',
          remainingMs: 1400,
          value: Math.min(1, Math.max(0.05, slowPct)),
        });
      }
      hits++;
    }
    return hits;
  }

  private resolveEnemyStrike(strike: PendingEnemyStrike): void {
    const lineEffect = strike.shape === 'line' ? lineCasterEffectKind(strike.sourceType) : null;
    if (lineEffect) {
      this.addEnemyTriggerEffect({
        enemyId: strike.sourceId,
        sourceType: strike.sourceType,
        kind: lineEffect,
        x: strike.originX,
        y: strike.originY,
        targetX: strike.targetX,
        targetY: strike.targetY,
        angle: Math.atan2(strike.targetY - strike.originY, strike.targetX - strike.originX),
        length: strike.length,
        expiresAtMs: Date.now() + 380,
      });
    }

    if (strike.shape === 'circle') {
      this.damagePlayersInCircle(strike.targetX, strike.targetY, strike.radius ?? 60, strike.damage, strike.slowPct, this.state.enemies[strike.sourceId]);
      return;
    }

    this.damagePlayersInLine(
      strike.originX,
      strike.originY,
      strike.targetX,
      strike.targetY,
      strike.length ?? 240,
      strike.width ?? 42,
      strike.damage,
      strike.slowPct,
      this.state.enemies[strike.sourceId],
    );
  }

  private scheduleEnemyStrike(strike: PendingEnemyStrike): void {
    this.pendingEnemyStrikes.push(strike);
  }

  private queueEnemyAbility(
    enemy: Enemy,
    now: number,
    payload: { kind: 'special' | 'ultimate'; shape: 'circle' | 'cone' | 'line'; targetX: number; targetY: number; radius?: number; arc?: number; angle?: number; width?: number; length?: number; damage: number; slowPct?: number; windupMs: number }
  ): void {
    const expiresAtMs = now + payload.windupMs + 200;
    const telegraphAngle = payload.angle ?? (payload.shape === 'line'
      ? Math.atan2(payload.targetY - enemy.y, payload.targetX - enemy.x)
      : undefined);
    const telegraphX = payload.shape === 'line' ? enemy.x : payload.targetX;
    const telegraphY = payload.shape === 'line' ? enemy.y : payload.targetY;
    const telegraphId = this.addTelegraph({
      enemyId: enemy.id,
      shape: payload.shape,
      x: telegraphX,
      y: telegraphY,
      radius: payload.radius,
      length: payload.length,
      width: payload.width,
      angle: telegraphAngle,
      arc: payload.arc,
      expiresAtMs,
    });

    this.enemyWindups[enemy.id] = {
      kind: payload.kind,
      shape: payload.shape,
      resolveAt: now + payload.windupMs,
      telegraphId,
      targetX: payload.targetX,
      targetY: payload.targetY,
      radius: payload.radius,
      arc: payload.arc,
      angle: telegraphAngle,
      width: payload.width,
      length: payload.length,
      damage: payload.damage,
      slowPct: payload.slowPct,
      sourceType: enemy.type,
    };

    if (payload.kind === 'special') enemy.lastSpecialTime = now;
    if (payload.kind === 'ultimate') enemy.lastUltimateTime = now;
  }

  private resolveEnemyWindup(enemyId: string, now: number): void {
    const pending = this.enemyWindups[enemyId];
    if (!pending || pending.resolveAt > now) return;
    delete this.enemyWindups[enemyId];
    this.removeTelegraph(pending.telegraphId);

    const enemy = this.state.enemies[enemyId];
    if (!enemy) return;
    const resolveNow = now;

    switch (pending.shape) {
      case 'circle':
        this.damagePlayersInCircle(pending.targetX, pending.targetY, pending.radius ?? 60, pending.damage, pending.slowPct, enemy);
        break;
      case 'cone':
        this.damagePlayersInCone(
          enemy.x,
          enemy.y,
          pending.angle ? Math.cos(pending.angle) : 1,
          pending.angle ? Math.sin(pending.angle) : 0,
          pending.length ?? pending.radius ?? 160,
          pending.arc ?? 80,
          pending.damage,
          enemy,
        );
        break;
      case 'line':
        this.damagePlayersInLine(
          enemy.x,
          enemy.y,
          pending.targetX,
          pending.targetY,
          pending.length ?? 240,
          pending.width ?? 40,
          pending.damage,
          pending.slowPct,
          enemy,
        );
        break;
    }

    const pendingLineEffect = pending.shape === 'line' ? lineCasterEffectKind(pending.sourceType) : null;
    const pendingBurstEffect = pending.shape === 'circle' ? burstEffectKind(pending.sourceType) : null;
    const pendingBruiserEffect = pending.shape === 'line' ? bruiserEffectKind(pending.sourceType) : null;

    if (pendingLineEffect) {
      this.addEnemyTriggerEffect({
        enemyId,
        sourceType: pending.sourceType,
        kind: pendingLineEffect,
        x: enemy.x,
        y: enemy.y,
        targetX: pending.targetX,
        targetY: pending.targetY,
        angle: Math.atan2(pending.targetY - enemy.y, pending.targetX - enemy.x),
        length: pending.length,
        expiresAtMs: resolveNow + 380,
      });
    } else if (pendingBurstEffect) {
      this.addEnemyTriggerEffect({
        enemyId,
        sourceType: pending.sourceType,
        kind: pendingBurstEffect,
        x: pending.targetX,
        y: pending.targetY,
        radius: pending.radius ?? 80,
        expiresAtMs: resolveNow + 560,
      });
    } else if (pendingBruiserEffect) {
      this.addEnemyTriggerEffect({
        enemyId,
        sourceType: pending.sourceType,
        kind: pendingBruiserEffect,
        x: enemy.x,
        y: enemy.y,
        targetX: pending.targetX,
        targetY: pending.targetY,
        angle: Math.atan2(pending.targetY - enemy.y, pending.targetX - enemy.x),
        length: pending.length,
        width: pending.width,
        expiresAtMs: resolveNow + 420,
      });
    }

    if (isLineCasterEnemy(pending.sourceType) && pending.shape === 'line') {
      const followupAt = resolveNow + 260;

      this.scheduleEnemyStrike({
        id: `${pending.sourceType}_return_${enemy.id}_${resolveNow.toString(36)}`,
        sourceId: enemy.id,
        sourceType: pending.sourceType,
        triggerAtMs: followupAt,
        shape: 'line',
        originX: pending.targetX,
        originY: pending.targetY,
        targetX: enemy.x,
        targetY: enemy.y,
        length: pending.length,
        width: pending.width,
        damage: Math.max(4, Math.round(pending.damage * 0.85)),
        slowPct: pending.slowPct,
      });
    } else if (isBurstEnemy(pending.sourceType) && pending.shape === 'circle') {
      const ectoRadius = Math.max(40, Math.round((pending.radius ?? 80) * 0.82));
      const ectoDamage = Math.max(5, Math.round(pending.damage * 0.6));
      const ticks = 3;
      const interval = 420;
      const telegraphId = this.addTelegraph({
        enemyId,
        shape: 'circle',
        x: pending.targetX,
        y: pending.targetY,
        radius: ectoRadius,
        expiresAtMs: resolveNow + ticks * interval + 220,
      });

      this.scheduleEnemyStrike({
        id: `ghoul_ecto_${enemy.id}_${resolveNow.toString(36)}`,
        sourceId: enemy.id,
        sourceType: 'ghoul',
        triggerAtMs: resolveNow + interval,
        shape: 'circle',
        originX: pending.targetX,
        originY: pending.targetY,
        targetX: pending.targetX,
        targetY: pending.targetY,
        radius: ectoRadius,
        damage: ectoDamage,
        slowPct: pending.slowPct,
        repeatIntervalMs: interval,
        ticksRemaining: ticks,
        telegraphId,
      });
    }
  }

  private startBatUltimateChannel(player: Player, now: number): void {
    this.batChannels[player.id] = {
      playerId: player.id,
      startedAtMs: now,
      lastTickAtMs: now,
      targetX: player.x,
      targetY: player.y,
    };

    player.castState = {
      slot: 'ultimate',
      startedAtMs: now,
      castDurationMs: BAT_CHANNEL_MAX_MS,
      targetX: player.x,
      targetY: player.y,
    };
    player.action = 'ultimate';
  }

  private stopBatUltimateChannel(playerId: string, forceIdle = true): void {
    const channel = this.batChannels[playerId];
    if (!channel) return;
    delete this.batChannels[playerId];

    const player = this.state.players[playerId];
    if (!player) return;
    if (player.castState?.slot === 'ultimate') player.castState = null;
    if (forceIdle && player.action === 'ultimate') player.action = 'idle';
  }

  private cancelPlayerCast(player: Player): void {
    this.pendingAreaStrikes = this.pendingAreaStrikes.filter((strike) => strike.ownerPlayerId !== player.id);
    this.pendingMedusaDodges = this.pendingMedusaDodges.filter((dash) => dash.playerId !== player.id);

    if (this.isBatUltimateChanneling(player.id)) {
      this.stopBatUltimateChannel(player.id, true);
      return;
    }

    if (!player.castState) return;
    player.castState = null;
    if (player.action !== 'move') player.action = 'idle';
  }

  private cancelEnemyWindup(enemyId: string): void {
    const pending = this.enemyWindups[enemyId];
    if (!pending) return;
    this.removeTelegraph(pending.telegraphId);
    delete this.enemyWindups[enemyId];
  }

  private cancelEnemyBasicAttack(enemyId: string): void {
    this.pendingEnemyBasicAttacks = this.pendingEnemyBasicAttacks.filter((attack) => attack.enemyId !== enemyId);
  }

  isBatUltimateChanneling(playerId: string): boolean {
    return Boolean(this.batChannels[playerId]);
  }

  releaseHeldAbility(playerId: string, slot: AbilitySlot): void {
    if (slot === 'ultimate') {
      this.stopBatUltimateChannel(playerId, true);
    }
  }

  private queueEnemyBasicAttack(enemy: Enemy, target: Player, now: number): void {
    this.cancelEnemyBasicAttack(enemy.id);
    enemy.lastAttackTime = now;
    this.pendingEnemyBasicAttacks.push({
      enemyId: enemy.id,
      targetPlayerId: target.id,
      triggerAtMs: now + ENEMY_BASIC_ATTACK_WINDUP_MS,
      damage: enemy.damage,
      range: enemy.attackRange,
    });
  }

  private resolveEnemyBasicAttack(pending: PendingEnemyBasicAttack): void {
    const enemy = this.state.enemies[pending.enemyId];
    const target = this.state.players[pending.targetPlayerId];
    if (!enemy || !target || target.isDead) return;
    if (hasStatus(enemy, 'petrify')) return;
    if (distance(enemy.x, enemy.y, target.x, target.y) > pending.range + PLAYER_RADIUS) return;
    this.damagePlayerTarget(target, pending.damage, enemy);
  }

  private damagePlayerTarget(target: Player, amount: number, attacker?: CombatTarget): void {
    if (target.isDead || hasStatus(target, 'untouchable')) return;
    if (Math.random() < this.Tune(target, 'avoid', 0)) return;

    let damage = hasStatus(target, 'golden_armor') ? Math.ceil(amount / 3) : amount;
    damage *= 1 - (FindStatus(target, 'guard')?.value ?? 0);
    if (attacker) damage *= 1 - (FindStatus(attacker, 'weakened')?.value ?? 0);
    damage = Math.max(1, Math.round(this.Tune(target, 'taken', damage)));

    const shield = FindStatus(target, 'shield');
    if (shield) {
      const absorbed = Math.min(damage, shield.value ?? 0);
      shield.value = (shield.value ?? 0) - absorbed;
      damage -= absorbed;
    }

    target.health = Math.max(0, target.health - damage);
    if (damage > 0 && this.isBatUltimateChanneling(target.id) && !this.Tune(target, 'ultimate.unbroken', 0)) {
      this.stopBatUltimateChannel(target.id, true);
    }
    if (target.health <= 0 && !this.TryRevive(target)) {
      this.markPlayerDead(target);
      return;
    }
    if (attacker && IsAlive(attacker)) {
      this.ForEachEnhancement(target, (strategy) => strategy.OnHurt?.(this, target, attacker));
    }
  }

  private TryRevive(player: Player): boolean {
    const healthRatio = this.Tune(player, 'revive', 0);
    const memory = this.GetMemory(player);
    if (healthRatio <= 0 || memory.hasRevived) return false;
    memory.hasRevived = 1;
    player.health = Math.round(player.maxHealth * healthRatio);
    this.AddEffect({ shape: 'circle', theme: 'blood', x: player.x, y: player.y, radius: 90, durationMs: 500 });
    return true;
  }

  private damageEnemyTarget(target: Enemy, amount: number, killer?: Player, source: DamageSource = 'proc'): void {
    if (!IsAlive(target)) return;
    target.health = Math.max(0, target.health - amount);
    if (target.health > 0) return;

    this.handleEnemyDeath(target, killer);
    if (!killer) return;
    if (FindStatus(target, 'toxic', killer.id)) {
      for (const neighbour of this.TargetsInCircle(killer, target, 100)) {
        this.ApplyDamageOverTime(killer, neighbour, 'poison', killer.statDamage, 2000);
      }
    }
    if (source !== 'proc') this.ForEachEnhancement(killer, (strategy) => strategy.OnKill?.(this, killer, target, source));
  }

  Heal(player: Player, amount: number): void {
    if (player.isDead) return;
    if (amount <= 0) return;
    const overflow = player.health + amount - player.maxHealth;
    player.health = Math.min(player.maxHealth, player.health + amount);

    const maxShield = this.Tune(player, 'overflowShield', 0);
    if (overflow <= 0 || maxShield <= 0) return;
    const shield = FindStatus(player, 'shield')?.value ?? 0;
    this.AddStatus(player, 'shield', 10000, { value: Math.min(maxShield, shield + overflow) });
  }

  private applyMeleeHit(
    caster: Player,
    source: 'basic' | 'special',
    damage: number,
    range: number,
    targetX?: number,
    targetY?: number,
    arcDegrees = 150,
    lifeStealRatio = 0
  ): void {
    const hasAim = typeof targetX === 'number' && typeof targetY === 'number';
    const aim = this.directionFromPlayer(caster, targetX, targetY);
    let totalDamageDealt = 0;

    for (const target of this.TargetsInCone(caster, Math.atan2(aim.y, aim.x), range, hasAim ? arcDegrees : 360)) {
      totalDamageDealt += this.DealDamage(caster, target, damage, source);
      this.tryApplyBleed(caster, target);
    }

    if (lifeStealRatio > 0 && totalDamageDealt > 0) {
      this.Heal(caster, Math.max(1, Math.round(totalDamageDealt * lifeStealRatio)));
    }
  }

  private tryApplyBleed(caster: Player, target: CombatTarget): void {
    if (!hasStatus(caster, 'cat_rage')) return;
    const alreadyBleeding = hasStatus(target, 'bleed');
    const tickDamage = this.Tune(caster, 'ultimate.bleed', 1);
    this.ApplyDamageOverTime(caster, target, 'bleed', tickDamage * 5, 15000, 3000);

    // Cat rage bonus: if target was already bleeding, apply extra burst.
    if (alreadyBleeding) this.DealDamage(caster, target, caster.statDamage * 0.5, 'proc');
  }

  private applySphynxUltimate(player: Player, targetX?: number, targetY?: number): void {
    const forward = this.directionFromPlayer(player, targetX, targetY);
    const spawnX = Math.max(0, Math.min(WORLD_WIDTH, Math.round(player.x + forward.x * SPHYNX_PYRAMID_SUMMON_DISTANCE)));
    const spawnY = Math.max(0, Math.min(WORLD_HEIGHT, Math.round(player.y + forward.y * SPHYNX_PYRAMID_SUMMON_DISTANCE)));

    const ownerQueue = this.sphynxPyramidOrder[player.id] || [];
    while (ownerQueue.length >= 3) {
      const removed = ownerQueue.shift();
      if (removed) delete this.state.summons[removed];
    }

    const summonId = `summon_pyramid_${player.id}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    this.state.summons[summonId] = {
      id: summonId,
      ownerPlayerId: player.id,
      type: 'sphynx_pyramid',
      x: spawnX,
      y: spawnY,
      createdAtMs: Date.now(),
      lifeMs: this.Tune(player, 'ultimate.lifeMs', 18000),
      data: {
        pullRadius: 260,
        missileRadius: 180,
        pullStrength: 3.4,
        missileDamage: this.Tune(player, 'ultimate.missileDamage', 9),
        missileIntervalMs: this.Tune(player, 'ultimate.missileIntervalMs', 2000),
        missileTimerMs: 0,
      },
    };

    ownerQueue.push(summonId);
    this.sphynxPyramidOrder[player.id] = ownerQueue;
  }

  private applyCatDodgeTrailDamage(player: Player, fromX: number, fromY: number): number {
    const segmentLen = Math.max(1, distance(fromX, fromY, player.x, player.y));
    const threshold = 24;
    const crossed = this.GetTargets(player).filter((target) =>
      distance(fromX, fromY, target.x, target.y) + distance(player.x, player.y, target.x, target.y) <= segmentLen + threshold);
    const damage = this.Tune(player, 'dodge.flatDamage', 16);
    for (const target of crossed) this.DealDamage(player, target, damage, 'dodge');
    return crossed.length;
  }

  private GetCooldownMs(player: Player, slot: AbilitySlot, baseMs: number): number {
    return Math.round(this.Tune(player, 'cooldown', this.Tune(player, `${slot}.cooldown`, baseMs)));
  }

  private CastHidden(player: Player, now: number, targetX?: number, targetY?: number): boolean {
    if (!player.hiddenAbilityId) return false;
    const ability = HIDDEN_ABILITIES[player.hiddenAbilityId];
    const direction = this.directionFromPlayer(player, targetX, targetY);
    const aim = typeof targetX === 'number' && typeof targetY === 'number'
      ? { x: targetX, y: targetY }
      : { x: player.x + direction.x, y: player.y + direction.y };
    const cast = new HiddenCast(this, player, aim, this.Tune(player, 'hidden.range', 1), ability.path);

    this.setCooldown(player, 'hidden', this.GetCooldownMs(player, 'hidden', ability.cooldownMs), now);
    if (HIDDEN_STRATEGIES[player.hiddenAbilityId](cast) === false) {
      player.activeCooldowns.hidden = null;
      return false;
    }
    player.castState = { slot: 'hidden', startedAtMs: now, castDurationMs: HIDDEN_CAST_MS, targetX: aim.x, targetY: aim.y };
    player.action = 'attack';
    return true;
  }

  tryCastAbility(playerId: string, slot: AbilitySlot, targetX?: number, targetY?: number): boolean {
    const player = this.state.players[playerId];
    if (!player) return false;
    if (player.isDead) return false;

    const now = Date.now();
    if (
      player.design === 'medusa' &&
      slot !== 'ultimate' &&
      player.castState?.slot === 'special' &&
      now - player.castState.startedAtMs < MEDUSA_SPECIAL_CAST_LOCK_MS
    ) {
      return false;
    }
    if (!this.isCooldownReady(player, slot, now)) return false;
    if (slot === 'hidden') return this.CastHidden(player, now, targetX, targetY);

    const ability = CREEP_KITS[player.design].abilities[slot];
    if (!ability) return false;
    const from = { x: player.x, y: player.y };
    let hits = 0;
    this.setCooldown(player, slot, this.GetCooldownMs(player, slot, ability.cooldownMs), now);

    let assignedCastStateInSwitch = false;

    const medusaSpecialComboActive =
      player.design === 'medusa' &&
      slot === 'ultimate' &&
      player.castState?.slot === 'special' &&
      now - player.castState.startedAtMs < MEDUSA_SPECIAL_CAST_LOCK_MS + MEDUSA_SPECIAL_RETURN_ANIM_MS;

    switch (slot) {
      case 'basic': {
        const attack = BASIC_ATTACKS[player.design];
        const damage = attack.flatDamage + Math.max(1, Math.round(player.statDamage * attack.ratio));
        const range = this.Tune(player, 'basic.range', ability.range + attack.extraRange);
        const arc = this.Tune(player, 'basic.arc', attack.arc);
        const visualTarget = player.design === 'bat' ? this.resolveMeleeVisualTarget(player, range, targetX, targetY, arc) : null;
        this.applyMeleeHit(player, 'basic', damage, range, targetX, targetY, arc, this.Tune(player, 'basic.lifeSteal', attack.lifeSteal));
        if (visualTarget) {
          player.castState = {
            slot: 'basic',
            startedAtMs: now,
            castDurationMs: ability.castMs,
            targetX: visualTarget.x,
            targetY: visualTarget.y,
          };
          assignedCastStateInSwitch = true;
        }
        player.action = 'attack';
        break;
      }
      case 'dodge': {
        const dir = this.directionFromPlayer(player, targetX, targetY);
        const fromX = player.x;
        const fromY = player.y;
        const dodgeDistance = this.Tune(player, 'dodge.range', player.design === 'cat'
          ? 176
          : player.design === 'sphynx'
            ? 88
            : player.design === 'vampire'
              ? 92
              : player.design === 'medusa'
                ? Math.max(150, ability.range)
                : player.design === 'bat'
                  ? 170
                  : player.design === 'zombie'
                    ? 120
                    : 120);
        const dashTargetX = player.x + dir.x * dodgeDistance;
        const dashTargetY = player.y + dir.y * dodgeDistance;
            const ignoreObstacles = player.design === 'bat' || player.design === 'medusa';

            if (player.design === 'medusa') {
              const castDurationMs = Math.max(560, this.Tune(player, 'dodge.castMs', ability.castMs));
              const triggerAtMs = now + Math.round(castDurationMs * MEDUSA_DODGE_TRIGGER_RATIO);
              this.pendingMedusaDodges.push({
                playerId: player.id,
                triggerAtMs,
                dashTargetX,
                dashTargetY,
                dodgeDistance,
              });

              player.castState = {
                slot: 'dodge',
                startedAtMs: now,
                castDurationMs,
                targetX: dashTargetX,
                targetY: dashTargetY,
              };
              assignedCastStateInSwitch = true;
            } else {
              const moved = this.dashPlayer(player.id, dashTargetX, dashTargetY, dodgeDistance, ignoreObstacles);
              if (!moved) {
                player.activeCooldowns.dodge = null;
                return false;
              }
            }

            if (player.design === 'cat') hits = this.applyCatDodgeTrailDamage(player, fromX, fromY);
        if (player.design === 'zombie') {
          addOrRefreshStatus(player, {
            id: statusId('hidden'),
            kind: 'hidden',
            remainingMs: ZOMBIE_DODGE_HIDDEN_MS,
            value: 1,
          });
        }
        if (player.design === 'vampire') {
          addOrRefreshStatus(player, {
            id: statusId('vampire_puddle'),
            kind: 'vampire_puddle',
            remainingMs: VAMPIRE_PUDDLE_MS,
            tickIntervalMs: 500,
            tickTimerMs: 0,
            value: Math.max(2, Math.round(player.maxHealth * 0.03)),
          });
        }
        player.action = 'dodge';
        break;
      }
      case 'special': {
        if (player.design === 'sphynx') {
          addOrRefreshStatus(player, {
            id: statusId('golden_armor'),
            kind: 'golden_armor',
            remainingMs: SPHYNX_GOLDEN_ARMOR_DURATION_MS,
            value: 0.66,
          });
        } else if (player.design === 'cat') {
          // Two-hit slash burst; visual target locks to hit target in short range,
          // otherwise it is thrown to air at short range.
          const range = this.Tune(player, 'special.range', ability.range);
          const strikes = this.Tune(player, 'special.strikes', 2);
          const strikeDamage = 10 + Math.max(1, Math.round(player.statDamage * 0.55));
          const specialTarget = this.resolveCatSpecialVisualTarget(player, range, targetX, targetY);
          for (let strike = 0; strike < strikes; strike++) {
            this.applyMeleeHit(player, 'special', strikeDamage, range, specialTarget.x, specialTarget.y, 108 + strike * 14);
          }
          player.castState = {
            slot: 'special',
            startedAtMs: now,
            castDurationMs: ability.castMs,
            targetX: specialTarget.x,
            targetY: specialTarget.y,
          };
          assignedCastStateInSwitch = true;
        } else if (player.design === 'bat') {
          const paralyzeMs = this.Tune(player, 'special.petrifyMs', BAT_SPECIAL_PARALYZE_MS);
          for (const target of this.TargetsInCircle(player, player, ability.range)) {
            this.Paralyze(player, target, paralyzeMs, BAT_SPECIAL_PARALYZE_MS);
          }

          player.castState = {
            slot: 'special',
            startedAtMs: now,
            castDurationMs: ability.castMs,
            targetX: player.x,
            targetY: player.y,
          };
          assignedCastStateInSwitch = true;
        } else if (player.design === 'medusa') {
          const facing = this.directionFromPlayer(player, targetX, targetY);
          const depth = this.Tune(player, 'special.range', Math.max(80, ability.range));
          const centerDistance = Math.max(64, depth * 0.56);
          const center = {
            x: Math.max(0, Math.min(WORLD_WIDTH, player.x + facing.x * centerDistance)),
            y: Math.max(0, Math.min(WORLD_HEIGHT, player.y + facing.y * centerDistance)),
          };
          this.pendingAreaStrikes.push({
            id: `medusa_special_${player.id}_${now.toString(36)}`,
            ownerPlayerId: player.id,
            kind: 'medusa_special',
            triggerAtMs: now + MEDUSA_SPECIAL_CAST_LOCK_MS,
            originX: player.x,
            originY: player.y,
            dirX: facing.x,
            dirY: facing.y,
            depth,
            halfWidth: MEDUSA_SPECIAL_HALF_WIDTH,
            damage: Math.max(1, Math.round(player.statDamage * 2.2)),
          });

          player.castState = {
            slot: 'special',
            startedAtMs: now,
            castDurationMs: MEDUSA_SPECIAL_CAST_LOCK_MS + MEDUSA_SPECIAL_RETURN_ANIM_MS,
            targetX: center.x,
            targetY: center.y,
          };
          assignedCastStateInSwitch = true;
        }
        player.action = 'special';
        break;
      }
      case 'ultimate': {
        if (player.design === 'sphynx') {
          this.applySphynxUltimate(player, targetX, targetY);
        } else if (player.design === 'cat') {
          addOrRefreshStatus(player, {
            id: statusId('cat_rage'),
            kind: 'cat_rage',
            remainingMs: CAT_RAGE_DURATION_MS,
            value: 1,
          });
        } else if (player.design === 'medusa') {
          this.applyConeDamageAndPetrify(player, Math.max(1, Math.round(player.statDamage * 3.5)), targetX, targetY);
        } else if (player.design === 'bat') {
          this.startBatUltimateChannel(player, now);
        }
        player.action = medusaSpecialComboActive ? 'special' : 'ultimate';
        break;
      }
    }

    if (!(slot === 'ultimate' && player.design === 'bat') && !assignedCastStateInSwitch && !medusaSpecialComboActive) {
      player.castState = {
        slot,
        startedAtMs: now,
        castDurationMs: ability.castMs,
        targetX,
        targetY,
      };
    }
    if (slot === 'basic' || slot === 'dodge') player.lastActionTime = now;

    const resolvesLater = player.design === 'medusa' && (slot === 'dodge' || slot === 'special');
    if (!resolvesLater) {
      const direction = this.directionFromPlayer(player, targetX, targetY);
      this.Resolve(player, { slot, from, aim: { x: targetX ?? from.x + direction.x, y: targetY ?? from.y + direction.y }, hits });
    }

    return true;
  }

  private IsMovementLocked(player: Player): boolean {
    if (player.isDead || hasStatus(player, 'petrify')) return true;
    if (player.design !== 'medusa' || !player.castState) return false;
    if (player.castState.slot === 'dodge') return true;
    return player.castState.slot === 'special' &&
      Date.now() - player.castState.startedAtMs < MEDUSA_SPECIAL_CAST_LOCK_MS;
  }

  private DisplacePlayer(player: Player, x: number, y: number): void {
    player.x = x;
    player.y = y;
    player.moveEpoch += 1;
  }

  updatePlayerPosition(playerId: string, x: number, y: number, epoch: number): boolean {
    const player = this.state.players[playerId];
    if (!player) return false;
    // Moves sent before the client saw the last displacement would drag the player back.
    if (epoch !== player.moveEpoch) return false;
    if (this.IsMovementLocked(player)) return false;
    const prevX = player.x;
    const prevY = player.y;
    const now = Date.now();
    const previousAcceptedAtMs = this.lastAcceptedMoveAtMs[playerId] ?? now;
    const elapsedMs = Math.max(
      MIN_MOVEMENT_WINDOW_MS,
      Math.min(MAX_MOVEMENT_WINDOW_MS, now - previousAcceptedAtMs)
    );

    // Validate coordinates are within world bounds
    let clampedX = Math.max(0, Math.min(WORLD_WIDTH, x));
    let clampedY = Math.max(0, Math.min(WORLD_HEIGHT, y));

    // Clamp movement by elapsed time and the creep's configured speed stat.
    let dx = clampedX - player.x;
    let dy = clampedY - player.y;
    const moveDist = Math.sqrt(dx * dx + dy * dy);
    const maxMoveDistance = getMoveDistanceForElapsed(player.statSpeed, elapsedMs) + MOVEMENT_TOLERANCE_UNITS;
    if (moveDist > maxMoveDistance && moveDist > 0.001) {
      const scale = maxMoveDistance / moveDist;
      dx *= scale;
      dy *= scale;
      clampedX = Math.max(0, Math.min(WORLD_WIDTH, player.x + dx));
      clampedY = Math.max(0, Math.min(WORLD_HEIGHT, player.y + dy));
    }

    const resolved = ResolveMove(player, { x: clampedX, y: clampedY }, this.state.obstacles);
    if (resolved.x === prevX && resolved.y === prevY) return false;
    player.x = resolved.x;
    player.y = resolved.y;

    this.lastAcceptedMoveAtMs[playerId] = now;

    player.action = 'move';
    if (this.isBatUltimateChanneling(playerId) && distance(prevX, prevY, player.x, player.y) > 0.5) {
      this.stopBatUltimateChannel(playerId, false);
    }
    return true;
  }

  setPlayerAction(playerId: string, action: PlayerAction): boolean {
    const player = this.state.players[playerId];
    if (!player) return false;
    if (player.isDead) return false;

    const now = Date.now();
    if (action === 'attack' || action === 'dodge') {
      if (now - player.lastActionTime < ACTION_COOLDOWN_MS) {
        return false; // Rate limit
      }
      player.lastActionTime = now;
    }

    player.action = action;
    return true;
  }

  setPlayerIdle(playerId: string): void {
    const player = this.state.players[playerId];
    if (player && player.action === 'move') {
      player.action = 'idle';
    }
  }

  getState(): GameState {
    return this.state;
  }

  getVisibleStateForPlayer(playerId: string): GameState {
    const local = this.state.players[playerId];
    if (!local) {
      return {
        players: {},
        enemies: {},
        summons: {},
        totalPlayers: this.state.totalPlayers,
        tick: this.state.tick,
        obstacles: [],
        visibilityRadius: this.state.visibilityRadius,
        session: this.buildSessionMeta(),
        rankingTop: this.state.rankingTop,
      };
    }

    const radius = this.state.visibilityRadius;
    const radiusSq = radius * radius;
    const visiblePlayers: Record<string, Player> = {};
    local.movementLocked = this.IsMovementLocked(local);

    for (const [id, p] of Object.entries(this.state.players)) {
      const dx = p.x - local.x;
      const dy = p.y - local.y;
      if (id === playerId || (dx * dx + dy * dy) <= radiusSq) {
        visiblePlayers[id] = p;
      }
    }

    const visibleObstacles = this.state.obstacles.filter((o) => {
      const { rx, ry } = getObstacleHalfExtents(o);
      const obstacleRadius = Math.max(rx, ry) + OBSTACLE_VISIBILITY_PADDING;
      const dx = o.x - local.x;
      const dy = o.y - local.y;
      const maxDist = radius + obstacleRadius;
      return (dx * dx + dy * dy) <= maxDist * maxDist;
    });

    const visibleEnemies: Record<string, Enemy> = {};
    for (const [id, enemy] of Object.entries(this.state.enemies)) {
      const enemyPadding = enemy.isBoss ? 90 : 54;
      const maxDist = radius + enemyPadding;
      if (distanceSq(enemy.x, enemy.y, local.x, local.y) <= maxDist * maxDist) {
        visibleEnemies[id] = enemy;
      }
    }

    const visibleSummons: GameState['summons'] = {};
    for (const [id, summon] of Object.entries(this.state.summons)) {
      if (distanceSq(summon.x, summon.y, local.x, local.y) <= (radius + 120) * (radius + 120)) {
        visibleSummons[id] = summon;
      }
    }

    const visibleHealPacks: Record<string, HealPack> = {};
    for (const [id, pack] of Object.entries(this.state.healPacks || {})) {
      const maxDist = radius + HEAL_PACK_RADIUS + 48;
      if (distanceSq(pack.x, pack.y, local.x, local.y) <= maxDist * maxDist) {
        visibleHealPacks[id] = pack;
      }
    }

    const visibleTelegraphs = (this.state.telegraphs || []).filter((t) => {
      const pad = t.radius ?? Math.max(t.length ?? 0, 60);
      const maxDist = radius + pad + 120;
      return distanceSq(t.x, t.y, local.x, local.y) <= maxDist * maxDist;
    });

    const visibleEnemyEffects = (this.state.enemyEffects || []).filter((effect) => {
      const pad = effect.radius ?? effect.width ?? effect.length ?? 90;
      const maxDistSq = (radius + pad + 120) * (radius + pad + 120);
      if (distanceSq(effect.x, effect.y, local.x, local.y) <= maxDistSq) return true;
      if (typeof effect.targetX === 'number' && typeof effect.targetY === 'number') {
        return distanceSq(effect.targetX, effect.targetY, local.x, local.y) <= maxDistSq;
      }
      return false;
    });

    const visibleAbilityEffects = (this.state.abilityEffects ?? []).filter((effect) =>
      distance(effect.x, effect.y, local.x, local.y) <= radius + Math.max(effect.radius ?? 0, effect.length ?? 0) + 120);

    return {
      players: visiblePlayers,
      enemies: visibleEnemies,
      summons: visibleSummons,
      totalPlayers: this.state.totalPlayers,
      tick: this.state.tick,
      obstacles: visibleObstacles,
      visibilityRadius: radius,
      healPacks: visibleHealPacks,
      telegraphs: visibleTelegraphs,
      enemyEffects: visibleEnemyEffects,
      abilityEffects: visibleAbilityEffects,
      session: this.buildSessionMeta(),
      rankingTop: this.state.rankingTop,
    };
  }

  private moveEnemy(enemy: Enemy, targetX: number, targetY: number, speedMultiplier = 1): void {
    if (hasStatus(enemy, 'petrify')) return;
    const dx = targetX - enemy.x;
    const dy = targetY - enemy.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 0.001) return;

    const slowed = hasStatus(enemy, 'slow') ? 0.55 : 1;
    const step = enemy.speed * speedMultiplier * slowed;
    const nx = dx / dist;
    const ny = dy / dist;
    const candidateX = Math.max(0, Math.min(WORLD_WIDTH, enemy.x + nx * step));
    const candidateY = Math.max(0, Math.min(WORLD_HEIGHT, enemy.y + ny * step));

    if (isHoverBossEnemy(enemy.type)) {
      enemy.x = candidateX;
      enemy.y = candidateY;
      return;
    }

    const resolved = ResolveMove(enemy, { x: candidateX, y: candidateY }, this.state.obstacles);
    enemy.x = resolved.x;
    enemy.y = resolved.y;
  }

  private respawnPlayer(player: Player): void {
    this.stopBatUltimateChannel(player.id, false);
    this.sessionWipePendingRejoin = false;
    this.lastAcceptedMoveAtMs[player.id] = Date.now();
    const spawn = this.findSpawnPosition();
    this.DisplacePlayer(player, spawn.x, spawn.y);
    player.health = player.maxHealth;
    player.action = 'idle';
    player.activeStatuses = [];
    player.castState = null;
    player.isDead = false;
    player.deathStartedAtMs = 0;
    player.deathDeadlineMs = 0;
  }

  private updateEnemies(): void {
    const now = Date.now();
    const players = Object.values(this.state.players).filter((p) => !p.isDead);

    for (const enemy of Object.values(this.state.enemies)) {
      let queuedAbility = false;
      // Resolve pending windups first
      const windup = this.enemyWindups[enemy.id];
      if (windup) {
        this.resolveEnemyWindup(enemy.id, now);
        const stillPending = this.enemyWindups[enemy.id];
        if (stillPending && stillPending.resolveAt > now) {
          enemy.targetX = stillPending.targetX;
          enemy.targetY = stillPending.targetY;
          continue;
        }
      }

      const decoy = enemy.isBoss ? undefined : this.decoys.find((d) => distance(d.x, d.y, enemy.x, enemy.y) <= DECOY_RANGE);
      if (decoy) {
        this.moveEnemy(enemy, decoy.x, decoy.y);
        continue;
      }

      let closest: Player | undefined;
      let closestDistSq = Number.POSITIVE_INFINITY;

      for (const p of players) {
        if (!enemy.isBoss && hasStatus(p, 'hidden')) continue;
        const dSq = distanceSq(p.x, p.y, enemy.x, enemy.y);
        if (dSq < closestDistSq) {
          closestDistSq = dSq;
          closest = p;
        }
      }

      if (closest && closestDistSq <= enemy.aggroRange * enemy.aggroRange) {
        enemy.targetX = closest.x;
        enemy.targetY = closest.y;
        const dist = Math.sqrt(closestDistSq);

        // Decide on special/ultimate casts when in range and off cooldown
        const specialReady = enemy.specialCooldownMs ? now - (enemy.lastSpecialTime ?? 0) >= enemy.specialCooldownMs : false;
        const ultimateReady = enemy.ultimateCooldownMs ? now - (enemy.lastUltimateTime ?? 0) >= enemy.ultimateCooldownMs : false;

        if (!this.enemyWindups[enemy.id]) {
          if (ultimateReady && enemy.isBoss) {
            if (enemy.type === 'reaper') {
              const len = 320;
              const width = 92;
              const windupMs = 1050;
              const targetX = closest.x;
              const targetY = closest.y;
              this.queueEnemyAbility(enemy, now, {
                kind: 'ultimate',
                shape: 'line',
                targetX,
                targetY,
                length: len,
                width,
                damage: Math.max(10, Math.round(enemy.damage * 2.1)),
                slowPct: 0.35,
                windupMs,
              });
              queuedAbility = true;
            } else {
              // Winged Satania bosses and gargoyles use a radial devastation burst.
              const windupMs = 920;
              const radius = 190;
              this.queueEnemyAbility(enemy, now, {
                kind: 'ultimate',
                shape: 'circle',
                targetX: enemy.x,
                targetY: enemy.y,
                radius,
                damage: Math.max(12, Math.round(enemy.damage * 1.8)),
                slowPct: 0.28,
                windupMs,
              });
              queuedAbility = true;
            }
          } else if (specialReady) {
            if (isLineCasterEnemy(enemy.type) && dist <= 140) {
              const aim = this.directionFromPlayer({ x: enemy.x, y: enemy.y } as Player, closest.x, closest.y);
              this.queueEnemyAbility(enemy, now, {
                kind: 'special',
                shape: 'line',
                targetX: enemy.x + aim.x * 160,
                targetY: enemy.y + aim.y * 160,
                length: 160,
                width: 50,
                angle: Math.atan2(aim.y, aim.x),
                damage: Math.max(6, Math.round(enemy.damage * 1.25)),
                windupMs: 520,
              });
              queuedAbility = true;
            } else if (isBurstEnemy(enemy.type) && dist <= 360) {
              this.queueEnemyAbility(enemy, now, {
                kind: 'special',
                shape: 'circle',
                targetX: closest.x,
                targetY: closest.y,
                radius: 80,
                damage: Math.max(8, Math.round(enemy.damage * 1.45)),
                slowPct: 0.22,
                windupMs: 720,
              });
              queuedAbility = true;
            } else if (isBruiserEnemy(enemy.type) && dist <= 140) {
              const aim = this.directionFromPlayer({ x: enemy.x, y: enemy.y } as Player, closest.x, closest.y);
              this.queueEnemyAbility(enemy, now, {
                kind: 'special',
                shape: 'line',
                targetX: enemy.x + aim.x * 220,
                targetY: enemy.y + aim.y * 220,
                length: 220,
                width: 64,
                damage: Math.max(10, Math.round(enemy.damage * 1.5)),
                windupMs: 660,
              });
              queuedAbility = true;
            } else if (isHoverBossEnemy(enemy.type) && dist <= 280) {
              this.queueEnemyAbility(enemy, now, {
                kind: 'special',
                shape: 'circle',
                targetX: enemy.x,
                targetY: enemy.y,
                radius: 140,
                damage: Math.max(12, Math.round(enemy.damage * 1.55)),
                slowPct: 0.2,
                windupMs: 880,
              });
              queuedAbility = true;
            } else if (enemy.type === 'reaper' && dist <= 280) {
              const aim = this.directionFromPlayer({ x: enemy.x, y: enemy.y } as Player, closest.x, closest.y);
              this.queueEnemyAbility(enemy, now, {
                kind: 'special',
                shape: 'cone',
                targetX: enemy.x + aim.x * 140,
                targetY: enemy.y + aim.y * 140,
                angle: Math.atan2(aim.y, aim.x),
                arc: 110,
                length: 210,
                damage: Math.max(12, Math.round(enemy.damage * 1.65)),
                windupMs: 780,
              });
              queuedAbility = true;
            }
          }
        }

        if (queuedAbility) continue;

        if (dist > enemy.attackRange * 0.82) {
          this.moveEnemy(enemy, closest.x, closest.y, enemy.isBoss ? 1.06 : 1);
        }

        const hasPendingBasicAttack = this.pendingEnemyBasicAttacks.some((attack) => attack.enemyId === enemy.id);
        if (dist <= enemy.attackRange && now - enemy.lastAttackTime >= enemy.attackCooldownMs && !hasPendingBasicAttack) {
          this.queueEnemyBasicAttack(enemy, closest, now);
        }
        continue;
      }

      // Wander around home point when no players are in aggro range.
      const phase = (this.state.tick + hashString(enemy.id) * 0.11) * 0.04;
      const radius = enemy.isBoss ? 210 : 135;
      const wanderX = enemy.homeX + Math.cos(phase) * radius;
      const wanderY = enemy.homeY + Math.sin(phase * 0.8) * radius * 0.72;
      enemy.targetX = wanderX;
      enemy.targetY = wanderY;
      this.moveEnemy(enemy, wanderX, wanderY, 0.58);
    }
  }

  private handleHealPackPickups(): void {
    if (!this.state.healPacks) return;
    const packs = this.state.healPacks;
    const toDelete: string[] = [];
    for (const [id, pack] of Object.entries(packs)) {
      for (const player of Object.values(this.state.players)) {
        if (player.isDead) continue;
        const d = distance(player.x, player.y, pack.x, pack.y);
        if (d <= HEAL_PACK_RADIUS + PLAYER_RADIUS) {
          this.Heal(player, Math.round(this.Tune(player, 'healPack', pack.healAmount)));
          addOrRefreshStatus(player, {
            id: statusId('heal_pack_blessing'),
            kind: 'heal_pack_blessing',
            remainingMs: HEAL_PACK_BLESSING_MS,
            value: pack.healAmount,
          });
          toDelete.push(id);
          break;
        }
      }
    }
    for (const id of toDelete) delete packs[id];
  }

  private updateCombatTick(deltaMs: number): void {
    const now = Date.now();

    this.pruneTelegraphs(now);
    this.pruneEnemyTriggerEffects(now);
    this.handleHealPackPickups();
    this.decoys = this.decoys.filter((decoy) => decoy.expiresAtMs > now);
    this.state.abilityEffects = (this.state.abilityEffects ?? []).filter((effect) => effect.expiresAtMs > now);
    this.RunPendingActions(now);

    for (const player of Object.values(this.state.players)) {
      for (const slot of Object.keys(player.activeCooldowns) as AbilitySlot[]) {
        const cd = player.activeCooldowns[slot];
        if (!cd) continue;
        if (cd.expiresAtMs <= now) player.activeCooldowns[slot] = null;
      }

      player.statSpeed = this.Tune(player, 'speed', CREEP_STATS[player.design].speed);
      if (player.isDead) continue;

      tickStatuses(player, deltaMs, (status) => {
        if (status.sourcePlayerId) {
          const source = this.state.players[status.sourcePlayerId];
          if (!source || !this.isPvpAllowed(source, player)) {
            status.remainingMs = 0;
            return;
          }
        }

        if (IsDamageOverTime(status)) {
          this.damagePlayerTarget(player, Math.max(1, Math.round(status.value ?? 1)));
        } else if (status.kind === 'regen') {
          this.Heal(player, status.value ?? 0);
        } else if (status.kind === 'vampire_puddle') {
          const heal = Math.max(1, Math.round(status.value ?? Math.max(1, player.maxHealth * 0.02)));
          this.Heal(player, heal);
        }
      });

      if (hasStatus(player, 'petrify') && player.castState) {
        this.cancelPlayerCast(player);
        continue;
      }

      if (player.castState) {
        const elapsed = now - player.castState.startedAtMs;
        if (elapsed >= Math.max(120, player.castState.castDurationMs)) {
          if (player.castState.slot === 'ultimate' && this.isBatUltimateChanneling(player.id)) {
            this.stopBatUltimateChannel(player.id, true);
            continue;
          }
          player.castState = null;
          if (player.action !== 'move') player.action = 'idle';
        }
      }
    }

    for (const enemy of Object.values(this.state.enemies)) {
      tickStatuses(enemy, deltaMs, (status) => {
        if (IsDamageOverTime(status)) {
          this.damageEnemyTarget(enemy, Math.max(1, Math.round(status.value ?? 1)), this.state.players[status.sourcePlayerId ?? ''], 'dot');
        }
      });

      if (hasStatus(enemy, 'petrify')) {
        this.cancelEnemyWindup(enemy.id);
        this.cancelEnemyBasicAttack(enemy.id);
      }
    }

    const pendingDodgesNext: PendingMedusaDodge[] = [];
    for (const dash of this.pendingMedusaDodges) {
      if (dash.triggerAtMs > now) {
        pendingDodgesNext.push(dash);
        continue;
      }

      const player = this.state.players[dash.playerId];
      if (!player) continue;
      if (player.isDead) continue;
      const from = { x: player.x, y: player.y };
      const moved = this.dashPlayer(player.id, dash.dashTargetX, dash.dashTargetY, dash.dodgeDistance, true);
      if (moved) {
        const damage = this.Tune(player, 'dodge.flatDamage', Math.max(1, Math.round(player.statDamage * 0.55)));
        const targets = this.TargetsInCircle(player, player, this.Tune(player, 'dodge.radius', 72));
        for (const target of targets) this.DealDamage(player, target, damage, 'dodge');
        this.Resolve(player, { slot: 'dodge', from, aim: { x: dash.dashTargetX, y: dash.dashTargetY }, hits: targets.length });
      }
    }
    this.pendingMedusaDodges = pendingDodgesNext;

    const pendingNext: PendingAreaStrike[] = [];
    for (const strike of this.pendingAreaStrikes) {
      if (strike.triggerAtMs > now) {
        pendingNext.push(strike);
        continue;
      }

      const owner = this.state.players[strike.ownerPlayerId];
      if (!owner) continue;
      if (owner.isDead) continue;
      if (strike.kind === 'medusa_special') {
        const angle = Math.atan2(strike.dirY, strike.dirX);
        const origin = {
          x: strike.originX + strike.dirX * MEDUSA_SPECIAL_FRONT_MIN_DISTANCE,
          y: strike.originY + strike.dirY * MEDUSA_SPECIAL_FRONT_MIN_DISTANCE,
        };
        const targets = this.TargetsInLine(owner, origin, angle, strike.depth - MEDUSA_SPECIAL_FRONT_MIN_DISTANCE, strike.halfWidth * 2);
        for (const target of targets) this.DealDamage(owner, target, strike.damage, 'special');
        if (strike.depth > CREEP_KITS.medusa.abilities.special.range) {
          this.AddEffect({
            shape: 'line', theme: 'serpent', x: strike.originX, y: strike.originY, angle, length: strike.depth, width: strike.halfWidth * 2, durationMs: 420,
          });
        }
        this.Resolve(owner, {
          slot: 'special',
          from: { x: strike.originX, y: strike.originY },
          aim: { x: strike.originX + strike.dirX, y: strike.originY + strike.dirY },
          hits: targets.length,
        });
      }
    }
    this.pendingAreaStrikes = pendingNext;

    const pendingBasicAttacksNext: PendingEnemyBasicAttack[] = [];
    for (const attack of this.pendingEnemyBasicAttacks) {
      if (attack.triggerAtMs > now) {
        pendingBasicAttacksNext.push(attack);
        continue;
      }

      this.resolveEnemyBasicAttack(attack);
    }
    this.pendingEnemyBasicAttacks = pendingBasicAttacksNext;

    const enemyStrikeNext: PendingEnemyStrike[] = [];
    for (const strike of this.pendingEnemyStrikes) {
      if (strike.triggerAtMs > now) {
        enemyStrikeNext.push(strike);
        continue;
      }

      this.resolveEnemyStrike(strike);
      const hasNextTick = strike.ticksRemaining && strike.ticksRemaining > 1 && strike.repeatIntervalMs;
      if (hasNextTick) {
        enemyStrikeNext.push({
          ...strike,
          triggerAtMs: now + (strike.repeatIntervalMs ?? 0),
          ticksRemaining: (strike.ticksRemaining ?? 1) - 1,
        });
      } else if (strike.telegraphId) {
        this.removeTelegraph(strike.telegraphId);
      }
    }
    this.pendingEnemyStrikes = enemyStrikeNext;

    for (const [playerId, channel] of Object.entries(this.batChannels)) {
      const owner = this.state.players[playerId];
      if (!owner) {
        delete this.batChannels[playerId];
        continue;
      }
      if (owner.isDead) {
        this.stopBatUltimateChannel(playerId, false);
        continue;
      }
      if (hasStatus(owner, 'petrify')) {
        this.stopBatUltimateChannel(playerId, true);
        continue;
      }

      // Bat channel is self-centered, not a skillshot target.
      channel.targetX = owner.x;
      channel.targetY = owner.y;
      if (owner.castState?.slot === 'ultimate') {
        owner.castState.targetX = owner.x;
        owner.castState.targetY = owner.y;
      }

      if (now - channel.startedAtMs >= BAT_CHANNEL_MAX_MS) {
        this.stopBatUltimateChannel(playerId, true);
        continue;
      }

      if (now - channel.lastTickAtMs < BAT_CHANNEL_TICK_MS) continue;
      channel.lastTickAtMs = now;

      let totalDamage = 0;
      const tickDamage = Math.max(1, Math.round(owner.statDamage * 0.32));

      const radius = this.Tune(owner, 'ultimate.range', BAT_CHANNEL_RADIUS);
      if (radius > BAT_CHANNEL_RADIUS) {
        this.AddEffect({ shape: 'circle', theme: 'blood', x: owner.x, y: owner.y, radius, durationMs: 260 });
      }
      for (const target of this.TargetsInCircle(owner, owner, radius)) {
        totalDamage += this.DealDamage(owner, target, tickDamage, 'ultimate');
      }

      if (totalDamage > 0) {
        const healing = Math.max(1, Math.round(totalDamage * 0.3));
        this.Heal(owner, healing);
        const allyShare = this.Tune(owner, 'ultimate.allyShare', 0);
        for (const ally of this.GetAllies(owner, radius)) {
          if (ally.id !== owner.id) this.Heal(ally, healing * allyShare);
        }
      }
    }

    for (const [id, summon] of Object.entries(this.state.summons)) {
      if (now - summon.createdAtMs >= summon.lifeMs) {
        delete this.state.summons[id];
        const owner = this.state.players[summon.ownerPlayerId];
        if (owner && !owner.isDead) this.ForEachEnhancement(owner, (strategy) => strategy.OnPyramidEnd?.(this, owner, summon));
        continue;
      }

      if (summon.type === 'sphynx_pyramid') {
        const summonOwner = this.state.players[summon.ownerPlayerId];
        const pullRadius = summon.data?.pullRadius ?? 240;
        const pullStrength = summon.data?.pullStrength ?? 3;
        const missileRadius = summon.data?.missileRadius ?? 180;
        const missileDamage = summon.data?.missileDamage ?? 8;
        const missileIntervalMs = summon.data?.missileIntervalMs ?? 700;

        // Pull targets toward the pyramid center.
        for (const enemy of Object.values(this.state.enemies)) {
          const dist = distance(summon.x, summon.y, enemy.x, enemy.y);
          if (dist <= 0.001 || dist > pullRadius) continue;
          const nx = (summon.x - enemy.x) / dist;
          const ny = (summon.y - enemy.y) / dist;
          enemy.x += nx * pullStrength;
          enemy.y += ny * pullStrength;
        }

        for (const player of Object.values(this.state.players)) {
          if (player.id === summon.ownerPlayerId) continue;
          if (player.isDead) continue;
          if (!summonOwner || !this.isPvpAllowed(summonOwner, player)) continue;
          const dist = distance(summon.x, summon.y, player.x, player.y);
          if (dist <= 0.001 || dist > pullRadius) continue;
          const nx = (summon.x - player.x) / dist;
          const ny = (summon.y - player.y) / dist;
          player.x += nx * pullStrength * 0.7;
          player.y += ny * pullStrength * 0.7;
        }

        summon.data = summon.data || {};
        summon.data.missileTimerMs = (summon.data.missileTimerMs ?? 0) + deltaMs;
        if ((summon.data.missileTimerMs ?? 0) >= missileIntervalMs) {
          summon.data.missileTimerMs = 0;

          const targets = summonOwner
            ? this.GetTargets(summonOwner).filter((target) => distance(summon.x, summon.y, target.x, target.y) <= missileRadius)
            : [];
          if (targets.length > 0) {
            this.DealDamage(summonOwner, targets[Math.floor(Math.random() * targets.length)], missileDamage, 'ultimate');
          }
        }
      }
    }

    this.handleSessionWipeIfNeeded();
  }

  incrementTick(): void {
    this.updateCombatTick(SERVER_TICK_MS);
    this.updateEnemies();
    this.handleEnemyClearIfNeeded();
    this.state.tick++;
  }

  private handleEnemyClearIfNeeded(): void {
    if (this.state.totalPlayers <= 0) return;
    if (this.currentMap().explorationOnly) return;
    if (Object.keys(this.state.enemies).length > 0) return;

    const now = Date.now();
    if (this.ascensionEndsAtMs === null) {
      this.StartAscension(now);
      return;
    }
    if (!this.IsAscensionOver(now)) return;

    if (this.inBossPhase) {
      this.cycleCount += 1;
      this.currentMapIndex += 1;
      if (this.currentMapIndex >= this.currentCycleMaps.length) this.startNewMapCycle();
      this.currentHordeLevel = 1;
      this.inBossPhase = false;
      const map = this.currentMap();
      const obstacles = generateObstacles(map);
      this.state.obstacles = obstacles;
      this.state.summons = {};
      this.state.healPacks = {};
      this.state.telegraphs = [];
      this.state.abilityEffects = [];
      this.pendingActions = [];
      this.decoys = [];
      for (const memory of Object.values(this.memories)) memory.hasRevived = 0;
      this.enemyWindups = {};
      this.state.enemies = generateEnemies(obstacles, this.currentHordeLevel, map, { bossPhase: false, difficultyTier: this.difficultyTier });
      for (const player of Object.values(this.state.players)) {
        if (player.isDead) continue;
        const spawn = this.findSpawnPosition();
        this.DisplacePlayer(player, spawn.x, spawn.y);
        player.action = 'idle';
      }
    } else {
      this.spawnNextEnemyHorde();
    }

    this.state.session = this.buildSessionMeta();
  }

  private handleSessionWipeIfNeeded(): void {
    const someoneAlive = Object.values(this.state.players).some((player) => !player.isDead);
    if (someoneAlive) {
      this.sessionWipePendingRejoin = false;
    }
  }

  private commitRankingRun(players: Player[], cycles: number): void {
    try {
      this.state.rankingTop = recordCyclesForPlayers(players.map((p) => ({ nickname: p.nickname, cycles })));
    } catch (err) {
      console.error('Failed to record ranking:', err);
    }
  }

  getPlayerCount(): number {
    return Object.keys(this.state.players).length;
  }

  // Dash the player toward target world coordinates by up to maxDistance,
  // avoiding obstacles. Returns true if the player was moved.
  dashPlayer(playerId: string, targetX: number, targetY: number, maxDistance = 120, ignoreObstacles = false): boolean {
    const player = this.state.players[playerId];
    if (!player) return false;
    if (player.isDead) return false;

    const DASH_DISTANCE = Math.max(12, maxDistance);

    const dx = targetX - player.x;
    const dy = targetY - player.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist <= 0.001) return false;

    const nx = dx / dist;
    const ny = dy / dist;

    if (ignoreObstacles) {
      const nxPos = Math.max(0, Math.min(WORLD_WIDTH, Math.round(player.x + nx * DASH_DISTANCE)));
      const nyPos = Math.max(0, Math.min(WORLD_HEIGHT, Math.round(player.y + ny * DASH_DISTANCE)));
      this.DisplacePlayer(player, nxPos, nyPos);
      player.action = 'dodge';
      player.lastActionTime = Date.now();
      return true;
    }

    // Try full dash, then step down if blocked
    for (let d = DASH_DISTANCE; d > 0; d -= 4) {
      const nxPos = Math.max(0, Math.min(WORLD_WIDTH, Math.round(player.x + nx * d)));
      const nyPos = Math.max(0, Math.min(WORLD_HEIGHT, Math.round(player.y + ny * d)));

      const blocked = this.state.obstacles.some(o => OverlapsObstacle(nxPos, nyPos, o));
      if (!blocked) {
        this.DisplacePlayer(player, nxPos, nyPos);
        player.action = 'dodge';
        player.lastActionTime = Date.now();
        return true;
      }
    }

    return false;
  }
}
