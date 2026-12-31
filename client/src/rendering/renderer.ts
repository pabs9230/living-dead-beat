import { EnemyTelegraph, EnemyTriggerEffect, EnemyType, GameState, HealPack, MapId, Obstacle, PlayerAction, Summon, TICK_INTERVAL_MS, VISIBILITY_RADIUS, WORLD_WIDTH, WORLD_HEIGHT } from '../../../shared/src/types';
import { getMoveDistanceForElapsed } from '../../../shared/src/world';
import { drawGhost as spriteDrawGhost, drawBat as spriteDrawBat, drawCat as spriteDrawCat, drawVampire as spriteDrawVampire, drawZombie as spriteDrawZombie, drawMedusa as spriteDrawMedusa, drawSphynx as spriteDrawSphynx, type SpriteAnimationState } from './sprites';
import { GetEnemyProfile, SCENARIOS } from '../../../shared/src/scenarios';
import { ENEMY_SPRITES } from './enemies';
import { SCENARIO_THEMES, type FogStyle } from './scenarios';
import { DrawAbilityEffect, type ActiveAbilityEffect } from './ability_effects';
import { isTouchDevice } from '../domains/controls/device';
import { SPRITE_COLORS, type SpritePalette } from '../domains/creeps/presentation';

const MAX_GLIDE_DISTANCE = 240;
const GLIDE_DECAY_MS = 35;
// Two server ticks, so a late snapshot does not freeze enemies mid-step.
const ENEMY_LERP_MS = TICK_INTERVAL_MS * 2;
const ENEMY_TILT_EASE_MS = 90;
const MEDUSA_SPECIAL_IMPACT_PROGRESS = 1000 / 1450;
// How much of the world a phone shows from top to bottom. Bigger screens keep the normal scale.
const TOUCH_VIEW_HEIGHT = 630;
const ENEMY_RANGE_WARNING_DISTANCE = 190;
const ENEMY_RANGE_WINDUP_MS = 240;

function getStatusRemainingMs(statuses: Array<{ kind: string; remainingMs: number }> | undefined, kind: string): number {
  if (!statuses || statuses.length === 0) return 0;
  let best = 0;
  for (const s of statuses) {
    if (s.kind !== kind) continue;
    if (s.remainingMs > best) best = s.remainingMs;
  }
  return best;
}

interface InterpolatedPlayer {
  currentX: number;
  currentY: number;
  targetX: number;
  targetY: number;
  lerpFromX: number;
  lerpFromY: number;
  lerpStartMs: number;
  action: PlayerAction;
  nickname: string;
  spriteVariant: number;
  design: string;
  colorIdx: number;
  health: number;
  maxHealth: number;
  statDamage: number;
  statSpeed: number;
  statDodge: number;
  visibilityAlpha: number;
  targetVisibility: number;
  animFrame: number;
  animTimer: number;
  facingAngle: number;
  horizontalFacingSign: number;
  aimAngle: number | null;
  castStartedAtMs: number | null;
  castObservedLocalStartedAtMs: number | null;
  castDurationMs: number;
  castTargetX: number | null;
  castTargetY: number | null;
  isGhost: boolean;
  immunityRemainingMs: number;
  isPetrified: boolean;
  petrifyRemainingMs: number;
  isCatRaging: boolean;
  catRageRemainingMs: number;
  isSphynxArmored: boolean;
  sphynxArmorRemainingMs: number;
  healBurstRemainingMs: number;
  medusaSpecialBurstUntilMs: number;
  medusaSpecialBurstCastStartedAtMs: number | null;
}

interface InterpolatedEnemy {
  id: string;
  type: EnemyType;
  isBoss: boolean;
  currentX: number;
  currentY: number;
  targetX: number;
  targetY: number;
  lerpFromX: number;
  lerpFromY: number;
  lerpStartMs: number;
  health: number;
  maxHealth: number;
  visibilityAlpha: number;
  targetVisibility: number;
  lastAttackTime: number;
  attackSeenAtMs: number;
  attackRange: number;
  facingSign: number;
  tilt: number;
  isPetrified: boolean;
  petrifyRemainingMs: number;
  isDying: boolean;
  deathStartedAtMs: number;
  deathDurationMs: number;
}

interface InterpolatedSummon {
  id: string;
  ownerPlayerId: string;
  type: Summon['type'];
  currentX: number;
  currentY: number;
  targetX: number;
  targetY: number;
  lerpFromX: number;
  lerpFromY: number;
  lerpStartMs: number;
  createdAtMs: number;
  lifeMs: number;
  data?: Summon['data'];
  visibilityAlpha: number;
  targetVisibility: number;
}

interface DamageBurst {
  id: number;
  x: number;
  y: number;
  amount: number;
  source: 'player' | 'enemy';
  createdAtMs: number;
  lifeMs: number;
}

type MapTransitionState = {
  mapId: MapId;
  mapName: string;
  cycleCount: number;
  startedAtMs: number;
  durationMs: number;
};

