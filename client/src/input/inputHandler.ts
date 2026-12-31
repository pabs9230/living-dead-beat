import { GameClient } from '../network/gameClient';
import {
  WORLD_WIDTH,
  WORLD_HEIGHT,
  type Obstacle,
  ResolveDash,
  ResolveMove,
  getMoveUnitsPerSecond,
} from '../../../shared/src/world';
import { CREEP_KITS } from '../../../shared/src/combat';
import { type Player } from '../../../shared/src/types';
import { type AimVector, type TouchSlot } from '../ui/touchControls';

type Point = { x: number; y: number };

const SEND_RATE = 20; // Send position updates every 20ms
const MOVE_KEY_CODES = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS']);
const DASH_DIRECTION_BLEND = 0.2;
const DASH_AIM_DISTANCE = 240;
const AUTHORITATIVE_SNAP_DISTANCE = 240;
const MOBILE_AIM_THRESHOLD = 0.25;
const AUTO_AIM_RANGE = 460;
// How long a predicted dash waits for the server before it is undone.
const DASH_CONFIRM_MS = 600;
// The client is always a bit ahead of the snapshots; only a longer lead is a real difference.
const MAX_LEAD_MS = 600;
const SETTLE_MS = 400;
const DRIFT_CORRECTION = 0.25;

function IsTyping(event: KeyboardEvent): boolean {
  const tag = (event.target as HTMLElement).tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA';
}

function Normalize(x: number, y: number): Point {
  const length = Math.hypot(x, y);
  return length <= 0.001 ? { x: 0, y: 0 } : { x: x / length, y: y / length };
}

export class InputHandler {
  private pressedCodes = new Set<string>();
  private playerX = 800;
  private playerY = 600;
  private lastSendTime = 0;
  private obstacles: Obstacle[] = [];
  private targets: Point[] = [];
  private pointerCanvasX = 0;
  private pointerCanvasY = 0;
  private hasPointerPosition = false;
  private mobileMove: Point = { x: 0, y: 0 };
  private lastMobileDirection: Point = { x: 1, y: 0 };
  private ultimateHoldActive = false;
  private inputEnabled = true;
  private player: Player | null = null;
  private moveSpeedStat = 20;
  private lastFrameTime = 0;
  private lastMoveTime = 0;
  private movementLocked = false;
  private moveEpoch = -1;
  private lastSentX = 0;
  private lastSentY = 0;
  private pendingDash: (Point & { expiresAt: number }) | null = null;