const ANIM_FRAME_DURATION = 150; // ms per animation frame
const IDLE_FRAMES = 4;
const ATTACK_FRAMES = 4;
const DODGE_FRAMES = 4;
const ENEMY_ATTACK_ANIM_MS = 480;
const ENEMY_DEATH_ANIM_MS = 640;
// Uniform sprite scale multiplier (increase to make characters bigger)
const SPRITE_SCALE = 1.3;

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private localPlayerId: string;
  private dpr = 1;
  private interpolated: Map<string, InterpolatedPlayer> = new Map();
  private interpolatedEnemies: Map<string, InterpolatedEnemy> = new Map();
  private interpolatedSummons: Map<string, InterpolatedSummon> = new Map();
  private healPacks: Map<string, HealPack> = new Map();
  private telegraphs: EnemyTelegraph[] = [];
  private enemyEffects: EnemyTriggerEffect[] = [];
  private abilityEffects: Map<string, ActiveAbilityEffect> = new Map();
  private lastTime = 0;
  private time = 0;
  private obstacles: Obstacle[] = [];
  private visibilityRadius = VISIBILITY_RADIUS;
  private currentMapId: MapId = 'graveyard';
  private fogStyle: FogStyle = SCENARIO_THEMES.graveyard.fog;
  private static DESIGNS = ['ghost','bat','cat','vampire','zombie','medusa','sphynx'];
  private centerScene = false; // when true, camera centers on world center instead of local player
  private viewScale = 1;
  private readonly isTouch = isTouchDevice();
  // transient chat bubbles keyed by playerId
  private chatBubbles: Map<string, { text: string; start: number; duration: number; lines?: string[] }> = new Map();
  // ambient particles
  private particles: Array<{ x: number; y: number; vx: number; vy: number; size: number; color: string; alpha: number; phase: number; freq: number }> = [];
  private PARTICLE_COUNT = 900;
  private particleColors = ['#5fb1ff', '#8b5bff', '#2f0b3a', '#0b0610'];

  // Offscreen cache for pre-rendered particle sprites (color + quantized size)
  private particleSpriteCache: Map<string, HTMLCanvasElement> = new Map();
  private particleSpriteSizes: number[] = [0.8, 1.6, 2.4, 3.2];
  private damageBursts: DamageBurst[] = [];
  private nextDamageBurstId = 1;
  private mapTransition: MapTransitionState | null = null;
  private currentMapName = '';
  private audioContext: AudioContext | null = null;
  private localPositionGetter: (() => { x: number; y: number }) | null = null;
  private prevPredictedX: number | null = null;
  private prevPredictedY: number | null = null;
  private glideX = 0;
  private glideY = 0;

  private ensureAudioContext(): AudioContext | null {
    if (this.audioContext) return this.audioContext;
    const AudioContextCtor = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    try {
      this.audioContext = new AudioContextCtor();
      return this.audioContext;
    } catch {
      return null;
    }
  }

  private playMapTransitionChime(mapId: MapId): void {
    const ac = this.ensureAudioContext();
    if (!ac) return;
    void ac.resume().catch(() => undefined);

    const { notes, wave, filterHz } = SCENARIO_THEMES[mapId].chime;
    const now = ac.currentTime + 0.02;
    const master = ac.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.045, now + 0.05);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
    master.connect(ac.destination);

    notes.forEach((freq, index) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      const filter = ac.createBiquadFilter();
      const noteStart = now + index * 0.08;
      const noteEnd = noteStart + 0.42 + index * 0.05;
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, noteStart);
      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.exponentialRampToValueAtTime(index === notes.length - 1 ? 0.2 : 0.12, noteStart + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterHz, noteStart);
      filter.Q.value = 0.8;
      osc.connect(gain);
      gain.connect(filter);
      filter.connect(master);
      osc.start(noteStart);
      osc.stop(noteEnd + 0.03);
    });
  }

  constructor(canvas: HTMLCanvasElement, localPlayerId: string) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.localPlayerId = localPlayerId;
    // default cursor for the game canvas
    this.canvas.style.cursor = 'crosshair';
    // Setup devicePixelRatio scaling so drawing uses CSS pixels while backing store
    // is in physical pixels for crisp rendering on high-DPI screens.
    this.syncCanvasMetrics();
    // Reduce particle load on touch devices for better mobile performance
    if (this.isTouch) {
      this.PARTICLE_COUNT = 200;
    }
    this.createParticleSprites();
    this.initParticles();
  }

  // Re-apply DPR transform after any canvas resize/orientation change.
  // Changing canvas width/height resets the 2D context transform to identity.
  syncCanvasMetrics(): void {
    const rect = this.canvas.getBoundingClientRect();
    const inferred = rect.width > 0 ? this.canvas.width / rect.width : (window.devicePixelRatio || 1);
    this.dpr = Math.max(0.6, inferred);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.isTouch && rect.height > 0) this.viewScale = Math.min(1, rect.height / TOUCH_VIEW_HEIGHT);
  }

  // Change the canvas cursor style at runtime (e.g., 'default', 'pointer', 'crosshair', 'none')
  setCursorStyle(style: string) {
    this.canvas.style.cursor = style;
  }

  // --- Character drawing helpers (delegated to shared sprites module) ---
  private drawGhost(ctx: CanvasRenderingContext2D, bob: number, colors: SpritePalette, isLocal: boolean) {
    spriteDrawGhost(ctx, bob, colors, this.time, isLocal);
  }

  private drawBat(ctx: CanvasRenderingContext2D, bob: number, colors: SpritePalette, isLocal: boolean, variant = 0, anim?: SpriteAnimationState) {
    spriteDrawBat(ctx, bob, colors, this.time, isLocal, variant, anim);
  }

  private drawCat(ctx: CanvasRenderingContext2D, bob: number, colors: SpritePalette, isLocal: boolean, variant = 0, anim?: SpriteAnimationState) {
    spriteDrawCat(ctx, bob, colors, this.time, isLocal, variant, anim);
  }

  private drawVampire(ctx: CanvasRenderingContext2D, bob: number, colors: SpritePalette, isLocal: boolean, variant = 0, anim?: SpriteAnimationState) {
    spriteDrawVampire(ctx, bob, colors, this.time, isLocal, variant, anim);
  }

  private drawZombie(ctx: CanvasRenderingContext2D, bob: number, colors: SpritePalette, isLocal: boolean, variant = 0, anim?: SpriteAnimationState) {
    spriteDrawZombie(ctx, bob, colors, this.time, isLocal, variant, anim);
  }

  private drawMedusa(ctx: CanvasRenderingContext2D, bob: number, colors: SpritePalette, isLocal: boolean, variant = 0, anim?: SpriteAnimationState) {
    spriteDrawMedusa(ctx, bob, colors, this.time, isLocal, variant, anim);
  }

  private drawSphynx(ctx: CanvasRenderingContext2D, bob: number, colors: SpritePalette, isLocal: boolean, variant = 0, anim?: SpriteAnimationState) {
    spriteDrawSphynx(ctx, bob, colors, this.time, isLocal, variant, anim);
  }

  updateState(state: GameState): void {
    this.obstacles = state.obstacles || [];
    this.visibilityRadius = state.visibilityRadius || VISIBILITY_RADIUS;
    const nextMapId = state.session?.mapId ?? this.currentMapId;
    const nextMapName = state.session?.mapName ?? SCENARIOS[nextMapId].name;
    const nextCycleCount = state.session?.cycleCount ?? 0;
    if (nextMapName !== this.currentMapName) {
      this.mapTransition = {
        mapId: nextMapId,
        mapName: nextMapName,
        cycleCount: nextCycleCount,
        startedAtMs: performance.now(),
        durationMs: 2200,
      };
      this.playMapTransitionChime(nextMapId);
      this.currentMapName = nextMapName;
    }
    this.currentMapId = nextMapId;
    this.fogStyle = SCENARIO_THEMES[this.currentMapId].fog;
    // Sync pickups/telegraphs from authoritative state
    this.healPacks.clear();
    if (state.healPacks) {
      for (const hp of Object.values(state.healPacks)) {
        this.healPacks.set(hp.id, hp);
      }
    }
    const nowWallMs = Date.now();
    this.telegraphs = (state.telegraphs || []).filter((t) => t.expiresAtMs > nowWallMs - 180);
    this.enemyEffects = (state.enemyEffects || []).filter((effect) => effect.expiresAtMs > nowWallMs - 180);
    const nowPerfMs = performance.now();
    for (const effect of state.abilityEffects ?? []) {
      if (!this.abilityEffects.has(effect.id)) this.abilityEffects.set(effect.id, { effect, startedAtMs: nowPerfMs });
    }

    // Update interpolation targets
    Object.keys(state.players).forEach((id) => {
      const player = state.players[id];
      const petrifyRemainingMs = getStatusRemainingMs(player.activeStatuses as Array<{ kind: string; remainingMs: number }> | undefined, 'petrify');
      const catRageRemainingMs = getStatusRemainingMs(player.activeStatuses as Array<{ kind: string; remainingMs: number }> | undefined, 'cat_rage');
      const sphynxArmorRemainingMs = getStatusRemainingMs(player.activeStatuses as Array<{ kind: string; remainingMs: number }> | undefined, 'golden_armor');
      const healBurstRemainingMs = getStatusRemainingMs(player.activeStatuses as Array<{ kind: string; remainingMs: number }> | undefined, 'heal_pack_blessing');
      const immunityRemainingMs = getStatusRemainingMs(player.activeStatuses, 'untouchable');
      const interp = this.interpolated.get(id);
      if (interp) {
        const prevHealth = interp.health;
        const incomingCastStartedAtMs = player.castState?.startedAtMs ?? null;
        const actionChanged = interp.action !== player.action;
        const castChanged = incomingCastStartedAtMs !== interp.castStartedAtMs;
        if (actionChanged || castChanged) {
          interp.animFrame = 0;
          interp.animTimer = 0;
        }
        interp.lerpFromX = interp.currentX;
        interp.lerpFromY = interp.currentY;
        interp.lerpStartMs = nowPerfMs;
        interp.targetX = player.x;
        interp.targetY = player.y;
        interp.action = player.action;
        interp.nickname = player.nickname;
        interp.spriteVariant = player.spriteVariant;
        interp.design = player.design;
        interp.colorIdx = player.colorIdx;
        interp.health = player.health;
        interp.maxHealth = player.maxHealth;
        interp.statDamage = player.statDamage;
        interp.statSpeed = player.statSpeed;
        interp.statDodge = player.statDodge;
        interp.targetVisibility = 1;
        interp.isGhost = player.isDead;
        interp.immunityRemainingMs = immunityRemainingMs;
        interp.isPetrified = petrifyRemainingMs > 0;
        interp.petrifyRemainingMs = petrifyRemainingMs;
        interp.isCatRaging = catRageRemainingMs > 0;
        interp.catRageRemainingMs = catRageRemainingMs;
        interp.isSphynxArmored = sphynxArmorRemainingMs > 0;
        interp.sphynxArmorRemainingMs = sphynxArmorRemainingMs;
        interp.healBurstRemainingMs = healBurstRemainingMs;
        if (incomingCastStartedAtMs !== interp.castStartedAtMs) {
          interp.castObservedLocalStartedAtMs = incomingCastStartedAtMs !== null ? nowPerfMs : null;
        }
        interp.castStartedAtMs = incomingCastStartedAtMs;
        interp.castDurationMs = player.castState?.castDurationMs ?? 0;
        if (typeof player.castState?.targetX === 'number' && typeof player.castState?.targetY === 'number') {
          const dx = player.castState.targetX - player.x;
          const dy = player.castState.targetY - player.y;
          if (Math.hypot(dx, dy) > 0.001) {
            interp.aimAngle = Math.atan2(dy, dx);
          }
          interp.castTargetX = player.castState.targetX;
          interp.castTargetY = player.castState.targetY;
        } else if (player.action === 'move' || player.action === 'idle' || player.action === 'dodge') {
          interp.aimAngle = null;
          interp.castTargetX = null;
          interp.castTargetY = null;
        } else {
          interp.castTargetX = null;
          interp.castTargetY = null;
        }

        if (
          player.design === 'medusa' &&
          player.action === 'special' &&
          typeof interp.castStartedAtMs === 'number' &&
          interp.castObservedLocalStartedAtMs !== null &&
          interp.castDurationMs > 0
        ) {
          const specialProgress = Math.max(
            0,
            Math.min(1, (nowPerfMs - interp.castObservedLocalStartedAtMs) / Math.max(1, interp.castDurationMs))
          );
          if (specialProgress >= MEDUSA_SPECIAL_IMPACT_PROGRESS && interp.medusaSpecialBurstCastStartedAtMs !== interp.castStartedAtMs) {
            interp.medusaSpecialBurstCastStartedAtMs = interp.castStartedAtMs;
            interp.medusaSpecialBurstUntilMs = nowPerfMs + 520;
          }
        }

        const damage = Math.max(0, prevHealth - player.health);
        if (damage >= 1) {
          this.spawnDamageBurst(player.x, player.y - 24, damage, 'player');
        }
      } else {
        const medusaCastStartedAtMs = player.design === 'medusa' ? (player.castState?.startedAtMs ?? null) : null;
        const medusaInitialBurstActive = player.design === 'medusa' && player.action === 'special' && medusaCastStartedAtMs !== null;
        this.interpolated.set(id, {
          currentX: player.x,
          currentY: player.y,
          targetX: player.x,
          targetY: player.y,
          lerpFromX: player.x,
          lerpFromY: player.y,
          lerpStartMs: nowPerfMs,
          action: player.action,
          nickname: player.nickname,
          spriteVariant: player.spriteVariant,
          design: player.design || GameRenderer.DESIGNS[0],
          colorIdx: typeof player.colorIdx === 'number' ? player.colorIdx : (player.spriteVariant % SPRITE_COLORS.length),
          health: player.health,
          maxHealth: player.maxHealth,
          statDamage: player.statDamage,
          statSpeed: player.statSpeed,
          statDodge: player.statDodge,
          visibilityAlpha: id === this.localPlayerId ? 1 : 0,
          targetVisibility: 1,
          animFrame: 0,
          animTimer: 0,
          facingAngle: 0,
          horizontalFacingSign: 1,
          aimAngle: null,
          castStartedAtMs: player.castState?.startedAtMs ?? null,
          castObservedLocalStartedAtMs: player.castState?.startedAtMs ? nowPerfMs : null,
          castDurationMs: player.castState?.castDurationMs ?? 0,
          castTargetX: typeof player.castState?.targetX === 'number' ? player.castState.targetX : null,
          castTargetY: typeof player.castState?.targetY === 'number' ? player.castState.targetY : null,
          isGhost: player.isDead,
          immunityRemainingMs,
          isPetrified: petrifyRemainingMs > 0,
          petrifyRemainingMs,
          isCatRaging: catRageRemainingMs > 0,
          catRageRemainingMs,
          isSphynxArmored: sphynxArmorRemainingMs > 0,
          sphynxArmorRemainingMs,
          healBurstRemainingMs,
          medusaSpecialBurstUntilMs: medusaInitialBurstActive ? nowPerfMs + 520 : 0,
          medusaSpecialBurstCastStartedAtMs: medusaInitialBurstActive ? medusaCastStartedAtMs : null,
        });
      }
    });

    // Players omitted by server culling fade out instead of popping instantly.
    for (const [id, interp] of this.interpolated) {
      if (!state.players[id]) interp.targetVisibility = 0;
    }

    // Remove bubbles for players that no longer exist
    for (const pid of Array.from(this.chatBubbles.keys())) {
      if (!state.players[pid]) this.chatBubbles.delete(pid);
    }

    // Update enemy interpolation targets
    Object.keys(state.enemies || {}).forEach((id) => {
      const enemy = state.enemies[id];
      const petrifyRemainingMs = getStatusRemainingMs(enemy.activeStatuses as Array<{ kind: string; remainingMs: number }> | undefined, 'petrify');
      const interp = this.interpolatedEnemies.get(id);
      if (interp) {
        const prevHealth = interp.health;
        // Casts trigger extra snapshots where enemies have not moved; restarting would slow them down.
        if (enemy.x !== interp.targetX || enemy.y !== interp.targetY) {
          interp.lerpFromX = interp.currentX;
          interp.lerpFromY = interp.currentY;
          interp.lerpStartMs = nowPerfMs;
          interp.targetX = enemy.x;
          interp.targetY = enemy.y;
        }
        interp.health = enemy.health;
        interp.maxHealth = enemy.maxHealth;
        interp.targetVisibility = 1;
        interp.isPetrified = petrifyRemainingMs > 0;
        interp.petrifyRemainingMs = petrifyRemainingMs;
        interp.isDying = false;
        interp.deathStartedAtMs = 0;
        interp.deathDurationMs = ENEMY_DEATH_ANIM_MS;
        if (enemy.lastAttackTime > interp.lastAttackTime) interp.attackSeenAtMs = nowPerfMs;
        interp.attackRange = enemy.attackRange;
        interp.lastAttackTime = Math.max(interp.lastAttackTime, enemy.lastAttackTime);
        const damage = Math.max(0, prevHealth - enemy.health);
        if (damage >= 1) {
          this.spawnDamageBurst(enemy.x, enemy.y - (enemy.isBoss ? 48 : 28), damage, 'enemy');
        }
      } else {
        this.interpolatedEnemies.set(id, {
          id,
          type: enemy.type,
          isBoss: enemy.isBoss,
          currentX: enemy.x,
          currentY: enemy.y,
          targetX: enemy.x,
          targetY: enemy.y,
          lerpFromX: enemy.x,
          lerpFromY: enemy.y,
          lerpStartMs: nowPerfMs,
          health: enemy.health,
          maxHealth: enemy.maxHealth,
          visibilityAlpha: 0,
          targetVisibility: 1,
          lastAttackTime: enemy.lastAttackTime,
          attackSeenAtMs: -Infinity,
          attackRange: enemy.attackRange,
          facingSign: 1,
          tilt: 0,
          isPetrified: petrifyRemainingMs > 0,
          petrifyRemainingMs,
          isDying: false,
          deathStartedAtMs: 0,
          deathDurationMs: ENEMY_DEATH_ANIM_MS,
        });
      }
    });

    const nowMs = performance.now();
    for (const [id, enemy] of this.interpolatedEnemies) {
      if (!state.enemies[id] && !enemy.isDying) {
        enemy.isDying = true;
        enemy.deathStartedAtMs = nowMs;
        enemy.deathDurationMs = enemy.isBoss ? ENEMY_DEATH_ANIM_MS + 180 : ENEMY_DEATH_ANIM_MS;
        enemy.targetVisibility = 1;
      }
    }

    // Update summon interpolation targets
    Object.keys(state.summons || {}).forEach((id) => {
      const summon = state.summons[id];
      const interp = this.interpolatedSummons.get(id);
      if (interp) {
        interp.lerpFromX = interp.currentX;
        interp.lerpFromY = interp.currentY;
        interp.lerpStartMs = nowPerfMs;
        interp.targetX = summon.x;
        interp.targetY = summon.y;
        interp.ownerPlayerId = summon.ownerPlayerId;
        interp.createdAtMs = summon.createdAtMs;
        interp.lifeMs = summon.lifeMs;
        interp.data = summon.data;
        interp.targetVisibility = 1;
      } else {
        this.interpolatedSummons.set(id, {
          id,
          ownerPlayerId: summon.ownerPlayerId,
          type: summon.type,
          currentX: summon.x,
          currentY: summon.y,
          targetX: summon.x,
          targetY: summon.y,
          lerpFromX: summon.x,
          lerpFromY: summon.y,
          lerpStartMs: nowPerfMs,
          createdAtMs: summon.createdAtMs,
          lifeMs: summon.lifeMs,
          data: summon.data,
          visibilityAlpha: 0,
          targetVisibility: 1,
        });
      }
    });

    for (const [id, summon] of this.interpolatedSummons) {
      if (!state.summons[id]) summon.targetVisibility = 0;
    }
  }

  private spawnDamageBurst(x: number, y: number, amount: number, source: 'player' | 'enemy'): void {
    if (amount <= 0) return;
    this.damageBursts.push({
      id: this.nextDamageBurstId++,
      x,
      y,
      amount,
      source,
      createdAtMs: performance.now(),
      lifeMs: source === 'enemy' ? 640 : 560,
    });
    if (this.damageBursts.length > 90) {
      this.damageBursts.splice(0, this.damageBursts.length - 90);
    }
  }

  // --- Ambient particle helpers ---
  private initParticles(): void {
    this.particles = [];
    for (let i = 0; i < this.PARTICLE_COUNT; i++) {
      this.particles.push(this.createParticle());
    }
  }

  private createParticle() {
    const x = Math.random() * WORLD_WIDTH;
    const y = Math.random() * WORLD_HEIGHT;
    const vx = (Math.random() - 0.5) * 6; // px/sec
    const vy = (Math.random() - 0.5) * 4; // px/sec
    const size = 0.6 + Math.random() * 3.0;
    const color = this.particleColors[Math.floor(Math.random() * this.particleColors.length)];
    const alpha = 0.04 + Math.random() * 0.22;
    const phase = Math.random() * Math.PI * 2;
    const freq = 0.2 + Math.random() * 0.9;
    return { x, y, vx, vy, size, color, alpha, phase, freq };
  }

  // Pre-render a small set of glow sprites into offscreen canvases to avoid per-particle
  // `shadowBlur` calls each frame. We quantize particle sizes and bake the glow.
  private createParticleSprites(): void {
    this.particleSpriteCache.clear();
    for (const color of this.particleColors) {
      for (const s of this.particleSpriteSizes) {
        const key = `${color}_${s.toFixed(2)}`;
        this.particleSpriteCache.set(key, this.createParticleSprite(s, color));
      }
    }
  }

  private createParticleSprite(size: number, color: string): HTMLCanvasElement {
    const blur = Math.ceil(size * 6);
    const r = Math.max(1, Math.ceil(size));
    const pad = blur + 2;
    const dim = (r + pad) * 2;
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.ceil(dim));
    c.height = Math.max(2, Math.ceil(dim));
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    // Bake glow by drawing a filled circle with shadow blur into the offscreen canvas
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    const cx = c.width / 2;
    const cy = c.height / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    return c;
  }

  private getParticleSprite(color: string, size: number): HTMLCanvasElement {
    // find nearest quantized size
    let best = this.particleSpriteSizes[0];
    let bestDiff = Math.abs(size - best);
    for (const s of this.particleSpriteSizes) {
      const diff = Math.abs(size - s);
      if (diff < bestDiff) { best = s; bestDiff = diff; }
    }
    const key = `${color}_${best.toFixed(2)}`;
    let spr = this.particleSpriteCache.get(key);
    if (!spr) { spr = this.createParticleSprite(best, color); this.particleSpriteCache.set(key, spr); }
    return spr;
  }

  private updateAndDrawParticles(ctx: CanvasRenderingContext2D, dt: number, camX: number, camY: number, vw: number, vh: number): void {
    if (!this.particles || this.particles.length === 0) return;
    const dtSec = Math.max(0.001, dt / 1000);
    const margin = 42;
    const minX = camX - margin;
    const maxX = camX + vw + margin;
    const minY = camY - margin;
    const maxY = camY + vh + margin;

    // particles are in world coordinates; we're already translated by -cam.x/-cam.y
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];

      // subtle per-particle sway/pulse
      const sway = Math.sin((this.time * 0.001 + p.phase) * p.freq) * 6.0; // px effect
      // update position
      p.x += (p.vx + Math.cos(p.phase + this.time * 0.0006) * 0.2 + sway * 0.002) * dtSec;
      p.y += (p.vy + Math.sin(p.phase + this.time * 0.0009) * 0.15) * dtSec;

      // wrap around world bounds
      if (p.x < 0) p.x += WORLD_WIDTH;
      if (p.x > WORLD_WIDTH) p.x -= WORLD_WIDTH;
      if (p.y < 0) p.y += WORLD_HEIGHT;
      if (p.y > WORLD_HEIGHT) p.y -= WORLD_HEIGHT;

      if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) {
        continue;
      }

      // draw using a pre-rendered sprite (much faster than calling shadowBlur per-particle)
      const sprite = this.getParticleSprite(SCENARIO_THEMES[this.currentMapId].particleColor ?? p.color, p.size);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 0.75 + 0.25 * Math.sin((this.time * 0.001 + p.phase) * p.freq * 1.5);
      ctx.globalAlpha = Math.max(0.02, p.alpha * pulse);
      const sw = sprite.width;
      const sh = sprite.height;
      ctx.drawImage(sprite, p.x - sw / 2, p.y - sh / 2);
      ctx.restore();
    }
  }

  // Allow toggling whether the camera centers on the world or follows the local player
  setCenterScene(enabled: boolean) {
    this.centerScene = enabled;
  }

  setLocalPositionGetter(getter: () => { x: number; y: number }): void {
    this.localPositionGetter = getter;
  }

  startRenderLoop(): void {
    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.render(t));
  }

  private getCamera(viewWidth: number, viewHeight: number): { x: number; y: number } {
    const maxCamX = Math.max(0, WORLD_WIDTH - viewWidth);
    const maxCamY = Math.max(0, WORLD_HEIGHT - viewHeight);
    if (this.centerScene) {
      const cx = WORLD_WIDTH / 2 - viewWidth / 2;
      const cy = WORLD_HEIGHT / 2 - viewHeight / 2;
      return {
        x: Math.max(0, Math.min(maxCamX, cx)),
        y: Math.max(0, Math.min(maxCamY, cy)),
      };
    }

    const local = this.interpolated.get(this.localPlayerId);
    if (!local) return { x: 0, y: 0 };
    const camX = local.currentX - viewWidth / 2;
    const camY = local.currentY - viewHeight / 2;
    return {
      x: Math.max(0, Math.min(maxCamX, camX)),
      y: Math.max(0, Math.min(maxCamY, camY)),
    };
  }

  // Convert canvas coordinates (relative to canvas top-left) to world coordinates
  screenToWorld(canvasX: number, canvasY: number): { x: number; y: number } {
    const width = Math.round(this.canvas.width / this.dpr);
    const height = Math.round(this.canvas.height / this.dpr);
    const viewWidth = Math.round(width / this.viewScale);
    const viewHeight = Math.round(height / this.viewScale);
    const cam = this.getCamera(viewWidth, viewHeight);
    return { x: cam.x + canvasX / this.viewScale, y: cam.y + canvasY / this.viewScale };
  }

  private render(timestamp: number): void {
    this.time = timestamp;
    const dt = timestamp - this.lastTime;
    this.lastTime = timestamp;
    const smoothDt = Math.max(0, Math.min(90, dt));
    const playerVisibilityAlpha = Math.min(0.36, 1 - Math.exp(-smoothDt / 106));
    const enemyVisibilityAlpha = Math.min(0.34, 1 - Math.exp(-smoothDt / 112));
    const summonVisibilityAlpha = Math.min(0.4, 1 - Math.exp(-smoothDt / 80));
    const deathVisibilityAlpha = Math.min(0.48, 1 - Math.exp(-smoothDt / 66));
    const nowWallMs = Date.now();
    this.telegraphs = this.telegraphs.filter((t) => t.expiresAtMs > nowWallMs - 120);

    // Keep transform in sync in case canvas size changed since last frame.
    this.syncCanvasMetrics();

    const width = Math.round(this.canvas.width / this.dpr);
    const height = Math.round(this.canvas.height / this.dpr);
    const ctx = this.ctx;

    // Clear CSS-pixel viewport to avoid ghost trails on resize/orientation transitions.
    ctx.clearRect(0, 0, width, height);

    // The local player is drawn at the client-predicted position, not interpolated from snapshots.
    if (this.localPositionGetter) {
      const predicted = this.localPositionGetter();
      const local = this.interpolated.get(this.localPlayerId);
      if (local) {
        if (this.prevPredictedX !== null && this.prevPredictedY !== null) {
          const moveDX = predicted.x - this.prevPredictedX;
          const moveDY = predicted.y - this.prevPredictedY;
          const moveDist = Math.hypot(moveDX, moveDY);
          if (moveDist > 0.2) {
            local.facingAngle = Math.atan2(moveDY, moveDX);
          }
          const actionHorizontal = (local.action === 'attack' || local.action === 'special' || local.action === 'ultimate')
            ? Math.cos(local.aimAngle ?? local.facingAngle)
            : 0;
          const horizontalIntent = Math.abs(actionHorizontal) > 0.2 ? actionHorizontal : moveDX;
          if (Math.abs(horizontalIntent) > 0.12) {
            local.horizontalFacingSign = horizontalIntent >= 0 ? 1 : -1;
          }
          // Anything faster than walking is a dash or a correction: glide there instead of teleporting.
          const maxWalkDistance = getMoveDistanceForElapsed(local.statSpeed, smoothDt) + 1;
          if (moveDist > MAX_GLIDE_DISTANCE) {
            this.glideX = 0;
            this.glideY = 0;
          } else if (moveDist > maxWalkDistance) {
            this.glideX -= moveDX;
            this.glideY -= moveDY;
          }
        }
        const glideDecay = Math.exp(-smoothDt / GLIDE_DECAY_MS);
        this.glideX *= glideDecay;
        this.glideY *= glideDecay;
        local.currentX = predicted.x + this.glideX;
        local.currentY = predicted.y + this.glideY;
        this.prevPredictedX = predicted.x;
        this.prevPredictedY = predicted.y;
      }
    }

    // Smooth-interpolate all players first (needed for camera)
    for (const [id, interp] of this.interpolated) {
      const isLocal = id === this.localPlayerId && this.localPositionGetter != null;

      if (!isLocal) {
        // Linear interpolation between the last two server snapshots.
        const t = Math.min(1, (timestamp - interp.lerpStartMs) / TICK_INTERVAL_MS);
        interp.currentX = interp.lerpFromX + (interp.targetX - interp.lerpFromX) * t;
        interp.currentY = interp.lerpFromY + (interp.targetY - interp.lerpFromY) * t;

        // Derive facing from the full inter-snapshot delta (stable, non-shrinking).
        const faceDX = interp.targetX - interp.lerpFromX;
        const faceDY = interp.targetY - interp.lerpFromY;
        if (Math.hypot(faceDX, faceDY) > 0.5) {
          interp.facingAngle = Math.atan2(faceDY, faceDX);
        }
        const actionHorizontal = (interp.action === 'attack' || interp.action === 'special' || interp.action === 'ultimate')
          ? Math.cos(interp.aimAngle ?? interp.facingAngle)
          : 0;
        const horizontalIntent = Math.abs(actionHorizontal) > 0.2 ? actionHorizontal : faceDX;
        if (Math.abs(horizontalIntent) > 0.12) {
          interp.horizontalFacingSign = horizontalIntent >= 0 ? 1 : -1;
        }
      }

      interp.visibilityAlpha += (interp.targetVisibility - interp.visibilityAlpha) * playerVisibilityAlpha;

      interp.animTimer += dt;
      if (interp.animTimer >= ANIM_FRAME_DURATION) {
        interp.animTimer = 0;
        const maxFrames = interp.action === 'attack' ? ATTACK_FRAMES
          : interp.action === 'dodge' ? DODGE_FRAMES
          : (interp.action === 'special' || interp.action === 'ultimate') ? ATTACK_FRAMES
          : IDLE_FRAMES;
        interp.animFrame = (interp.animFrame + 1) % maxFrames;
      }
    }

    for (const enemy of this.interpolatedEnemies.values()) {
      if (enemy.isDying) {
        const deathProgress = Math.max(0, Math.min(1, (timestamp - enemy.deathStartedAtMs) / Math.max(1, enemy.deathDurationMs)));
        enemy.targetVisibility = deathProgress >= 1 ? 0 : 1;
        const deathVisibility = Math.max(0, 1 - deathProgress * 1.08);
        enemy.visibilityAlpha += (deathVisibility - enemy.visibilityAlpha) * deathVisibilityAlpha;
        continue;
      }

      const et = Math.min(1, Math.max(0, timestamp - enemy.lerpStartMs) / ENEMY_LERP_MS);
      enemy.currentX = enemy.lerpFromX + (enemy.targetX - enemy.lerpFromX) * et;
      enemy.currentY = enemy.lerpFromY + (enemy.targetY - enemy.lerpFromY) * et;
      enemy.visibilityAlpha += (enemy.targetVisibility - enemy.visibilityAlpha) * enemyVisibilityAlpha;
      const headingDX = enemy.targetX - enemy.lerpFromX;
      const headingDY = enemy.targetY - enemy.lerpFromY;
      const headingDist = Math.hypot(headingDX, headingDY);
      const isMoving = et < 1 && headingDist > 0.5;
      // The dead zone stops the sprite from flipping back and forth on near-vertical paths.
      if (isMoving && Math.abs(headingDX) > headingDist * 0.2) {
        enemy.facingSign = headingDX > 0 ? 1 : -1;
      }
      const targetTilt = isMoving ? enemy.facingSign * (headingDY / headingDist) * 0.17 : 0;
      enemy.tilt += (targetTilt - enemy.tilt) * (1 - Math.exp(-smoothDt / ENEMY_TILT_EASE_MS));
    }

    for (const summon of this.interpolatedSummons.values()) {
      const st = Math.min(1, (timestamp - summon.lerpStartMs) / TICK_INTERVAL_MS);
      summon.currentX = summon.lerpFromX + (summon.targetX - summon.lerpFromX) * st;
      summon.currentY = summon.lerpFromY + (summon.targetY - summon.lerpFromY) * st;
      summon.visibilityAlpha += (summon.targetVisibility - summon.visibilityAlpha) * summonVisibilityAlpha;
    }

    const viewWidth = Math.round(width / this.viewScale);
    const viewHeight = Math.round(height / this.viewScale);
    const cam = this.getCamera(viewWidth, viewHeight);

    ctx.save();
    ctx.scale(this.viewScale, this.viewScale);
    ctx.translate(-cam.x, -cam.y);

    SCENARIO_THEMES[this.currentMapId].DrawGround(ctx, { x: cam.x, y: cam.y, width: viewWidth, height: viewHeight }, this.time);

    // Ambient particles (above ground, below obstacles/players)
    this.updateAndDrawParticles(ctx, dt, cam.x, cam.y, viewWidth, viewHeight);

    // Draw obstacles
    for (const obs of this.obstacles) {
      this.drawObstacle(ctx, obs);
    }

    // Telegraphs and pickups sit on the ground layer but above props
    this.drawTelegraphs(ctx, cam.x, cam.y, viewWidth, viewHeight);
    this.drawHealPacks(ctx);
    this.drawEnemyEffects(ctx, cam.x, cam.y, viewWidth, viewHeight);

    // Draw persistent summon telegraphs (e.g., sphynx pyramids)
    for (const [id, summon] of this.interpolatedSummons) {
      if (summon.visibilityAlpha <= 0.02) {
        if (summon.targetVisibility <= 0) this.interpolatedSummons.delete(id);
        continue;
      }
      this.drawSummon(ctx, summon);
    }

    this.DrawAbilityEffects(ctx, false);

    this.DrawEnemyRanges(ctx);

    // Draw enemies
    for (const [id, enemy] of this.interpolatedEnemies) {
      if (enemy.visibilityAlpha <= 0.02) {
        if (enemy.targetVisibility <= 0) this.interpolatedEnemies.delete(id);
        continue;
      }
      this.drawEnemy(ctx, enemy);
    }

    // Draw players
    for (const [id, interp] of this.interpolated) {
      if (interp.visibilityAlpha <= 0.02) {
        if (interp.targetVisibility <= 0) this.interpolated.delete(id);
        continue;
      }
      const isLocal = id === this.localPlayerId;
      this.drawPlayer(ctx, interp, isLocal);
    }

    this.DrawAbilityEffects(ctx, true);
    this.drawDamageBursts(ctx);

    this.drawVisibilityFog(ctx, cam.x, cam.y, viewWidth, viewHeight);

    // Draw chat bubbles that follow players
    for (const [playerId, bubble] of this.chatBubbles) {
      const interp = this.interpolated.get(playerId);
      if (!interp) { this.chatBubbles.delete(playerId); continue; }
      const elapsed = performance.now() - bubble.start;
      if (elapsed >= bubble.duration) { this.chatBubbles.delete(playerId); continue; }

      ctx.save();
      const alpha = Math.max(0, 1 - (elapsed / bubble.duration));
      ctx.globalAlpha = alpha;

      const lines = bubble.lines || this.wrapText(ctx, bubble.text, 240);
      ctx.font = '12px monospace';
      const lineH = 14;
      let maxW = 0;
      for (const l of lines) maxW = Math.max(maxW, ctx.measureText(l).width);

      const padX = 8;
      const padY = 6;
      const bw = Math.min(320, Math.round(maxW + padX * 2));
      const bh = Math.round(lines.length * lineH + padY * 2);

      let bx = Math.round(interp.currentX - bw / 2);
      const by = Math.round(interp.currentY - 44 - bh - 6);

      // clamp to viewport so bubble doesn't render off-screen
      const minX = cam.x + 8;
      const maxX = cam.x + viewWidth - 8 - bw;
      if (bx < minX) bx = minX;
      if (bx > maxX) bx = maxX;

      // background rounded rect
      this.drawRoundedPath(ctx, bx, by, bw, bh, 8);
      ctx.fillStyle = 'rgba(10,10,14,0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // text
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'top';
      let ty = by + padY;
      for (const l of lines) {
        ctx.fillText(l, bx + padX, ty);
        ty += lineH;
      }

      // little pointer under bubble (triangle) pointing at the player
      const px = Math.round(interp.currentX);
      ctx.beginPath();
      ctx.moveTo(px - 6, by + bh);
      ctx.lineTo(px + 6, by + bh);
      ctx.lineTo(px, by + bh + 8);
      ctx.closePath();
      ctx.fillStyle = 'rgba(10,10,14,0.92)';
      ctx.fill();

      ctx.restore();
    }

    ctx.restore();

    this.drawMapTransitionOverlay(ctx, width, height);

    requestAnimationFrame((t) => this.render(t));
  }

  // Bolts fly above everyone; the rest is painted on the ground.
  private DrawAbilityEffects(ctx: CanvasRenderingContext2D, isAbove: boolean): void {
    for (const [id, { effect, startedAtMs }] of this.abilityEffects) {
      if ((effect.shape === 'bolt') !== isAbove) continue;
      const progress = Math.max(0, (this.time - startedAtMs) / effect.durationMs);
      if (progress >= 1) {
        this.abilityEffects.delete(id);
        continue;
      }
      const owner = effect.followPlayerId ? this.interpolated.get(effect.followPlayerId) : undefined;
      const position = owner ? { x: owner.currentX, y: owner.currentY } : effect;
      DrawAbilityEffect(ctx, effect, position, progress, this.time);
    }
  }

  private drawMapTransitionOverlay(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (!this.mapTransition) return;
    const elapsed = this.time - this.mapTransition.startedAtMs;
    if (elapsed >= this.mapTransition.durationMs) {
      this.mapTransition = null;
      return;
    }

    const progress = Math.max(0, Math.min(1, elapsed / this.mapTransition.durationMs));
    const fadeIn = Math.min(1, progress / 0.18);
    const fadeOut = Math.min(1, (1 - progress) / 0.28);
    const alpha = Math.min(fadeIn, fadeOut);
    const driftY = (1 - fadeIn) * 18 - (1 - fadeOut) * 8;
    const flash = Math.sin(progress * Math.PI) * 0.12;
    const shockwave = Math.sin(Math.min(1, progress / 0.32) * Math.PI);
    const accent = SCENARIO_THEMES[this.mapTransition.mapId].accent;

    ctx.save();
    ctx.fillStyle = `rgba(0,0,0,${(0.16 + alpha * 0.16).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);

    ctx.globalCompositeOperation = 'screen';
    const flashGradient = ctx.createRadialGradient(width / 2, height * 0.26, 0, width / 2, height * 0.26, Math.max(width, height) * 0.58);
    flashGradient.addColorStop(0, `rgba(${accent},${(0.14 * alpha + shockwave * 0.12).toFixed(3)})`);
    flashGradient.addColorStop(0.32, `rgba(${accent},${(0.05 * alpha).toFixed(3)})`);
    flashGradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = flashGradient;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';

    const panelWidth = Math.min(width - 36, 520);
    const panelHeight = 120;
    const panelX = (width - panelWidth) / 2;
    const panelY = height * 0.18 + driftY;

    const panelGrad = ctx.createLinearGradient(panelX, panelY, panelX + panelWidth, panelY + panelHeight);
    panelGrad.addColorStop(0, `rgba(${accent},${(0.08 + flash).toFixed(3)})`);
    panelGrad.addColorStop(0.45, 'rgba(10,12,18,0.84)');
    panelGrad.addColorStop(1, 'rgba(4,5,9,0.92)');
    ctx.fillStyle = panelGrad;
    this.drawRoundedPath(ctx, panelX, panelY, panelWidth, panelHeight, 18);
    ctx.fill();

    ctx.strokeStyle = `rgba(${accent},${(0.32 + alpha * 0.2).toFixed(3)})`;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.strokeStyle = `rgba(${accent},${(0.22 + flash * 0.8).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(panelX + 26, panelY + 30);
    ctx.lineTo(panelX + panelWidth - 26, panelY + 30);
    ctx.moveTo(panelX + 26, panelY + panelHeight - 24);
    ctx.lineTo(panelX + panelWidth - 26, panelY + panelHeight - 24);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = `rgba(${accent},${(0.86 * alpha).toFixed(3)})`;
    ctx.font = '700 13px Courier New, monospace';
    ctx.fillText(`ENTERING · CYCLE ${this.mapTransition.cycleCount}`, width / 2, panelY + 28);

    ctx.fillStyle = `rgba(248,248,252,${(0.94 * alpha).toFixed(3)})`;
    ctx.font = '700 28px Courier New, monospace';
    ctx.fillText(this.mapTransition.mapName.toUpperCase(), width / 2, panelY + 64);

    const subtitle = SCENARIOS[this.mapTransition.mapId].subtitle;
    ctx.fillStyle = `rgba(220,226,232,${(0.68 * alpha).toFixed(3)})`;
    ctx.font = '12px Courier New, monospace';
    ctx.fillText(subtitle, width / 2, panelY + 94);
    ctx.restore();
  }

  // The reach of basic attacks: faint when the player gets close, bright while the hit is coming.
  private DrawEnemyRanges(ctx: CanvasRenderingContext2D): void {
    const local = this.interpolated.get(this.localPlayerId);
    if (!local || local.isGhost) return;
    ctx.save();
    for (const enemy of this.interpolatedEnemies.values()) {
      if (enemy.isDying || enemy.isPetrified) continue;
      const gap = Math.hypot(enemy.currentX - local.currentX, enemy.currentY - local.currentY) - enemy.attackRange;
      const windup = (this.time - enemy.attackSeenAtMs) / ENEMY_RANGE_WINDUP_MS;
      const isAttacking = windup >= 0 && windup <= 1;
      const closeness = Math.min(1, 1 - gap / ENEMY_RANGE_WARNING_DISTANCE);
      if (closeness <= 0 && !isAttacking) continue;

      ctx.globalAlpha = enemy.visibilityAlpha * (isAttacking ? 1 : closeness * 0.9);
      ctx.beginPath();
      ctx.arc(enemy.currentX, enemy.currentY, enemy.attackRange, 0, Math.PI * 2);
      ctx.strokeStyle = isAttacking ? '#ffd27a' : '#ff5a6e';
      ctx.lineWidth = isAttacking ? 3 : 1.5;
      ctx.setLineDash(isAttacking ? [] : [6, 5]);
      ctx.stroke();
      if (!isAttacking) continue;
      ctx.beginPath();
      ctx.arc(enemy.currentX, enemy.currentY, enemy.attackRange * windup, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 90, 70, 0.3)';
      ctx.fill();
    }
    ctx.restore();
  }

  private drawTelegraphs(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    vw: number,
    vh: number
  ): void {
    if (!this.telegraphs || this.telegraphs.length === 0) return;
    const now = Date.now();
    const margin = 48;
    const minX = camX - margin;
    const maxX = camX + vw + margin;
    const minY = camY - margin;
    const maxY = camY + vh + margin;

    for (const t of this.telegraphs) {
      const sourceType = this.interpolatedEnemies.get(t.enemyId)?.type;
      const accent = sourceType && ENEMY_SPRITES[sourceType]?.accent;
      const lifeMs = Math.max(1, t.expiresAtMs - t.createdAtMs);
      const elapsed = Math.max(0, now - t.createdAtMs);
      const remaining = Math.max(0, t.expiresAtMs - now);
      const lifeRatio = Math.max(0, Math.min(1, elapsed / lifeMs));
      const fade = Math.max(0.1, Math.min(0.9, remaining / lifeMs + 0.1));
      const seed = t.id && t.id.length > 0 ? t.id.charCodeAt(0) : 0;
      const pulse = 0.5 + Math.sin(now * 0.006 + (seed % 17)) * 0.5;
      const baseAlpha = 0.5;

      const strokeColor = sourceType === 'skeleton'
        ? `rgba(234,222,198,${Math.max(0.42, 0.52 + fade * 0.35).toFixed(3)})`
        : sourceType === 'ghoul'
          ? `rgba(142,230,132,${Math.max(0.38, 0.5 + fade * 0.32).toFixed(3)})`
          : sourceType === 'gravekeeper'
            ? `rgba(212,178,126,${Math.max(0.36, 0.48 + fade * 0.3).toFixed(3)})`
            : `rgba(${accent ?? '255,138,170'},${Math.max(0.35, 0.5 + fade * 0.4).toFixed(3)})`;

      const fillColor = sourceType === 'skeleton'
        ? `rgba(255,248,226,${(0.06 + pulse * 0.07).toFixed(3)})`
        : sourceType === 'ghoul'
          ? `rgba(94,150,78,${(0.07 + pulse * 0.1).toFixed(3)})`
          : sourceType === 'gravekeeper'
            ? `rgba(140,100,62,${(0.08 + pulse * 0.09).toFixed(3)})`
            : `rgba(${accent ?? '255,60,88'},${(0.08 + pulse * 0.08).toFixed(3)})`;

      // Quick cull
      const radius = Math.max(t.radius ?? 0, t.length ?? 0, t.width ?? 0, 120);
      if (t.x + radius < minX || t.x - radius > maxX || t.y + radius < minY || t.y - radius > maxY) continue;

      ctx.save();
      ctx.globalAlpha = baseAlpha;
      ctx.lineWidth = 2;
      ctx.strokeStyle = strokeColor;
      ctx.fillStyle = fillColor;
      ctx.setLineDash([10, 9]);

      if (t.shape === 'circle') {
        const r = Math.max(20, t.radius || 140);
        ctx.beginPath();
        ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = sourceType === 'ghoul'
          ? `rgba(184,255,166,${(0.34 + pulse * 0.28).toFixed(3)})`
          : `rgba(255,200,220,${(0.35 + pulse * 0.25).toFixed(3)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(t.x, t.y, r * (0.55 + lifeRatio * 0.45), 0, Math.PI * 2);
        ctx.stroke();

        if (sourceType === 'ghoul') {
          ctx.strokeStyle = `rgba(116,210,110,${(0.3 + pulse * 0.2).toFixed(3)})`;
          ctx.lineWidth = 2.5;
          for (let i = 0; i < 8; i++) {
            const ang = (Math.PI * 2 * i) / 8 + seed * 0.1;
            const inner = r * 0.35;
            const outer = r * (0.55 + lifeRatio * 0.25);
            ctx.beginPath();
            ctx.moveTo(t.x + Math.cos(ang) * inner, t.y + Math.sin(ang) * inner);
            ctx.lineTo(t.x + Math.cos(ang) * outer, t.y + Math.sin(ang) * outer);
            ctx.stroke();
          }

          // Putrid smoke plumes to sell the post-cast explosion.
          ctx.fillStyle = `rgba(120,182,104,${(0.2 + pulse * 0.25).toFixed(3)})`;
          for (let i = 0; i < 6; i++) {
            const ang = (i / 6) * Math.PI * 2 + now * 0.0012 + seed * 0.2;
            const drift = r * 0.25 + pulse * 14;
            ctx.beginPath();
            ctx.ellipse(
              t.x + Math.cos(ang) * drift,
              t.y + Math.sin(ang) * drift,
              8 + lifeRatio * 6,
              5 + lifeRatio * 4,
              ang,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
        }
      } else if (t.shape === 'cone') {
        const len = Math.max(60, t.length || 260);
        const arc = (t.arc ?? 80) * Math.PI / 180;
        const ang = t.angle ?? 0;
        const start = ang - arc / 2;
        const end = ang + arc / 2;
        const inner = len * 0.12;
        const r = len * (0.75 + lifeRatio * 0.25);

        ctx.beginPath();
        ctx.moveTo(t.x, t.y);
        ctx.lineTo(t.x + Math.cos(start) * inner, t.y + Math.sin(start) * inner);
        ctx.lineTo(t.x + Math.cos(start) * r, t.y + Math.sin(start) * r);
        ctx.arc(t.x, t.y, r, start, end);
        ctx.lineTo(t.x + Math.cos(end) * inner, t.y + Math.sin(end) * inner);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = sourceType === 'gravekeeper'
          ? `rgba(214,188,146,${(0.28 + pulse * 0.25).toFixed(3)})`
          : `rgba(255,214,230,${(0.3 + pulse * 0.25).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(t.x, t.y);
        ctx.lineTo(t.x + Math.cos(ang) * r, t.y + Math.sin(ang) * r);
        ctx.stroke();
      } else {
        // line / rectangle telegraph
        const len = Math.max(60, t.length || 260);
        const width = Math.max(18, t.width || 64);
        const ang = t.angle ?? 0;
        ctx.save();
        ctx.translate(t.x, t.y);
        ctx.rotate(ang);
        ctx.beginPath();
        const lineStart = 0;
        const lineEnd = len;
        ctx.rect(lineStart, -width / 2, lineEnd - lineStart, width);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = sourceType === 'skeleton'
          ? `rgba(240,224,198,${(0.32 + pulse * 0.26).toFixed(3)})`
          : sourceType === 'gravekeeper'
            ? `rgba(212,188,146,${(0.3 + pulse * 0.22).toFixed(3)})`
            : `rgba(255,214,230,${(0.3 + pulse * 0.25).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(lineStart, 0);
        ctx.lineTo(lineEnd, 0);
        ctx.stroke();

        if (sourceType === 'skeleton') {
          ctx.strokeStyle = `rgba(255,250,236,${(0.4 + pulse * 0.15).toFixed(3)})`;
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 10]);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(len, 0);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = `rgba(250,244,228,${(0.34 + pulse * 0.16).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, width * 0.24, width * 0.16, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.setLineDash([]);
        } else if (sourceType === 'gravekeeper') {
          ctx.fillStyle = `rgba(104,74,50,${(0.12 + pulse * 0.1).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(len * 0.28, 0, width * 0.52, width * 0.28, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.restore();
    }
  }

  private drawEnemyEffects(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    vw: number,
    vh: number
  ): void {
    if (!this.enemyEffects || this.enemyEffects.length === 0) return;

    const now = Date.now();
    const margin = 80;
    const minX = camX - margin;
    const maxX = camX + vw + margin;
    const minY = camY - margin;
    const maxY = camY + vh + margin;
    const alive: EnemyTriggerEffect[] = [];

    for (const effect of this.enemyEffects) {
      if (effect.expiresAtMs <= now) continue;
      alive.push(effect);

      const px = typeof effect.targetX === 'number' ? Math.min(effect.x, effect.targetX) : effect.x;
      const py = typeof effect.targetY === 'number' ? Math.min(effect.y, effect.targetY) : effect.y;
      const ex = typeof effect.targetX === 'number' ? Math.max(effect.x, effect.targetX) : effect.x;
      const ey = typeof effect.targetY === 'number' ? Math.max(effect.y, effect.targetY) : effect.y;
      const pad = effect.radius ?? effect.width ?? 42;
      if (ex + pad < minX || px - pad > maxX || ey + pad < minY || py - pad > maxY) continue;

      const lifeMs = Math.max(1, effect.expiresAtMs - effect.createdAtMs);
      const t = Math.max(0, Math.min(1, (now - effect.createdAtMs) / lifeMs));
      const pulse = 0.5 + Math.sin(now * 0.014 + effect.id.length) * 0.5;

      ctx.save();
      if (effect.kind === 'skeleton_rib') {
        const tx = typeof effect.targetX === 'number' ? effect.targetX : effect.x;
        const ty = typeof effect.targetY === 'number' ? effect.targetY : effect.y;
        const x = effect.x + (tx - effect.x) * t;
        const y = effect.y + (ty - effect.y) * t;
        const angle = effect.angle ?? Math.atan2(ty - effect.y, tx - effect.x);

        ctx.translate(x, y);
        ctx.rotate(angle + t * Math.PI * 8);
        ctx.globalAlpha = 0.88 - t * 0.18;
        ctx.fillStyle = '#f2e6cf';
        ctx.strokeStyle = '#cabd9e';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, 0, 10, 4.2, 0, Math.PI * 0.18, Math.PI * 1.82);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-6.5, 0, 2, 0, Math.PI * 2);
        ctx.arc(6.5, 0, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (effect.kind === 'ghoul_putrid_burst') {
        const r = (effect.radius ?? 84) * (0.35 + t * 0.95);
        ctx.translate(effect.x, effect.y);
        ctx.globalAlpha = Math.max(0, 0.82 - t * 0.46);

        ctx.fillStyle = `rgba(74,122,48,${(0.22 + pulse * 0.16).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(108,182,88,${(0.28 + pulse * 0.18).toFixed(3)})`;
        for (let i = 0; i < 14; i++) {
          const ang = (i / 14) * Math.PI * 2 + t * 2.2;
          const drift = r * (0.18 + (i % 4) * 0.1);
          ctx.beginPath();
          ctx.ellipse(Math.cos(ang) * drift, Math.sin(ang) * drift, 14 + t * 12, 10 + t * 8, ang, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = `rgba(152,224,126,${(0.16 + pulse * 0.14).toFixed(3)})`;
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2 - t * 1.7;
          const drift = r * (0.42 + (i % 2) * 0.12);
          ctx.beginPath();
          ctx.ellipse(Math.cos(ang) * drift, Math.sin(ang) * drift, 10 + t * 8, 6 + t * 5, ang * 0.6, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.strokeStyle = `rgba(168,255,148,${(0.42 + pulse * 0.24).toFixed(3)})`;
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(92,168,74,${(0.3 + pulse * 0.18).toFixed(3)})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.66, 0, Math.PI * 2);
        ctx.stroke();
      } else if (effect.kind === 'gravekeeper_coffin') {
        const tx = typeof effect.targetX === 'number' ? effect.targetX : effect.x;
        const ty = typeof effect.targetY === 'number' ? effect.targetY : effect.y;
        const x = effect.x + (tx - effect.x) * t;
        const y = effect.y + (ty - effect.y) * t;
        const angle = effect.angle ?? Math.atan2(ty - effect.y, tx - effect.x);
        const coffinLength = Math.max(34, Math.min(56, (effect.length ?? 180) * 0.24));
        const coffinWidth = Math.max(18, Math.min(28, (effect.width ?? 64) * 0.34));

        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.globalAlpha = 0.92 - t * 0.16;
        ctx.fillStyle = '#5a3624';
        ctx.strokeStyle = '#c39a68';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-coffinLength * 0.36, -coffinWidth * 0.44);
        ctx.lineTo(coffinLength * 0.08, -coffinWidth * 0.46);
        ctx.lineTo(coffinLength * 0.48, 0);
        ctx.lineTo(coffinLength * 0.08, coffinWidth * 0.46);
        ctx.lineTo(-coffinLength * 0.36, coffinWidth * 0.44);
        ctx.lineTo(-coffinLength * 0.5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(228,202,162,0.72)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-coffinLength * 0.12, -coffinWidth * 0.22);
        ctx.lineTo(coffinLength * 0.18, coffinWidth * 0.22);
        ctx.moveTo(coffinLength * 0.18, -coffinWidth * 0.22);
        ctx.lineTo(-coffinLength * 0.12, coffinWidth * 0.22);
        ctx.stroke();
        ctx.fillStyle = 'rgba(68,38,24,0.28)';
        ctx.beginPath();
        ctx.ellipse(-6, coffinWidth * 0.8, coffinLength * 0.48, coffinWidth * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (effect.kind === 'skitterfang_quill') {
        const tx = typeof effect.targetX === 'number' ? effect.targetX : effect.x;
        const ty = typeof effect.targetY === 'number' ? effect.targetY : effect.y;
        const x = effect.x + (tx - effect.x) * t;
        const y = effect.y + (ty - effect.y) * t;
        const angle = effect.angle ?? Math.atan2(ty - effect.y, tx - effect.x);

        ctx.translate(x, y);
        ctx.rotate(angle + t * Math.PI * 10);
        ctx.globalAlpha = 0.94 - t * 0.2;
        ctx.fillStyle = '#2c1224';
        ctx.strokeStyle = '#c44b74';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-13, 0);
        ctx.lineTo(-2, -4.2);
        ctx.lineTo(12, 0);
        ctx.lineTo(-2, 4.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 170, 186, 0.74)';
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.lineTo(7, 0);
        ctx.moveTo(-2, -3.5);
        ctx.lineTo(-7, -6.4);
        ctx.moveTo(-2, 3.5);
        ctx.lineTo(-7, 6.4);
        ctx.stroke();
      } else if (effect.kind === 'vilehowler_miasma') {
        const r = (effect.radius ?? 86) * (0.32 + t * 1.02);
        ctx.translate(effect.x, effect.y);
        ctx.globalAlpha = Math.max(0, 0.82 - t * 0.44);

        ctx.fillStyle = `rgba(112, 18, 40, ${(0.24 + pulse * 0.16).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(188, 52, 82, ${(0.2 + pulse * 0.22).toFixed(3)})`;
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2 + t * 2.1;
          const drift = r * (0.18 + (i % 3) * 0.11);
          ctx.beginPath();
          ctx.ellipse(Math.cos(ang) * drift, Math.sin(ang) * drift, 13 + t * 10, 8 + t * 6, ang * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = `rgba(234, 146, 138, ${(0.1 + pulse * 0.1).toFixed(3)})`;
        for (let i = 0; i < 7; i++) {
          const ang = (i / 7) * Math.PI * 2 - t * 1.2;
          const drift = r * (0.4 + (i % 2) * 0.1);
          ctx.beginPath();
          ctx.ellipse(Math.cos(ang) * drift, Math.sin(ang) * drift, 8 + t * 6, 5 + t * 4, ang, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.strokeStyle = `rgba(255, 148, 164, ${(0.4 + pulse * 0.24).toFixed(3)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (effect.kind === 'thornmaw_gore') {
        const tx = typeof effect.targetX === 'number' ? effect.targetX : effect.x;
        const ty = typeof effect.targetY === 'number' ? effect.targetY : effect.y;
        const x = effect.x + (tx - effect.x) * t;
        const y = effect.y + (ty - effect.y) * t;
        const angle = effect.angle ?? Math.atan2(ty - effect.y, tx - effect.x);
        const goreLength = Math.max(34, Math.min(58, (effect.length ?? 180) * 0.25));
        const goreWidth = Math.max(18, Math.min(28, (effect.width ?? 68) * 0.34));

        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.globalAlpha = 0.94 - t * 0.18;
        ctx.fillStyle = '#341017';
        ctx.strokeStyle = '#c15a66';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-goreLength * 0.48, -goreWidth * 0.34);
        ctx.lineTo(goreLength * 0.08, -goreWidth * 0.48);
        ctx.lineTo(goreLength * 0.54, 0);
        ctx.lineTo(goreLength * 0.08, goreWidth * 0.48);
        ctx.lineTo(-goreLength * 0.48, goreWidth * 0.34);
        ctx.lineTo(-goreLength * 0.22, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 196, 164, 0.68)';
        ctx.beginPath();
        ctx.moveTo(-goreLength * 0.22, 0);
        ctx.lineTo(goreLength * 0.28, 0);
        ctx.moveTo(-goreLength * 0.06, -goreWidth * 0.18);
        ctx.lineTo(goreLength * 0.14, goreWidth * 0.16);
        ctx.stroke();
      }
      ctx.restore();
    }

    this.enemyEffects = alive;
  }

  private drawHealPacks(ctx: CanvasRenderingContext2D): void {
    if (!this.healPacks || this.healPacks.size === 0) return;
    const now = Date.now();
    for (const hp of this.healPacks.values()) {
      const age = Math.max(0, now - hp.spawnedAtMs);
      const pulse = 0.6 + Math.sin(age * 0.008 + hp.id.length) * 0.4;
      const bob = Math.sin(age * 0.006 + hp.id.length * 2.3) * 6;

      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.translate(hp.x, hp.y + bob);

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 16, 18, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Outer glow
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = `rgba(120,255,190,${(0.25 + pulse * 0.2).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 22 + pulse * 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Pack body
      ctx.fillStyle = '#0b3d25';
      ctx.strokeStyle = '#7df5c8';
      ctx.lineWidth = 2;
      this.drawRoundedPath(ctx, -12, -10, 24, 24, 6);
      ctx.fill();
      ctx.stroke();

      // Cross
      ctx.fillStyle = '#d4fff1';
      this.drawRoundedPath(ctx, -3, -10, 6, 24, 2);
      ctx.fill();
      this.drawRoundedPath(ctx, -10, -3, 24, 6, 2);
      ctx.fill();

      // Amount label
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#b6ffe4';
      ctx.fillText(`+${hp.healAmount}`, 0, 14);

      ctx.restore();
    }
  }

  // (grid helper removed — unused in runtime)

  private drawObstacle(ctx: CanvasRenderingContext2D, obstacle: Obstacle): void {
    ctx.save();
    ctx.translate(obstacle.x, obstacle.y);
    ctx.scale(SPRITE_SCALE, SPRITE_SCALE);
    SCENARIO_THEMES[this.currentMapId].props[obstacle.type]?.(ctx, obstacle, this.time);
    ctx.restore();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, enemy: InterpolatedEnemy): void {
    const x = enemy.currentX;
    const y = enemy.currentY;
    const deathProgress = enemy.isDying
      ? Math.max(0, Math.min(1, (this.time - enemy.deathStartedAtMs) / Math.max(1, enemy.deathDurationMs)))
      : 0;
    const isMarkedDying = enemy.isDying;
    const isDying = isMarkedDying && deathProgress < 1;
    const moveDX = enemy.targetX - enemy.currentX;
    const moveDY = enemy.targetY - enemy.currentY;
    const moveMag = Math.hypot(moveDX, moveDY);
    const isMoving = !isDying && moveMag > 0.28;
    const attackElapsed = Date.now() - enemy.lastAttackTime;
    const isAttacking = !isDying && attackElapsed >= 0 && attackElapsed <= ENEMY_ATTACK_ANIM_MS;
    const attackProgress = isAttacking ? Math.min(1, attackElapsed / ENEMY_ATTACK_ANIM_MS) : 0;
    const attackPulse = isAttacking ? Math.sin(attackProgress * Math.PI) : 0;

    let bob = Math.sin(this.time * 0.002 + x * 0.01) * (enemy.isBoss ? 2.6 : 1.9);
    if (enemy.type === 'ghoul') bob += Math.sin(this.time * 0.0048 + x * 0.021) * 2.7;
    if (enemy.type === 'vilehowler') bob += Math.sin(this.time * 0.0051 + x * 0.024) * 2.3;
    if (enemy.type === 'gargoyle') bob += Math.sin(this.time * 0.0041 + x * 0.017) * 3.8;
    if (enemy.type === 'cinderdrake') bob += Math.sin(this.time * 0.0044 + x * 0.02) * 4.1;
    if (enemy.type === 'ghoul' && isAttacking) bob -= attackPulse * 2.8;
    if (enemy.type === 'vilehowler' && isAttacking) bob -= attackPulse * 2.2;
    if (enemy.type === 'gravekeeper' && isAttacking) bob -= attackPulse * 1.8;
    if (enemy.type === 'thornmaw' && isAttacking) bob -= attackPulse * 1.5;

    const { name, tier } = GetEnemyProfile(enemy.type);
    const isTall = tier === 'high';
    const facingSign = enemy.facingSign;
    const movementTilt = isDying ? 0 : enemy.tilt;
    const deathDrop = isDying ? deathProgress * (enemy.isBoss ? 18 : 13) : 0;
    const deathTilt = isDying ? facingSign * deathProgress * (enemy.isBoss ? 0.24 : 0.42) : 0;
    const deathStretchX = isDying ? 1 + deathProgress * 0.22 : 1;
    const deathSquashY = isDying ? Math.max(0.25, 1 - deathProgress * 0.62) : 1;
    const deathFade = isDying ? Math.max(0.08, 1 - deathProgress * 0.92) : 1;

    ctx.save();
    ctx.globalAlpha = Math.max(0.08, Math.min(1, enemy.visibilityAlpha * deathFade));
    ctx.translate(x, y + bob + deathDrop);
    if (movementTilt !== 0 || deathTilt !== 0) ctx.rotate(movementTilt + deathTilt);
    ctx.scale(facingSign * deathStretchX, deathSquashY);

    const sprite = ENEMY_SPRITES[enemy.type];
    if (sprite) {
      ctx.save();
      const size = enemy.isBoss ? 1.4 : isTall ? 1.35 : 1;
      ctx.scale(size, size);
      sprite.Draw(ctx, { time: this.time + enemy.id.length * 911 + Number(enemy.id.split('_')[1]) * 377, isMoving, attackPulse });
      ctx.restore();
    } else if (enemy.type === 'skeleton') {
      const shakeX = Math.sin(this.time * 0.023 + x * 0.17) * 0.85;
      const shakeY = Math.cos(this.time * 0.018 + y * 0.12) * 0.65;
      const shakeRot = Math.sin(this.time * 0.025 + x * 0.07) * 0.06;
      const walkCycle = isMoving ? Math.sin(this.time * 0.015 + x * 0.08) : 0;
      const armAttackSwing = isAttacking ? Math.sin(attackProgress * Math.PI * 5.4) * (1 - attackProgress * 0.25) * 1.05 : 0;
      const armSwing = Math.sin(this.time * 0.007 + x * 0.11) * 0.2 + armAttackSwing;

      ctx.save();
      ctx.translate(shakeX, shakeY);
      ctx.rotate(shakeRot);
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(0, 15, 12, 4, 0, 0, Math.PI * 2); ctx.fill();

      // Skull
      ctx.fillStyle = '#f0ece2';
      ctx.beginPath(); ctx.arc(0, -13, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1f1917';
      ctx.fillRect(-3, -15, 2, 2); ctx.fillRect(1, -15, 2, 2);
      ctx.fillRect(-1, -11, 2, 2);

      ctx.strokeStyle = '#ddd7cc'; ctx.lineWidth = 2.1;
      // Spine
      ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, 8); ctx.stroke();
      // Rib cage
      for (let r = 0; r < 4; r++) {
        const ry = -3 + r * 3;
        const rw = 7 - r * 1.1;
        ctx.beginPath(); ctx.moveTo(0, ry); ctx.lineTo(-rw, ry + 0.8); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, ry); ctx.lineTo(rw, ry + 0.8); ctx.stroke();
      }

      // Pelvis / coxis (tailbone)
      ctx.fillStyle = '#d8d2c5';
      ctx.beginPath();
      ctx.moveTo(-4, 8);
      ctx.lineTo(4, 8);
      ctx.lineTo(2, 11);
      ctx.lineTo(-2, 11);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#c2bcaf'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(0, 11); ctx.lineTo(0, 14); ctx.stroke();

      // Arms (attack: agita con fuerza)
      ctx.strokeStyle = '#d8d2c5';
      ctx.lineWidth = 2;
      ctx.save();
      ctx.translate(-6, -2);
      ctx.rotate(-0.9 - armSwing);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-8, 7);
      ctx.lineTo(-12, 10);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(6, -2);
      ctx.rotate(0.9 + armSwing);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(8, 7);
      ctx.lineTo(12, 10);
      ctx.stroke();
      ctx.restore();

      // Legs
      ctx.beginPath();
      ctx.moveTo(-2, 11);
      ctx.lineTo(-6 - walkCycle * 0.7, 16 + Math.abs(walkCycle) * 0.7);
      ctx.moveTo(2, 11);
      ctx.lineTo(6 + walkCycle * 0.7, 16 + Math.abs(walkCycle) * 0.7);
      ctx.stroke();

      if (isAttacking) {
        ctx.strokeStyle = 'rgba(255,248,232,0.7)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(10, -4, 12 + attackPulse * 6, -0.9, 0.3);
        ctx.stroke();

        // Rib flick visual — short bone shard leaving the skeleton.
        ctx.fillStyle = 'rgba(242,230,204,0.9)';
        ctx.beginPath();
        ctx.moveTo(10 + attackPulse * 16, -6 - attackPulse * 4);
        ctx.lineTo(18 + attackPulse * 16, -8 - attackPulse * 5);
        ctx.lineTo(14 + attackPulse * 20, -2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    } else if (enemy.type === 'skitterfang') {
      const scurry = isMoving ? Math.sin(this.time * 0.024 + x * 0.09) : 0;
      const pounce = isAttacking ? attackPulse * 11 : 0;
      ctx.save();
      ctx.translate(pounce, -Math.abs(scurry) * 0.8);

      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(0, 11, 13, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#23111a'; ctx.beginPath(); ctx.ellipse(-2, 1, 13, 8.2, -0.08, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4f2037'; ctx.beginPath(); ctx.ellipse(8, -3, 8, 6.2, 0.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#221018';
      ctx.beginPath(); ctx.moveTo(4, -7); ctx.lineTo(1, -16); ctx.lineTo(8, -10); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(10, -6); ctx.lineTo(12, -15); ctx.lineTo(15, -8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff8ea5'; ctx.fillRect(8, -5, 2, 2); ctx.fillRect(12, -5, 2, 2);
      ctx.strokeStyle = '#7f3552'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-9, 4); ctx.lineTo(-15, 8 + scurry);
      ctx.moveTo(-3, 6); ctx.lineTo(-8, 12 - scurry);
      ctx.moveTo(3, 6); ctx.lineTo(-1, 12 + scurry);
      ctx.moveTo(8, 5); ctx.lineTo(6, 12 - scurry);
      ctx.stroke();
      ctx.strokeStyle = '#c44b74'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-13, -1); ctx.lineTo(-25, -6 - scurry * 0.4);
      ctx.moveTo(-9, -4); ctx.lineTo(-20, -13);
      ctx.stroke();
      if (isAttacking) {
        ctx.fillStyle = 'rgba(220, 84, 118, 0.8)';
        ctx.beginPath();
        ctx.moveTo(16 + attackPulse * 8, -1);
        ctx.lineTo(27 + attackPulse * 12, -5);
        ctx.lineTo(25 + attackPulse * 10, 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    } else if (enemy.type === 'ghoul') {
      const runCycle = isMoving ? Math.sin(this.time * 0.018 + x * 0.047) : 0;
      const tackleLunge = isAttacking ? attackPulse * 13 : 0;
      const tackleTilt = isAttacking ? attackPulse * 0.24 : runCycle * 0.03;
      ctx.save();
      ctx.translate(tackleLunge, -Math.abs(runCycle) * 0.9);
      ctx.rotate(tackleTilt);

      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 14, 13, 4.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4f6f42'; ctx.beginPath(); ctx.ellipse(0, 3, 11, 14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7ca15f'; ctx.beginPath(); ctx.arc(0, -10, 7.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d6ff9a'; ctx.fillRect(-3, -12, 2, 2); ctx.fillRect(1, -12, 2, 2);

      const armBack = isAttacking ? -attackPulse * 0.85 : runCycle * 0.25;
      ctx.strokeStyle = '#3b4a31';
      ctx.lineWidth = 2.3;
      ctx.save();
      ctx.translate(-7, 0);
      ctx.rotate(-0.35 + armBack);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-8, 8); ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.translate(7, 0);
      ctx.rotate(0.35 - armBack);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(8, 8); ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = '#314129';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, 12);
      ctx.lineTo(-7 - runCycle * 0.9, 18);
      ctx.moveTo(4, 12);
      ctx.lineTo(7 + runCycle * 0.9, 18);
      ctx.stroke();

      // Green stench puffs
      const stinkT = this.time * 0.0028;
      for (let i = 0; i < 4; i++) {
        const phase = stinkT + i * 0.9 + x * 0.01;
        const px = Math.sin(phase * 0.75) * (6 + i * 1.6);
        const py = -18 - (phase % (Math.PI * 2)) * 2.6;
        const pr = 2.4 + i * 0.7;
        const alpha = Math.max(0, 0.22 - i * 0.045 + Math.sin(phase) * 0.03);
        ctx.fillStyle = `rgba(132,220,92,${alpha.toFixed(3)})`;
        ctx.beginPath(); ctx.ellipse(px, py, pr, pr * 0.75, 0, 0, Math.PI * 2); ctx.fill();
      }

      if (isAttacking) {
        ctx.fillStyle = 'rgba(132,232,96,0.75)';
        ctx.beginPath();
        ctx.ellipse(17, -2, 7 + attackPulse * 3, 3 + attackPulse * 1.2, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(98,186,82,0.45)';
        for (let i = 0; i < 5; i++) {
          const ang = attackPulse * Math.PI * 2 + i * 1.2;
          const dist = 8 + attackPulse * 12;
          ctx.beginPath();
          ctx.ellipse(10 + Math.cos(ang) * dist, -6 + Math.sin(ang) * dist, 3 + attackPulse * 2, 2 + attackPulse, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    } else if (enemy.type === 'vilehowler') {
      const lope = isMoving ? Math.sin(this.time * 0.017 + x * 0.05) : 0;
      const surge = isAttacking ? attackPulse * 10 : 0;
      ctx.save();
      ctx.translate(surge, -Math.abs(lope) * 1.2);
      ctx.rotate(isAttacking ? attackPulse * 0.14 : lope * 0.04);

      ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.beginPath(); ctx.ellipse(0, 16, 15, 4.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#35111f'; ctx.beginPath(); ctx.ellipse(-1, 4, 13, 12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#61213a'; ctx.beginPath(); ctx.ellipse(5, -9, 8.4, 7.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2b0b16';
      ctx.beginPath(); ctx.moveTo(8, -14); ctx.lineTo(3, -23); ctx.lineTo(11, -18); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(13, -12); ctx.lineTo(16, -22); ctx.lineTo(19, -14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff9bac'; ctx.fillRect(7, -11, 2, 2); ctx.fillRect(11, -11, 2, 2);
      ctx.fillStyle = '#8c3346';
      ctx.beginPath(); ctx.ellipse(-6, -1, 4.8, 6.5, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, -5, 5.2, 7.4, 0.1, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#421523'; ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-7, 7); ctx.lineTo(-11, 17 + lope);
      ctx.moveTo(-1, 8); ctx.lineTo(-4, 18 - lope);
      ctx.moveTo(4, 8); ctx.lineTo(4, 18 + lope);
      ctx.moveTo(10, 7); ctx.lineTo(12, 17 - lope);
      ctx.stroke();
      ctx.strokeStyle = '#f0b2ae'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(12, -5); ctx.lineTo(16, 0); ctx.lineTo(9, 0); ctx.stroke();
      if (isAttacking) {
        ctx.fillStyle = 'rgba(188, 44, 72, 0.42)';
        for (let i = 0; i < 5; i++) {
          const ang = i * (Math.PI * 2 / 5) + attackPulse * Math.PI * 1.8;
          const dist = 10 + attackPulse * 12;
          ctx.beginPath();
          ctx.ellipse(12 + Math.cos(ang) * dist, -2 + Math.sin(ang) * dist, 4 + attackPulse * 2, 2.2 + attackPulse, ang, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    } else if (enemy.type === 'gravekeeper') {
      const idleBreath = Math.sin(this.time * 0.0022 + x * 0.013);
      const stampCycle = isMoving ? Math.abs(Math.sin(this.time * 0.014 + x * 0.035)) : 0;
      const bodyLift = isMoving ? -stampCycle * 1.8 : idleBreath * 0.7;
      const shovelStamp = isMoving ? stampCycle * 7.2 : idleBreath * 0.8;
      const shovelAngle = isAttacking
        ? (-1.08 + attackProgress * 1.96)
        : (0.02 * Math.sin(this.time * 0.003 + x * 0.01));

      ctx.save();
      ctx.scale(1.38, 1.38);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(0, 16, 15, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(0, bodyLift);
      ctx.fillStyle = '#2a2f43'; ctx.fillRect(-11, -6, 22, 22);
      ctx.fillStyle = '#404867'; ctx.fillRect(-8, -15, 16, 11);
      ctx.fillStyle = '#7a83a4'; ctx.fillRect(-9, -4, 18, 2);
      ctx.fillStyle = '#d7def2'; ctx.fillRect(-4, -12, 3, 3); ctx.fillRect(1, -12, 3, 3);
      ctx.fillStyle = '#161b2e'; ctx.fillRect(-2, -6, 4, 2);
      ctx.fillStyle = '#23283a';
      ctx.fillRect(-8, 15, 5, 5);
      ctx.fillRect(3, 15, 5, 5);

      // Pala vertical al caminar (estampando) y swing de ataque.
      ctx.save();
      ctx.translate(11, 3 + shovelStamp);
      ctx.rotate(shovelAngle);
      ctx.strokeStyle = '#9eb1d8';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(0, 8); ctx.stroke();
      ctx.fillStyle = '#9eb1d8';
      ctx.beginPath();
      ctx.moveTo(-4, 8);
      ctx.lineTo(4, 8);
      ctx.lineTo(6, 14);
      ctx.lineTo(-6, 14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      if (isAttacking) {
        ctx.strokeStyle = 'rgba(210,180,128,0.8)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(14, 6, 10 + attackPulse * 6, -1.1, 0.9);
        ctx.stroke();

        // Ground impact plume to sell the slam.
        ctx.fillStyle = 'rgba(124,88,52,0.3)';
        for (let i = 0; i < 6; i++) {
          const ang = i * (Math.PI / 3);
          const dist = 6 + attackPulse * 18;
          ctx.beginPath();
          ctx.ellipse(0 + Math.cos(ang) * dist, 12 + Math.sin(ang) * dist, 4 + attackPulse * 3, 2 + attackPulse * 2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
      ctx.restore();
    } else if (enemy.type === 'thornmaw') {
      const stomp = isMoving ? Math.abs(Math.sin(this.time * 0.015 + x * 0.032)) : 0;
      const rush = isAttacking ? attackPulse * 9 : 0;
      ctx.save();
      ctx.scale(1.34, 1.34);
      ctx.translate(rush, -stomp * 1.4);

      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 17, 18, 5.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#291217';
      ctx.beginPath();
      ctx.ellipse(-1, 5, 16, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4e2230';
      ctx.beginPath();
      ctx.ellipse(10, -1, 9, 7.5, 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7a3851';
      ctx.beginPath();
      ctx.moveTo(-10, -2);
      ctx.lineTo(-4, -11);
      ctx.lineTo(2, -4);
      ctx.lineTo(8, -14);
      ctx.lineTo(15, -6);
      ctx.lineTo(18, 1);
      ctx.lineTo(10, 2);
      ctx.lineTo(1, 3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f3caa8';
      ctx.beginPath(); ctx.moveTo(11, 1); ctx.lineTo(18, -2); ctx.lineTo(17, 4); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(15, 2); ctx.lineTo(23, 1); ctx.lineTo(18, 7); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffb4bb'; ctx.fillRect(10, -3, 2, 2); ctx.fillRect(14, -3, 2, 2);
      ctx.strokeStyle = '#2f0d16'; ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-8, 10); ctx.lineTo(-10, 18 + stomp);
      ctx.moveTo(-1, 11); ctx.lineTo(-2, 19 - stomp);
      ctx.moveTo(5, 11); ctx.lineTo(6, 19 + stomp);
      ctx.moveTo(12, 10); ctx.lineTo(14, 18 - stomp);
      ctx.stroke();
      if (isAttacking) {
        ctx.strokeStyle = 'rgba(255, 186, 148, 0.76)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(18, 4, 12 + attackPulse * 7, -0.9, 0.78);
        ctx.stroke();
      }
      ctx.restore();
    } else if (enemy.type === 'cinderdrake') {
      const flap = Math.sin(this.time * 0.014 + x * 0.019) * 0.36;
      const hover = Math.sin(this.time * 0.0039 + x * 0.012) * 1.5;
      const wingSnap = isAttacking ? attackPulse * 0.32 : 0;
      const tailWhip = isAttacking ? attackPulse : Math.sin(this.time * 0.006 + x * 0.017) * 0.18;
      const tailTipX = -30 + tailWhip * 58;
      const tailTipY = 21 - Math.abs(tailWhip) * 10 + Math.cos(this.time * 0.007 + y * 0.018) * 1.6;

      ctx.save();
      ctx.scale(1.4, 1.4);
      ctx.translate(0, hover);
      ctx.fillStyle = 'rgba(0,0,0,0.44)';
      ctx.beginPath();
      ctx.ellipse(0, 25, 29, 8.3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#2c0e16';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-12, 14);
      ctx.bezierCurveTo(-24, 13, -26 + tailWhip * 14, 28 - tailWhip * 4, tailTipX, tailTipY);
      ctx.stroke();
      ctx.fillStyle = '#d86b68';
      ctx.beginPath();
      ctx.moveTo(tailTipX + 7, tailTipY);
      ctx.lineTo(tailTipX - 3, tailTipY - 4.2);
      ctx.lineTo(tailTipX - 2, tailTipY + 4.2);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.translate(-11, -4);
      ctx.rotate(-1.02 - flap - wingSnap);
      ctx.fillStyle = '#3a1220';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-21, -21, -42, -16);
      ctx.quadraticCurveTo(-56, -6, -56, 10);
      ctx.quadraticCurveTo(-33, 13, -8, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(148, 44, 66, 0.34)';
      ctx.beginPath();
      ctx.moveTo(-8, 4);
      ctx.lineTo(-28, 8);
      ctx.lineTo(-18, -1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(11, -4);
      ctx.rotate(1.02 + flap + wingSnap);
      ctx.fillStyle = '#3a1220';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(21, -21, 42, -16);
      ctx.quadraticCurveTo(56, -6, 56, 10);
      ctx.quadraticCurveTo(33, 13, 8, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(148, 44, 66, 0.34)';
      ctx.beginPath();
      ctx.moveTo(8, 4);
      ctx.lineTo(28, 8);
      ctx.lineTo(18, -1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#4f1421';
      ctx.beginPath(); ctx.ellipse(0, 8, 17.8, 21.8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7f2636';
      ctx.beginPath(); ctx.moveTo(-9, -1); ctx.lineTo(0, 13); ctx.lineTo(9, -1); ctx.lineTo(5, 16); ctx.lineTo(-5, 16); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d8756b';
      ctx.beginPath(); ctx.arc(0, -16, 12.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2a0910';
      ctx.beginPath(); ctx.moveTo(-9, -21); ctx.lineTo(-15, -31); ctx.lineTo(-6, -24); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(9, -21); ctx.lineTo(15, -31); ctx.lineTo(6, -24); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffcb76';
      ctx.fillRect(-5, -18, 3, 3);
      ctx.fillRect(2, -18, 3, 3);
      ctx.fillStyle = '#f1d7ca';
      ctx.fillRect(-4, -9, 2, 3);
      ctx.fillRect(2, -9, 2, 3);
      ctx.strokeStyle = '#300d14';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-12, 6); ctx.lineTo(-21, 18);
      ctx.moveTo(12, 6); ctx.lineTo(21, 18);
      ctx.moveTo(-6, 22); ctx.lineTo(-10, 34);
      ctx.moveTo(6, 22); ctx.lineTo(10, 34);
      ctx.stroke();
      ctx.fillStyle = '#eab6a8';
      ctx.beginPath(); ctx.moveTo(-21, 18); ctx.lineTo(-27, 18); ctx.lineTo(-23, 13); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(21, 18); ctx.lineTo(27, 18); ctx.lineTo(23, 13); ctx.closePath(); ctx.fill();
      if (isAttacking) {
        ctx.strokeStyle = 'rgba(255, 132, 112, 0.82)';
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.arc(22, 6, 10 + attackPulse * 9, -0.85, 0.95);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      // Gargoyle boss: heavier stone anatomy, armored silhouette, and aggressive wing posture.
      const flap = Math.sin(this.time * 0.013 + x * 0.016) * 0.34;
      const hover = Math.sin(this.time * 0.0038 + x * 0.012) * 1.3;
      const wingSnap = isAttacking ? attackPulse * 0.34 : 0;
      const tailWhip = isAttacking ? attackPulse : Math.sin(this.time * 0.006 + x * 0.018) * 0.16;
      const tailTipX = -34 + tailWhip * 62;
      const tailTipY = 20 - Math.abs(tailWhip) * 11 + Math.cos(this.time * 0.007 + y * 0.02) * 1.8;

      ctx.save();
      ctx.scale(1.42, 1.42);
      ctx.translate(0, hover);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 25, 30, 8.6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tail sits behind the body to emphasize aerial control.
      ctx.strokeStyle = '#3b4150';
      ctx.lineWidth = 4.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-13, 14);
      ctx.bezierCurveTo(-26, 12, -30 + tailWhip * 16, 27 - tailWhip * 5, tailTipX, tailTipY);
      ctx.stroke();
      ctx.strokeStyle = '#666f85';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(-13, 14);
      ctx.bezierCurveTo(-26, 12, -30 + tailWhip * 16, 27 - tailWhip * 5, tailTipX, tailTipY);
      ctx.stroke();
      ctx.fillStyle = '#d66471';
      ctx.beginPath();
      ctx.moveTo(tailTipX + 8, tailTipY);
      ctx.lineTo(tailTipX - 3, tailTipY - 4.8);
      ctx.lineTo(tailTipX - 2, tailTipY + 4.8);
      ctx.closePath();
      ctx.fill();

      // Left wing
      ctx.save();
      ctx.translate(-11, -5);
      ctx.rotate(-1.05 - flap - wingSnap);
      ctx.fillStyle = '#3f4659';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-20, -19, -40, -15);
      ctx.quadraticCurveTo(-53, -7, -55, 9);
      ctx.quadraticCurveTo(-33, 11, -8, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(23,26,34,0.56)';
      ctx.beginPath();
      ctx.moveTo(-7, 4);
      ctx.lineTo(-27, 6);
      ctx.lineTo(-18, -1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2d3342';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-5, 2); ctx.lineTo(-31, -7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-8, 3); ctx.lineTo(-36, 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-9, 3); ctx.lineTo(-42, 8); ctx.stroke();
      ctx.restore();

      // Right wing
      ctx.save();
      ctx.translate(11, -5);
      ctx.rotate(1.05 + flap + wingSnap);
      ctx.fillStyle = '#3f4659';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(20, -19, 40, -15);
      ctx.quadraticCurveTo(53, -7, 55, 9);
      ctx.quadraticCurveTo(33, 11, 8, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(23,26,34,0.56)';
      ctx.beginPath();
      ctx.moveTo(7, 4);
      ctx.lineTo(27, 6);
      ctx.lineTo(18, -1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2d3342';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(5, 2); ctx.lineTo(31, -7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, 3); ctx.lineTo(36, 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(9, 3); ctx.lineTo(42, 8); ctx.stroke();
      ctx.restore();

      // Torso and armor plates.
      ctx.fillStyle = '#5f6880';
      ctx.beginPath(); ctx.ellipse(0, 7, 18.4, 22.8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#465068';
      ctx.beginPath();
      ctx.moveTo(-10, -1);
      ctx.lineTo(0, 11);
      ctx.lineTo(10, -1);
      ctx.lineTo(6, 15);
      ctx.lineTo(-6, 15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#7b86a1';
      ctx.beginPath(); ctx.ellipse(-10.5, 0, 5.5, 6.7, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(10.5, 0, 5.5, 6.7, 0.5, 0, Math.PI * 2); ctx.fill();

      // Head and crown spikes.
      ctx.fillStyle = '#79839f';
      ctx.beginPath(); ctx.arc(0, -16, 13.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8f98b3';
      ctx.beginPath(); ctx.moveTo(-9, -22); ctx.lineTo(-15, -31); ctx.lineTo(-6, -25); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(9, -22); ctx.lineTo(15, -31); ctx.lineTo(6, -25); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(-3, -32); ctx.lineTo(3, -32); ctx.closePath(); ctx.fill();

      ctx.fillStyle = '#ffc55a';
      ctx.fillRect(-5, -18, 3, 3);
      ctx.fillRect(2, -18, 3, 3);
      ctx.fillStyle = 'rgba(255,190,75,0.38)';
      ctx.fillRect(-6, -19, 5, 5);
      ctx.fillRect(1, -19, 5, 5);
      ctx.fillStyle = '#25212a';
      ctx.fillRect(-6, -21, 12, 2);
      ctx.fillRect(-3, -13, 6, 2);
      ctx.strokeStyle = '#292028';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(-5, -10);
      ctx.lineTo(0, -8);
      ctx.lineTo(5, -10);
      ctx.stroke();
      ctx.fillStyle = '#ddd7d1';
      ctx.fillRect(-4, -9, 2, 3);
      ctx.fillRect(2, -9, 2, 3);

      // Arms, claws, and talons.
      ctx.strokeStyle = '#808aa4';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-13, 6);
      ctx.lineTo(-22, 18);
      ctx.moveTo(13, 6);
      ctx.lineTo(22, 18);
      ctx.stroke();
      ctx.fillStyle = '#949eb8';
      ctx.beginPath(); ctx.moveTo(-22, 18); ctx.lineTo(-28, 18); ctx.lineTo(-23, 13); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(22, 18); ctx.lineTo(28, 18); ctx.lineTo(23, 13); ctx.closePath(); ctx.fill();

      ctx.strokeStyle = '#707a95';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-6, 21);
      ctx.lineTo(-11, 33);
      ctx.moveTo(6, 21);
      ctx.lineTo(11, 33);
      ctx.stroke();
      ctx.fillStyle = '#8c96b0';
      ctx.beginPath(); ctx.moveTo(-11, 33); ctx.lineTo(-15, 34); ctx.lineTo(-11, 30); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(11, 33); ctx.lineTo(15, 34); ctx.lineTo(11, 30); ctx.closePath(); ctx.fill();

      // Stone weathering details.
      ctx.strokeStyle = 'rgba(26,30,39,0.78)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-7, 1); ctx.lineTo(-2, 8); ctx.lineTo(-6, 14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(7, -1); ctx.lineTo(3, 6); ctx.lineTo(6, 14); ctx.stroke();
      ctx.fillStyle = 'rgba(88,123,95,0.54)';
      ctx.beginPath(); ctx.ellipse(-11, 10, 4.2, 2.5, 0.18, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(12, 9, 3.8, 2.3, -0.2, 0, Math.PI * 2); ctx.fill();

      if (isAttacking) {
        ctx.strokeStyle = 'rgba(239,120,104,0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(23, 7, 10 + attackPulse * 10, -0.85, 0.92);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (enemy.isPetrified) {
      const pulse = 0.5 + Math.sin(this.time * 0.012 + (enemy.id.length % 7) * 0.6) * 0.5;
      const w = enemy.isBoss ? 86 : isTall ? 58 : 48;
      const h = enemy.isBoss ? 106 : isTall ? 84 : 72;
      this.drawPetrifyOverlay(ctx, w, h, pulse);
    }

    ctx.restore();

    if (isMarkedDying) {
      if (isDying) {
        ctx.save();
        const poolGrow = 0.38 + deathProgress * 1.12;
        const poolAlpha = Math.max(0, 0.32 - deathProgress * 0.16);
        ctx.fillStyle = `rgba(136,18,34,${poolAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(
          x,
          y + (enemy.isBoss ? 26 : 18),
          (enemy.isBoss ? 32 : 20) * poolGrow,
          (enemy.isBoss ? 8 : 5) * poolGrow,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();

        for (let i = 0; i < 4; i++) {
          const phase = this.time * 0.005 + i * 1.7 + (enemy.id.length % 5) * 0.4;
          const drift = Math.sin(phase) * (6 + i * 1.8);
          const lift = deathProgress * 20 + i * 4;
          const r = Math.max(1.4, 3.8 - deathProgress * 2 - i * 0.35);
          const alpha = Math.max(0, 0.26 - deathProgress * 0.2 - i * 0.03);
          ctx.fillStyle = `rgba(190,68,86,${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(x + drift, y + 8 - lift, r, r * 0.68, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        const lethalIndicator = Math.max(0, 1 - deathProgress / 0.34);
        if (lethalIndicator > 0.01) {
          ctx.globalAlpha = Math.min(1, lethalIndicator);
          ctx.font = `bold ${enemy.isBoss ? 16 : 13}px monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const textY = y - (enemy.isBoss ? 74 : 52) - deathProgress * 16;
          const label = 'LETHAL!';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(62,8,14,0.92)';
          ctx.strokeText(label, x, textY);
          ctx.fillStyle = 'rgba(255,178,188,0.98)';
          ctx.fillText(label, x, textY);
        }
        ctx.restore();
      }
      return;
    }

    const barWidth = enemy.isBoss ? 70 : 46;
    const barY = y - (enemy.isBoss ? 64 : isTall ? 46 : 30);
    const hpColor = this.getHealthColor(enemy.health, enemy.maxHealth);

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.58)';
    ctx.fillRect(x - barWidth / 2 - 1, barY - 1, barWidth + 2, 8);
    ctx.fillStyle = 'rgba(88,20,24,0.9)';
    ctx.fillRect(x - barWidth / 2, barY, barWidth, 6);
    const ratio = Math.max(0, Math.min(1, enemy.health / Math.max(1, enemy.maxHealth)));
    ctx.fillStyle = hpColor;
    ctx.fillRect(x - barWidth / 2, barY, Math.round(barWidth * ratio), 6);
    ctx.strokeStyle = enemy.isBoss ? '#ffadad' : 'rgba(255,255,255,0.24)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - barWidth / 2, barY, barWidth, 6);

    ctx.font = `${enemy.isBoss ? 'bold ' : ''}11px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    const textW = ctx.measureText(name).width;
    const labelY = barY - 2;
    ctx.fillRect(x - textW / 2 - 3, labelY - 13, textW + 6, 13);
    ctx.fillStyle = hpColor;
    ctx.fillText(name, x, labelY - 1);
    ctx.restore();
  }

  private drawSummon(ctx: CanvasRenderingContext2D, summon: InterpolatedSummon): void {
    if (summon.type !== 'sphynx_pyramid') return;

    const x = Math.round(summon.currentX);
    const y = Math.round(summon.currentY);
    const now = Date.now();
    const elapsed = Math.max(0, now - summon.createdAtMs);
    const lifeRatio = Math.max(0, Math.min(1, elapsed / Math.max(1, summon.lifeMs)));
    const lifeFade = 1 - lifeRatio;
    const pulse = 0.5 + Math.sin(this.time * 0.006 + x * 0.01) * 0.5;
    const pullRadius = summon.data?.pullRadius ?? 240;
    const missileRadius = summon.data?.missileRadius ?? 180;
    const sandSpin = this.time * 0.0026;
    const local = this.interpolated.get(this.localPlayerId);
    let distanceFade = 1;
    if (local) {
      const dist = Math.hypot(local.currentX - x, local.currentY - y);
      distanceFade = Math.max(0.36, 1 - (dist / Math.max(280, this.visibilityRadius * 1.18)));
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0.08, Math.min(1, summon.visibilityAlpha * distanceFade * (0.45 + lifeFade * 0.55)));

    // Pull/missile telegraph circles
    ctx.strokeStyle = `rgba(255,206,122,${(0.14 + pulse * 0.12).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, pullRadius, 0, Math.PI * 2);
    ctx.stroke();

    for (let ring = 0; ring < 3; ring++) {
      const ringRatio = 0.36 + ring * 0.2;
      const radius = pullRadius * ringRatio;
      const drift = sandSpin * (1.4 + ring * 0.22);
      ctx.save();
      ctx.strokeStyle = `rgba(234,196,118,${(0.12 + (1 - ringRatio) * 0.14 + pulse * 0.06).toFixed(3)})`;
      ctx.lineWidth = 7 - ring * 1.4;
      ctx.setLineDash([10 + ring * 4, 14 + ring * 3]);
      ctx.lineDashOffset = -this.time * (0.08 + ring * 0.03);
      ctx.beginPath();
      for (let step = 0; step <= 42; step++) {
        const t = step / 42;
        const angle = drift + t * Math.PI * 2;
        const inward = Math.sin(angle * 3.2 + ring * 1.1) * (8 + ring * 3);
        const px = x + Math.cos(angle) * (radius + inward);
        const py = y + Math.sin(angle) * (radius * 0.68 + inward * 0.4);
        if (step === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < 18; i++) {
      const angle = sandSpin * (1.8 + (i % 3) * 0.2) + i * 0.35;
      const pullRatio = ((sandSpin * 34 + i * 11) % 100) / 100;
      const radius = missileRadius - (missileRadius - 24) * pullRatio;
      const px = x + Math.cos(angle) * radius;
      const py = y + Math.sin(angle) * radius * 0.72;
      const dustSize = 2 + (1 - pullRatio) * 2.2;
      ctx.fillStyle = `rgba(244,212,144,${(0.08 + (1 - pullRatio) * 0.22).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(px, py, dustSize, dustSize * 0.68, angle, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.setLineDash([8, 10]);
    ctx.strokeStyle = `rgba(255,166,88,${(0.26 + pulse * 0.2).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, missileRadius + Math.sin(this.time * 0.008) * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Pyramid body
    const h = 36;
    const w = 28;
    ctx.fillStyle = '#5a3c1c';
    ctx.strokeStyle = '#e7bf77';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - h);
    ctx.lineTo(x - w, y + h * 0.12);
    ctx.lineTo(x + w, y + h * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,220,138,0.34)';
    ctx.beginPath();
    ctx.moveTo(x, y - h + 5);
    ctx.lineTo(x - w * 0.4, y + h * 0.02);
    ctx.lineTo(x + w * 0.4, y + h * 0.02);
    ctx.closePath();
    ctx.fill();

    // Arcane core pulse
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = `rgba(255,230,160,${(0.34 + pulse * 0.38).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y - h * 0.36, 6 + pulse * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Ground shadow and label
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(x, y + h * 0.2, 22, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(0,0,0,0.56)';
    const label = 'PYRAMID';
    const textW = ctx.measureText(label).width;
    ctx.fillRect(x - textW / 2 - 3, y - h - 16, textW + 6, 12);
    ctx.fillStyle = '#ffd992';
    ctx.fillText(label, x, y - h - 6);

    ctx.restore();
  }

  private drawDamageBursts(ctx: CanvasRenderingContext2D): void {
    if (this.damageBursts.length === 0) return;

    const now = performance.now();
    const alive: DamageBurst[] = [];

    for (const burst of this.damageBursts) {
      const age = now - burst.createdAtMs;
      if (age >= burst.lifeMs) continue;
      alive.push(burst);

      const t = Math.max(0, Math.min(1, age / burst.lifeMs));
      const rise = 8 + t * 24;
      const jitter = Math.sin((burst.id % 9) + t * Math.PI * 3) * (1 - t) * 2.4;
      const alpha = Math.max(0, 1 - t);
      const scale = 1 + (1 - t) * 0.22;

      const x = burst.x + jitter;
      const y = burst.y - rise;
      const text = `${Math.max(1, Math.round(burst.amount))}`;
      const fill = burst.source === 'enemy' ? '#ffe3a6' : '#ff9ca7';
      const stroke = burst.source === 'enemy' ? 'rgba(70,36,6,0.92)' : 'rgba(68,8,18,0.9)';

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = burst.source === 'enemy' ? 'rgba(255,204,122,0.78)' : 'rgba(255,122,138,0.72)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(burst.x, burst.y - 2, 8 + t * 18, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font = `bold ${Math.round(13 * scale)}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = stroke;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = fill;
      ctx.fillText(text, x, y);
      ctx.restore();
    }

    this.damageBursts = alive;
  }

  private drawPetrifyOverlay(ctx: CanvasRenderingContext2D, width: number, height: number, pulse: number): void {
    const w = Math.max(18, width);
    const h = Math.max(24, height);

    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(166,173,181,${(0.38 + pulse * 0.16).toFixed(3)})`;
    ctx.fillRect(-w * 0.5, -h * 0.76, w, h);

    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = `rgba(220,226,232,${(0.52 + pulse * 0.2).toFixed(3)})`;
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 4; i++) {
      const x = -w * 0.27 + i * w * 0.18 + Math.sin(this.time * 0.002 + i * 1.3) * 1.8;
      ctx.beginPath();
      ctx.moveTo(x, -h * 0.55);
      ctx.lineTo(x + Math.sin(this.time * 0.003 + i * 0.7) * 4, -h * 0.16);
      ctx.lineTo(x - Math.cos(this.time * 0.003 + i * 0.6) * 3, h * 0.08);
      ctx.stroke();
    }

    ctx.globalAlpha = 0.22 + pulse * 0.2;
    ctx.fillStyle = 'rgba(140,148,156,0.9)';
    ctx.beginPath();
    ctx.ellipse(0, 13, w * 0.34, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    interp: InterpolatedPlayer,
    isLocal: boolean
  ): void {
    const x = interp.currentX;
    const y = interp.currentY;
    const colors = SPRITE_COLORS[interp.colorIdx ?? (interp.spriteVariant % SPRITE_COLORS.length)];
    const design = interp.isGhost ? 'ghost' : interp.design || GameRenderer.DESIGNS[0];
    const isRoleAnimated = design === 'bat' || design === 'cat' || design === 'vampire' || design === 'zombie' || design === 'medusa' || design === 'sphynx';
    const actionFacing = (interp.action === 'attack' || interp.action === 'special' || interp.action === 'ultimate')
      ? (interp.aimAngle ?? interp.facingAngle)
      : interp.facingAngle;
    const facingAngle = actionFacing || 0;
    const horizontalFacingSign = interp.horizontalFacingSign >= 0 ? -1 : 1;
    const spriteFacingAngle = horizontalFacingSign < 0 ? Math.PI - facingAngle : facingAngle;
    const healBurstStrength = Math.max(0, Math.min(1, interp.healBurstRemainingMs / 900));
    const castProgress = (interp.castObservedLocalStartedAtMs !== null && interp.castDurationMs > 0)
      ? Math.max(0, Math.min(1, (this.time - interp.castObservedLocalStartedAtMs) / interp.castDurationMs))
      : 0;
    const attackProgress = interp.action === 'attack'
      ? (interp.castDurationMs > 0 ? castProgress : Math.max(0, Math.min(1, (interp.animFrame % ATTACK_FRAMES) / Math.max(1, ATTACK_FRAMES - 1))))
      : 0;

    ctx.save();
    ctx.globalAlpha = Math.max(0.08, Math.min(1, interp.visibilityAlpha)) * (interp.isGhost ? 0.5 : 1);
    ctx.translate(x, y);

    if (healBurstStrength > 0.01) {
      const pulse = 0.5 + Math.sin(this.time * 0.022 + interp.spriteVariant * 0.8) * 0.5;
      const orbitSpin = this.time * 0.0042 + interp.spriteVariant * 0.9;
      ctx.save();
      ctx.globalAlpha = 0.24 + healBurstStrength * 0.42;
      ctx.fillStyle = 'rgba(96,255,184,0.3)';
      ctx.beginPath();
      ctx.ellipse(0, 6, 20 + pulse * 8, 9 + pulse * 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(182,255,222,0.92)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, -4, 22 + (1 - healBurstStrength) * 11 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.16 + healBurstStrength * 0.34;
      ctx.strokeStyle = 'rgba(110,255,208,0.84)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, -4, 30 + pulse * 5, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 3; i++) {
        const ang = orbitSpin + (Math.PI * 2 * i) / 3;
        const orbRadius = 12 + pulse * 4;
        const px = Math.cos(ang) * orbRadius;
        const py = -8 + Math.sin(ang) * (9 + pulse * 3);
        const crossSize = 4 + healBurstStrength * 2.4;
        ctx.globalAlpha = 0.3 + healBurstStrength * 0.46;
        ctx.strokeStyle = 'rgba(226,255,242,0.96)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px - crossSize, py);
        ctx.lineTo(px + crossSize, py);
        ctx.moveTo(px, py - crossSize);
        ctx.lineTo(px, py + crossSize);
        ctx.stroke();
      }

      for (let i = 0; i < 8; i++) {
        const ang = (Math.PI * 2 * i) / 8 + this.time * 0.004;
        const radius = 10 + pulse * 5 + (i % 2) * 4;
        const sparkX = Math.cos(ang) * radius;
        const sparkY = -8 + Math.sin(ang) * (12 + pulse * 4);
        ctx.fillStyle = 'rgba(210,255,236,0.92)';
        ctx.beginPath();
        ctx.ellipse(sparkX, sparkY, 2.1, 1.3, ang, 0, Math.PI * 2);
        ctx.fill();
      }

      for (let i = 0; i < 10; i++) {
        const rise = ((this.time * 0.0018) + i * 0.11 + interp.spriteVariant * 0.07) % 1;
        const side = Math.sin(rise * Math.PI * 2 + i * 0.8) * (6 + (i % 3) * 2);
        const moteY = 10 - rise * 34;
        const moteR = 1.6 + (1 - rise) * 2.2;
        ctx.globalAlpha = (0.14 + healBurstStrength * 0.4) * (1 - rise * 0.72);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(110,255,196,0.94)' : 'rgba(226,255,242,0.92)';
        ctx.beginPath();
        ctx.ellipse(side, moteY, moteR, moteR * 0.72, rise * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Action effects
    if (interp.action === 'attack') {
      if (!isRoleAnimated) {
        ctx.save();
        ctx.rotate(facingAngle);
        ctx.shadowColor = '#ff2244';
        ctx.shadowBlur = 22;
        const swingAngle = attackProgress * Math.PI;
        ctx.strokeStyle = '#ff2244';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 28, -Math.PI / 4, -Math.PI / 4 + swingAngle);
        ctx.stroke();
        ctx.restore();
      }
    } else if (interp.action === 'dodge') {
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(interp.animFrame * Math.PI / 2);
      if (!isRoleAnimated) {
        ctx.shadowColor = '#a0c8ff';
        ctx.shadowBlur = 15;
      }
    } else if (interp.action === 'special' && !isRoleAnimated) {
      const pulse = 0.5 + Math.sin(this.time * 0.02 + interp.spriteVariant * 0.3) * 0.5;
      ctx.globalAlpha = 0.68 + pulse * 0.25;
      ctx.shadowColor = '#ffd873';
      ctx.shadowBlur = 12 + pulse * 10;
      ctx.strokeStyle = 'rgba(255,220,134,0.95)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 24 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (interp.action === 'ultimate' && !isRoleAnimated) {
      const pulse = 0.5 + Math.sin(this.time * 0.024 + interp.spriteVariant * 0.5) * 0.5;
      ctx.globalAlpha = 0.64 + pulse * 0.28;
      ctx.shadowColor = '#ff827f';
      ctx.shadowBlur = 14 + pulse * 10;
      ctx.strokeStyle = 'rgba(255,133,126,0.92)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 29 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    const bobOffset = Math.sin((this.time * 0.001) + (interp.spriteVariant * 0.45)) * 2;

    // Compute tilt based on movement direction so the creep leans into movement.
    const dx = interp.targetX - interp.currentX;
    const dy = interp.targetY - interp.currentY;
    const moveMag = Math.sqrt(dx * dx + dy * dy);
    let tilt = 0;
    if (moveMag > 0.25) {
      const verticalRatio = Math.abs(dy) / Math.max(0.001, moveMag);
      tilt = horizontalFacingSign * verticalRatio * 0.12;
    }

    ctx.save();
    ctx.scale(horizontalFacingSign, 1);
    if (isLocal) ctx.scale(SPRITE_SCALE, SPRITE_SCALE);
    if (tilt !== 0) ctx.rotate(tilt);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(0, 14, 12, 4, 0, 0, Math.PI * 2); ctx.fill();

    const spriteAnim: SpriteAnimationState = {
      action: interp.action,
      animFrame: interp.animFrame,
      facingAngle: spriteFacingAngle,
      castProgress,
      castTargetOffsetX: typeof interp.castTargetX === 'number' ? (interp.castTargetX - x) * horizontalFacingSign : undefined,
      castTargetOffsetY: typeof interp.castTargetY === 'number' ? (interp.castTargetY - y) : undefined,
      catRageActive: interp.isCatRaging,
      catRageRemainingMs: interp.catRageRemainingMs,
      sphynxArmorActive: interp.isSphynxArmored,
      sphynxArmorRemainingMs: interp.sphynxArmorRemainingMs,
      medusaStrikeBurstActive: interp.medusaSpecialBurstUntilMs > this.time,
      medusaStrikeBurstStrength: Math.max(0, Math.min(1, (interp.medusaSpecialBurstUntilMs - this.time) / 520)),
    };

    switch (design) {
      case 'ghost': this.drawGhost(ctx, bobOffset, colors, isLocal); break;
      case 'bat': this.drawBat(ctx, bobOffset, colors, isLocal, interp.spriteVariant, spriteAnim); break;
      case 'cat': this.drawCat(ctx, bobOffset, colors, isLocal, interp.spriteVariant, spriteAnim); break;
      case 'vampire': this.drawVampire(ctx, bobOffset, colors, isLocal, interp.spriteVariant, spriteAnim); break;
      case 'zombie': this.drawZombie(ctx, bobOffset, colors, isLocal, interp.spriteVariant, spriteAnim); break;
      case 'medusa': this.drawMedusa(ctx, bobOffset, colors, isLocal, interp.spriteVariant, spriteAnim); break;
      case 'sphynx': this.drawSphynx(ctx, bobOffset, colors, isLocal, interp.spriteVariant, spriteAnim); break;
      default: this.drawGhost(ctx, bobOffset, colors, isLocal);
    }

    if (interp.isPetrified) {
      const pulse = 0.5 + Math.sin(this.time * 0.01 + interp.spriteVariant * 0.4) * 0.5;
      this.drawPetrifyOverlay(ctx, 46, 76, pulse);
    }

    ctx.restore();

    if (isLocal) {
      ctx.strokeStyle = '#ff6eb4'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(0, bobOffset, 24, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }

    ctx.restore();

    if (interp.immunityRemainingMs > 0) this.DrawImmunity(ctx, x, y, interp.immunityRemainingMs);
    if (!interp.isGhost) this.drawHealthBar(ctx, x, y - 46, interp.health, interp.maxHealth, isLocal);

    // Nickname label
    const healthColor = this.getHealthColor(interp.health, interp.maxHealth);
    ctx.save(); ctx.font = `${isLocal ? 'bold ' : ''}11px monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    const labelY = y - 50; const textWidth = ctx.measureText(interp.nickname).width;
    ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(x - textWidth / 2 - 3, labelY - 14, textWidth + 6, 14);
    ctx.fillStyle = healthColor;
    ctx.fillText(interp.nickname, x, labelY);
    ctx.restore();
  }

  // Blinks during the last second as a warning.
  private DrawImmunity(ctx: CanvasRenderingContext2D, x: number, y: number, remainingMs: number): void {
    const isEnding = remainingMs < 1000;
    ctx.save();
    ctx.globalAlpha = isEnding ? 0.55 + 0.45 * Math.sin(this.time * 0.025) : 1;
    ctx.fillStyle = 'rgba(150, 215, 255, 0.16)';
    ctx.strokeStyle = 'rgba(190, 232, 255, 0.95)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private getHealthColor(health: number, maxHealth: number): string {
    const safeMax = Math.max(1, maxHealth);
    const ratio = Math.max(0, Math.min(1, health / safeMax));
    if (ratio < 0.3) return '#ff6161';
    if (ratio < 0.55) return '#e6cf5f';
    return '#6de66d';
  }

  private drawHealthBar(ctx: CanvasRenderingContext2D, x: number, y: number, health: number, maxHealth: number, isLocal: boolean): void {
    const width = 44;
    const height = 6;
    const safeMax = Math.max(1, maxHealth);
    const ratio = Math.max(0, Math.min(1, health / safeMax));

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - width / 2 - 1, y - 1, width + 2, height + 2);

    ctx.fillStyle = 'rgba(80,18,24,0.9)';
    ctx.fillRect(x - width / 2, y, width, height);

    const fillColor = this.getHealthColor(health, maxHealth);
    ctx.fillStyle = fillColor;
    ctx.fillRect(x - width / 2, y, Math.round(width * ratio), height);

    ctx.strokeStyle = isLocal ? '#ff8fbd' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - width / 2, y, width, height);
    ctx.restore();
  }

  private drawVisibilityFog(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    vw: number,
    vh: number
  ): void {
    const local = this.interpolated.get(this.localPlayerId);
    if (!local) return;

    const centerX = local.currentX;
    const centerY = local.currentY;
    const t = this.time * 0.001;
    // Keep the visible area close to most of the viewport while still preserving a fog edge.
    const viewportTargetRadius = Math.hypot(vw, vh) * 0.47;
    const baseRadius = Math.max(this.visibilityRadius, viewportTargetRadius);
    const pulse = 1 + Math.sin(t * 0.9) * 0.035;
    const radius = baseRadius * pulse;
    const fogCenterX = centerX + Math.sin(t * 0.42 + centerY * 0.0018) * 18;
    const fogCenterY = centerY + Math.cos(t * 0.37 + centerX * 0.0015) * 14;
    const clearRadius = Math.max(180, radius * 0.74);
    const transitionStart = Math.max(clearRadius + 10, radius * 0.9);
    const edge = this.fogStyle;
    const fogGradient = ctx.createRadialGradient(fogCenterX, fogCenterY, clearRadius, fogCenterX, fogCenterY, radius);
    fogGradient.addColorStop(0, `rgba(${edge.edgeColor},0)`);
    fogGradient.addColorStop(Math.min(0.96, transitionStart / radius), `rgba(${edge.edgeColor},${(edge.edgeAlpha * 0.35).toFixed(3)})`);
    fogGradient.addColorStop(1, `rgba(${edge.edgeColor},${edge.edgeAlpha.toFixed(3)})`);

    // Subtle center tint boosts clarity perception and reinforces map mood.
    const clarityGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, clearRadius);
    const clarityAlpha = edge.clarityAlpha + 0.018 + (Math.sin(t * 1.25) * 0.007);
    clarityGradient.addColorStop(0, `rgba(${edge.clarityTint},${Math.max(0, clarityAlpha).toFixed(3)})`);
    clarityGradient.addColorStop(1, `rgba(${edge.clarityTint},0)`);

    // Gentle moving veil to give the fog body and motion without reducing gameplay readability.
    const veilShift = (t * 26) % (vw + vh);
    const veilGradient = ctx.createLinearGradient(camX - vh + veilShift, camY, camX + veilShift, camY + vh);
    veilGradient.addColorStop(0, `rgba(${edge.edgeColor},0)`);
    veilGradient.addColorStop(0.5, `rgba(${edge.edgeColor},${(edge.edgeAlpha * 0.08).toFixed(3)})`);
    veilGradient.addColorStop(1, `rgba(${edge.edgeColor},0)`);

    ctx.save();
    ctx.fillStyle = fogGradient;
    ctx.fillRect(camX, camY, vw, vh);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = veilGradient;
    ctx.fillRect(camX, camY, vw, vh);
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = clarityGradient;
    ctx.fillRect(camX, camY, vw, vh);
    ctx.restore();
  }

  // --- Chat bubble helpers ---
  showChatBubble(playerId: string, text: string): void {
    const start = performance.now();
    const duration = this.calcBubbleDuration(text);
    const lines = this.wrapText(this.ctx, text, 240);
    this.chatBubbles.set(playerId, { text, start, duration, lines });
  }

  private calcBubbleDuration(text: string): number {
    const min = 5000;
    const max = 10000;
    const maxLenForMax = 120;
    const t = Math.min(1, text.length / maxLenForMax);
    return Math.round(min + (max - min) * t);
  }

  private wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    ctx.font = '12px monospace';
    const words = text.split(' ');
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (ctx.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  private drawRoundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

}