  constructor(
    private readonly client: GameClient,
    canvas: HTMLCanvasElement,
    private readonly screenToWorld: (cx: number, cy: number) => Point
  ) {
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (!this.inputEnabled) return;
      if (IsTyping(e)) return;
      if (!MOVE_KEY_CODES.has(e.code)) return;
      e.preventDefault();
      this.pressedCodes.add(e.code);
    });

    window.addEventListener('keyup', (e: KeyboardEvent) => {
      if (!this.inputEnabled) return;
      if (MOVE_KEY_CODES.has(e.code)) {
        e.preventDefault();
        this.pressedCodes.delete(e.code);
        return;
      }

      // Space would otherwise press whichever HUD button was clicked last.
      if (e.code === 'Space' && !IsTyping(e)) e.preventDefault();
      if (e.code === 'KeyE') {
        e.preventDefault();
        this.stopUltimateHold();
      }
    });

    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (!this.inputEnabled) return;
      if (IsTyping(e)) return;
      if (e.code === 'Space') e.preventDefault();
      if (e.repeat) return;

      if (e.code === 'Space') {
        this.DashWithKeyboard();
      } else if (e.code === 'KeyQ') {
        e.preventDefault();
        this.castAbility('special', this.GetDesktopAim());
      } else if (e.code === 'KeyE') {
        e.preventDefault();
        this.startUltimateHold(this.GetDesktopAim());
      }
    });

    window.addEventListener('blur', () => {
      this.pressedCodes.clear();
      this.stopUltimateHold();
    });

    // Touches belong to TouchControls.
    const TrackMouse = (e: PointerEvent): boolean => {
      if (!this.inputEnabled || e.pointerType !== 'mouse') return false;
      const rect = canvas.getBoundingClientRect();
      this.hasPointerPosition = true;
      this.pointerCanvasX = e.clientX - rect.left;
      this.pointerCanvasY = e.clientY - rect.top;
      return true;
    };
    canvas.addEventListener('pointermove', TrackMouse);
    canvas.addEventListener('pointerdown', (e: PointerEvent) => {
      if (!TrackMouse(e)) return;
      canvas.setPointerCapture(e.pointerId);
      this.HandleMouseButton(e.button);
    });

    // Prevent context menu on right-click inside canvas
    canvas.addEventListener('contextmenu', (e: Event) => {
      e.preventDefault();
    });

    this.update();
  }

  getPosition(): Point {
    return { x: this.playerX, y: this.playerY };
  }

  SyncWithServer(player: Player): void {
    this.player = player;
    this.moveSpeedStat = player.statSpeed;
    this.movementLocked = player.movementLocked;

    const displaced = player.moveEpoch !== this.moveEpoch;
    this.moveEpoch = player.moveEpoch;
    const dash = this.pendingDash;
    if (dash && !displaced && performance.now() < dash.expiresAt) return;
    this.pendingDash = null;

    if (dash && displaced) {
      // Keep what was walked since the dash, starting from the landing point of the server.
      const walked = { x: player.x + this.playerX - dash.x, y: player.y + this.playerY - dash.y };
      this.MoveTo(ResolveMove(player, walked, this.GetBlockers()));
      this.MarkAsSent(player);
      return;
    }

    const drift = Math.hypot(player.x - this.playerX, player.y - this.playerY);
    if (dash || displaced || this.movementLocked || drift >= AUTHORITATIVE_SNAP_DISTANCE) {
      this.MoveTo(player);
      this.MarkAsSent(player);
      return;
    }

    const hasSettled = performance.now() - this.lastMoveTime > SETTLE_MS;
    const allowedDrift = hasSettled ? 1 : getMoveUnitsPerSecond(this.moveSpeedStat) * MAX_LEAD_MS / 1000;
    if (drift > allowedDrift) {
      this.MoveTo({
        x: this.playerX + (player.x - this.playerX) * DRIFT_CORRECTION,
        y: this.playerY + (player.y - this.playerY) * DRIFT_CORRECTION,
      });
    }
  }

  updateObstacles(obstacles: Obstacle[]): void {
    this.obstacles = obstacles;
  }

  UpdateTargets(targets: Point[]): void {
    this.targets = targets;
  }

  setMobileMoveVector({ x, y, magnitude }: AimVector): void {
    this.mobileMove = this.inputEnabled ? { x: x * magnitude, y: y * magnitude } : { x: 0, y: 0 };
    if (this.inputEnabled && magnitude > 0) this.lastMobileDirection = { x, y };
  }

  AttackNearest(): void {
    this.sendBasicAttack(this.GetAutoAim());
  }

  DashTowards(direction: Point): void {
    this.SendDash({
      x: this.playerX + direction.x * DASH_AIM_DISTANCE,
      y: this.playerY + direction.y * DASH_AIM_DISTANCE,
    });
  }

  CastWithTouch(slot: TouchSlot, drag: AimVector): void {
    const reach = drag.magnitude * DASH_AIM_DISTANCE;
    this.castAbility(slot, drag.magnitude >= MOBILE_AIM_THRESHOLD
      ? { x: this.playerX + drag.x * reach, y: this.playerY + drag.y * reach }
      : this.GetAutoAim());
  }

  HoldUltimate(isHolding: boolean): void {
    if (isHolding) this.startUltimateHold(this.GetAutoAim());
    else this.stopUltimateHold();
  }

  setInputEnabled(enabled: boolean): void {
    if (this.inputEnabled === enabled) return;
    this.inputEnabled = enabled;
    if (!enabled) {
      this.pressedCodes.clear();
      this.mobileMove = { x: 0, y: 0 };
      this.stopUltimateHold();
    }
  }

  // Ghosts only look around.
  private CanAct(): boolean {
    return this.inputEnabled && !this.player?.isDead;
  }

  private GetBlockers(): Obstacle[] {
    return this.player?.isDead ? [] : this.obstacles;
  }

  private MoveTo({ x, y }: Point): void {
    this.playerX = x;
    this.playerY = y;
  }

  private MarkAsSent({ x, y }: Point): void {
    this.lastSentX = x;
    this.lastSentY = y;
  }

  private getCursorWorldPoint(): Point | undefined {
    return this.hasPointerPosition ? this.screenToWorld(this.pointerCanvasX, this.pointerCanvasY) : undefined;
  }

  private GetDesktopAim(): Point | undefined {
    const cursor = this.getCursorWorldPoint();
    if (cursor) return cursor;
    const direction = this.getKeyboardDirection();
    if (direction.x === 0 && direction.y === 0) return undefined;
    return { x: this.playerX + direction.x * DASH_AIM_DISTANCE, y: this.playerY + direction.y * DASH_AIM_DISTANCE };
  }

  // The nearest enemy, or straight ahead when there is none around.
  private GetAutoAim(): Point {
    let nearest: Point | null = null;
    let nearestDistance = AUTO_AIM_RANGE;
    for (const target of this.targets) {
      const distance = Math.hypot(target.x - this.playerX, target.y - this.playerY);
      if (distance >= nearestDistance) continue;
      nearest = target;
      nearestDistance = distance;
    }
    return nearest ?? {
      x: this.playerX + this.lastMobileDirection.x * DASH_AIM_DISTANCE,
      y: this.playerY + this.lastMobileDirection.y * DASH_AIM_DISTANCE,
    };
  }

  private castAbility(slot: TouchSlot, aim?: Point): void {
    if (!this.CanAct()) return;
    this.client.sendAbilityCast(slot, aim && Math.round(aim.x), aim && Math.round(aim.y));
  }

  private startUltimateHold(aim?: Point): void {
    if (!this.CanAct() || this.ultimateHoldActive) return;
    this.ultimateHoldActive = true;
    this.client.sendAbilityHold('ultimate', true, aim && Math.round(aim.x), aim && Math.round(aim.y));
  }

  private stopUltimateHold(): void {
    if (!this.ultimateHoldActive) return;
    this.ultimateHoldActive = false;
    this.client.sendAbilityHold('ultimate', false);
  }

  private sendBasicAttack(aim?: Point): void {
    if (!this.CanAct()) return;
    this.client.sendAttack(aim && Math.round(aim.x), aim && Math.round(aim.y));
  }

  private HandleMouseButton(button: number): void {
    if (button === 0) this.sendBasicAttack(this.GetDesktopAim());
    else if (button === 2) this.castAbility('hidden', this.GetDesktopAim());
  }

  private getKeyboardDirection(): Point {
    const left = this.pressedCodes.has('ArrowLeft') || this.pressedCodes.has('KeyA');
    const right = this.pressedCodes.has('ArrowRight') || this.pressedCodes.has('KeyD');
    const up = this.pressedCodes.has('ArrowUp') || this.pressedCodes.has('KeyW');
    const down = this.pressedCodes.has('ArrowDown') || this.pressedCodes.has('KeyS');
    return Normalize((right ? 1 : 0) - (left ? 1 : 0), (down ? 1 : 0) - (up ? 1 : 0));
  }

  // The dash goes to the cursor, bent a little towards the pressed keys.
  private DashWithKeyboard(): void {
    const cursor = this.getCursorWorldPoint();
    const keys = this.getKeyboardDirection();
    const aim = cursor ? Normalize(cursor.x - this.playerX, cursor.y - this.playerY) : { x: 0, y: 0 };
    const isBlended = (aim.x !== 0 || aim.y !== 0) && (keys.x !== 0 || keys.y !== 0);
    const keyWeight = isBlended ? DASH_DIRECTION_BLEND : 1;
    const aimWeight = isBlended ? 1 - DASH_DIRECTION_BLEND : 1;
    const direction = Normalize(aim.x * aimWeight + keys.x * keyWeight, aim.y * aimWeight + keys.y * keyWeight);
    this.DashTowards(direction.x === 0 && direction.y === 0 ? { x: 1, y: 0 } : direction);
  }

  private SendDash(toward: Point): void {
    if (!this.CanAct() || this.pendingDash) return;
    const aim = { x: Math.round(toward.x), y: Math.round(toward.y) };
    // The server has to dash from the same place.
    this.SendPosition();
    this.client.sendDodgeTo(aim.x, aim.y);
    this.PredictDash(aim);
  }

  // shortcut: ignores the enhancements that lengthen the dash, the server's answer adds the difference; send the tuned range if it shows.
  private PredictDash(aim: Point): void {
    const player = this.player;
    // The dash of Medusa starts after a cast, so there is nothing to show yet.
    if (!player || player.design === 'medusa' || this.movementLocked || player.activeCooldowns.dodge) return;
    const { range, crossesObstacles } = CREEP_KITS[player.design].abilities.dodge;
    const landing = ResolveDash(this.getPosition(), aim, range, crossesObstacles ? [] : this.obstacles);
    if (!landing) return;
    this.MoveTo(landing);
    this.pendingDash = { ...landing, expiresAt: performance.now() + DASH_CONFIRM_MS };
  }

  private SendPosition(): void {
    // Until the server confirms the dash it would drop these moves.
    if (this.pendingDash || (this.playerX === this.lastSentX && this.playerY === this.lastSentY)) return;
    this.client.sendMove(this.playerX, this.playerY, this.moveEpoch);
    this.MarkAsSent(this.getPosition());
    this.lastSendTime = Date.now();
  }

  private update(frameTime = performance.now()): void {
    const dtMs = this.lastFrameTime > 0
      ? Math.max(0, Math.min(90, frameTime - this.lastFrameTime))
      : 1000 / 60;
    this.lastFrameTime = frameTime;

    if (this.inputEnabled && !this.movementLocked) {
      const isUsingTouch = this.mobileMove.x !== 0 || this.mobileMove.y !== 0;
      const direction = isUsingTouch ? this.mobileMove : this.getKeyboardDirection();
      if (direction.x !== 0 || direction.y !== 0) {
        const step = getMoveUnitsPerSecond(this.moveSpeedStat) * dtMs / 1000;
        const target = {
          x: Math.max(0, Math.min(WORLD_WIDTH, this.playerX + direction.x * step)),
          y: Math.max(0, Math.min(WORLD_HEIGHT, this.playerY + direction.y * step)),
        };
        this.MoveTo(ResolveMove(this.getPosition(), target, this.GetBlockers()));
        this.lastMoveTime = performance.now();
      }
      // Checked outside the input branch so the final position is sent after stopping.
      if (Date.now() - this.lastSendTime >= SEND_RATE) this.SendPosition();
    }

    requestAnimationFrame((t) => this.update(t));
  }
}
