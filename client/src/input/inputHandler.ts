import { GameClient } from '../network/gameClient';
import {
  WORLD_WIDTH,
  WORLD_HEIGHT,
  type Obstacle,
  ResolveMove,
  getMoveUnitsPerSecond,
} from '../../../shared/src/world';
import { type Player } from '../../../shared/src/types';

const SEND_RATE = 20; // Send position updates every 20ms
const MOVE_KEY_CODES = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS']);
const DASH_DIRECTION_BLEND = 0.2;
const DASH_AIM_DISTANCE = 240;
const AUTHORITATIVE_SNAP_DISTANCE = 240;
const MOBILE_AIM_THRESHOLD = 0.14;

function IsTyping(event: KeyboardEvent): boolean {
  const tag = (event.target as HTMLElement).tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA';
}

export class InputHandler {
  private pressedCodes = new Set<string>();
  private playerX = 800;
  private playerY = 600;
  private client: GameClient;
  private lastSendTime = 0;
  private obstacles: Obstacle[] = [];
  // optional function to convert canvas coords to world coords
  private screenToWorld?: (cx: number, cy: number) => { x: number; y: number };
  private pointerDown = false;
  private pointerId: number | null = null;
  private pointerType: string | null = null;
  private pointerCanvasX = 0;
  private pointerCanvasY = 0;
  private hasPointerPosition = false;
  private pointerDownTime = 0;
  private pointerMoved = false;
  private mobileControlsEnabled = false;
  private mobileMoveX = 0;
  private mobileMoveY = 0;
  private lastMobileDirection = { x: 1, y: 0 };
  private ultimateHoldActive = false;
  private inputEnabled = true;
  private moveSpeedStat = 20;
  private lastFrameTime = 0;
  private movementLocked = false;
  private moveEpoch = -1;
  private lastSentX = 0;
  private lastSentY = 0;

  private getCursorWorldPoint(): { x: number; y: number } | undefined {
    if (this.screenToWorld && this.hasPointerPosition) {
      return this.screenToWorld(this.pointerCanvasX, this.pointerCanvasY);
    }
    return undefined;
  }

  private getAbilityAimPoint(preferredDirection?: { x: number; y: number }): { x: number; y: number } | undefined {
    if (preferredDirection) {
      const mag = Math.hypot(preferredDirection.x, preferredDirection.y);
      if (mag > 0.001) {
        return {
          x: this.playerX + (preferredDirection.x / mag) * DASH_AIM_DISTANCE,
          y: this.playerY + (preferredDirection.y / mag) * DASH_AIM_DISTANCE,
        };
      }
    }

    const cursor = this.getCursorWorldPoint();
    if (cursor) return cursor;

    const dashDir = this.getDashBiasDirection();
    if (Math.hypot(dashDir.x, dashDir.y) > 0.001) {
      return {
        x: this.playerX + dashDir.x * DASH_AIM_DISTANCE,
        y: this.playerY + dashDir.y * DASH_AIM_DISTANCE,
      };
    }

    return undefined;
  }

  private castAbility(slot: 'hidden' | 'special' | 'ultimate', preferredDirection?: { x: number; y: number }): void {
    if (!this.inputEnabled) return;
    const aim = this.getAbilityAimPoint(preferredDirection);
    if (aim) {
      this.client.sendAbilityCast(slot, Math.round(aim.x), Math.round(aim.y));
      return;
    }
    this.client.sendAbilityCast(slot);
  }

  private startUltimateHold(preferredDirection?: { x: number; y: number }): void {
    if (!this.inputEnabled) return;
    if (this.ultimateHoldActive) return;
    this.ultimateHoldActive = true;
    const aim = this.getAbilityAimPoint(preferredDirection);
    if (aim) {
      this.client.sendAbilityHold('ultimate', true, Math.round(aim.x), Math.round(aim.y));
      return;
    }
    this.client.sendAbilityHold('ultimate', true);
  }

  private stopUltimateHold(): void {
    if (!this.ultimateHoldActive) return;
    this.ultimateHoldActive = false;
    this.client.sendAbilityHold('ultimate', false);
  }

  private sendBasicAttack(targetWorld?: { x: number; y: number }, preferredDirection?: { x: number; y: number }): void {
    if (!this.inputEnabled) return;
    const preferred = this.getAbilityAimPoint(preferredDirection);
    if (preferred) {
      this.client.sendAttack(Math.round(preferred.x), Math.round(preferred.y));
      return;
    }

    const cursor = targetWorld ?? this.getCursorWorldPoint();
    if (cursor) {
      this.client.sendAttack(Math.round(cursor.x), Math.round(cursor.y));
      return;
    }

    const dir = this.getDashBiasDirection();
    if (Math.hypot(dir.x, dir.y) > 0.001) {
      this.client.sendAttack(
        Math.round(this.playerX + dir.x * DASH_AIM_DISTANCE),
        Math.round(this.playerY + dir.y * DASH_AIM_DISTANCE)
      );
      return;
    }

    this.client.sendAttack();
  }

  private HandleMouseButton(button: number): void {
    if (button === 0) this.sendBasicAttack();
    else if (button === 2) this.castAbility('hidden');
  }

  private getKeyboardDirection(): { x: number; y: number } {
    const left = this.pressedCodes.has('ArrowLeft') || this.pressedCodes.has('KeyA');
    const right = this.pressedCodes.has('ArrowRight') || this.pressedCodes.has('KeyD');
    const up = this.pressedCodes.has('ArrowUp') || this.pressedCodes.has('KeyW');
    const down = this.pressedCodes.has('ArrowDown') || this.pressedCodes.has('KeyS');

    let x = (right ? 1 : 0) - (left ? 1 : 0);
    let y = (down ? 1 : 0) - (up ? 1 : 0);

    if (x !== 0 && y !== 0) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }

    return { x, y };
  }

  private getDashBiasDirection(): { x: number; y: number } {
    let x = 0;
    let y = 0;

    const keyboard = this.getKeyboardDirection();
    x += keyboard.x;
    y += keyboard.y;

    if (this.pointerDown && this.pointerMoved && this.screenToWorld) {
      const world = this.screenToWorld(this.pointerCanvasX, this.pointerCanvasY);
      const dirX = world.x - this.playerX;
      const dirY = world.y - this.playerY;
      const mag = Math.hypot(dirX, dirY);
      if (mag > 0.001) {
        x += dirX / mag;
        y += dirY / mag;
      }
    }

    const totalMag = Math.hypot(x, y);
    if (totalMag <= 0.001) return { x: 0, y: 0 };

    return { x: x / totalMag, y: y / totalMag };
  }

  private sendContextualDodge(targetWorld?: { x: number; y: number }): void {
    if (!this.inputEnabled) return;
    const bias = this.getDashBiasDirection();

    if (targetWorld) {
      let dirX = targetWorld.x - this.playerX;
      let dirY = targetWorld.y - this.playerY;
      const baseMag = Math.hypot(dirX, dirY);

      if (baseMag > 0.001) {
        dirX /= baseMag;
        dirY /= baseMag;
      } else {
        dirX = 0;
        dirY = 0;
      }

      if (bias.x !== 0 || bias.y !== 0) {
        if (baseMag > 0.001) {
          dirX = dirX * (1 - DASH_DIRECTION_BLEND) + bias.x * DASH_DIRECTION_BLEND;
          dirY = dirY * (1 - DASH_DIRECTION_BLEND) + bias.y * DASH_DIRECTION_BLEND;
        } else {
          dirX = bias.x;
          dirY = bias.y;
        }
      }

      const finalMag = Math.hypot(dirX, dirY);
      if (finalMag > 0.001) {
        const aimX = this.playerX + (dirX / finalMag) * DASH_AIM_DISTANCE;
        const aimY = this.playerY + (dirY / finalMag) * DASH_AIM_DISTANCE;
        this.client.sendDodgeTo(Math.round(aimX), Math.round(aimY));
        return;
      }
    } else if (bias.x !== 0 || bias.y !== 0) {
      const aimX = this.playerX + bias.x * DASH_AIM_DISTANCE;
      const aimY = this.playerY + bias.y * DASH_AIM_DISTANCE;
      this.client.sendDodgeTo(Math.round(aimX), Math.round(aimY));
      return;
    }

    this.client.sendDodge();
  }

  private sendDodgeWithDirection(direction: { x: number; y: number }): void {
    if (!this.inputEnabled) return;
    const mag = Math.hypot(direction.x, direction.y);
    if (mag <= 0.001) {
      this.sendContextualDodge();
      return;
    }
    const nx = direction.x / mag;
    const ny = direction.y / mag;
    const aimX = this.playerX + nx * DASH_AIM_DISTANCE;
    const aimY = this.playerY + ny * DASH_AIM_DISTANCE;
    this.client.sendDodgeTo(Math.round(aimX), Math.round(aimY));
  }

  constructor(client: GameClient, canvas: HTMLCanvasElement, screenToWorld?: (cx: number, cy: number) => { x: number; y: number }) {
    this.client = client;
    this.screenToWorld = screenToWorld;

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
        this.sendContextualDodge(this.getCursorWorldPoint());
      } else if (e.code === 'KeyQ') {
        e.preventDefault();
        this.castAbility('special');
      } else if (e.code === 'KeyE') {
        e.preventDefault();
        this.startUltimateHold();
      }
    });

    window.addEventListener('blur', () => {
      this.pressedCodes.clear();
      this.pointerDown = false;
      this.pointerId = null;
      this.pointerMoved = false;
      this.stopUltimateHold();
    });

    // Pointer events (touch / pen) — prefer pointer API when available
    if (typeof window.PointerEvent !== 'undefined') {
      canvas.addEventListener('pointerdown', (e: PointerEvent) => {
        if (!this.inputEnabled) return;
        const rect = canvas.getBoundingClientRect();
        const canvasX = e.clientX - rect.left;
        const canvasY = e.clientY - rect.top;
        this.hasPointerPosition = true;
        this.pointerDown = true;
        this.pointerId = e.pointerId;
        this.pointerType = e.pointerType || 'mouse';
        this.pointerCanvasX = canvasX;
        this.pointerCanvasY = canvasY;
        this.pointerDownTime = Date.now();
        this.pointerMoved = false;
        try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }

        if (e.pointerType === 'mouse') {
          this.HandleMouseButton(e.button);
        }
      });

      canvas.addEventListener('pointermove', (e: PointerEvent) => {
        if (!this.inputEnabled) return;
        const rect = canvas.getBoundingClientRect();
        const canvasX = e.clientX - rect.left;
        const canvasY = e.clientY - rect.top;
        this.hasPointerPosition = true;
        if (this.pointerDown && e.pointerId === this.pointerId) {
          const dx = canvasX - this.pointerCanvasX;
          const dy = canvasY - this.pointerCanvasY;
          if (Math.hypot(dx, dy) >= 6) this.pointerMoved = true;
        }
        this.pointerCanvasX = canvasX;
        this.pointerCanvasY = canvasY;
      });

      const handlePointerUp = (e: PointerEvent) => {
        if (!this.inputEnabled) return;
        if (e.pointerId !== this.pointerId) return;
        try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        const rect = canvas.getBoundingClientRect();
        const canvasX = e.clientX - rect.left;
        const canvasY = e.clientY - rect.top;
        const duration = Date.now() - this.pointerDownTime;
        const pointerType = this.pointerType || e.pointerType || 'mouse';
        this.pointerDown = false;
        this.pointerId = null;
        this.pointerType = null;
        this.hasPointerPosition = true;
        this.pointerCanvasX = canvasX;
        this.pointerCanvasY = canvasY;
        if (pointerType === 'mouse') {
          return;
        }
        // If pointer didn't move significantly, treat as tap / long-press
        if (!this.pointerMoved) {
          if (duration < 350) {
            if (this.screenToWorld) {
              const world = this.screenToWorld(canvasX, canvasY);
              this.sendContextualDodge(world);
            } else {
              this.sendContextualDodge();
            }
          } else {
            if (this.screenToWorld) {
              const world = this.screenToWorld(canvasX, canvasY);
              this.sendBasicAttack(world);
            } else {
              this.sendBasicAttack();
            }
          }
        }
      };

      canvas.addEventListener('pointerup', handlePointerUp);
      canvas.addEventListener('pointercancel', (e: PointerEvent) => {
        if (e.pointerId !== this.pointerId) return;
        try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        this.pointerDown = false;
        this.pointerId = null;
        this.pointerType = null;
        this.pointerMoved = false;
      });
    } else {
      // Fallback for mouse-only environments: left click = attack, right click = hidden ability
      canvas.addEventListener('mousedown', (e: MouseEvent) => {
        if (!this.inputEnabled) return;
        const rect = canvas.getBoundingClientRect();
        const canvasX = e.clientX - rect.left;
        const canvasY = e.clientY - rect.top;
        this.hasPointerPosition = true;
        this.pointerCanvasX = canvasX;
        this.pointerCanvasY = canvasY;
        this.HandleMouseButton(e.button);
      });

      canvas.addEventListener('mousemove', (e: MouseEvent) => {
        if (!this.inputEnabled) return;
        const rect = canvas.getBoundingClientRect();
        this.hasPointerPosition = true;
        this.pointerCanvasX = e.clientX - rect.left;
        this.pointerCanvasY = e.clientY - rect.top;
      });
    }

    // Prevent context menu on right-click inside canvas
    canvas.addEventListener('contextmenu', (e: Event) => {
      e.preventDefault();
    });

    this.update();
  }

  getPosition(): { x: number; y: number } {
    return { x: this.playerX, y: this.playerY };
  }

  SyncWithServer(player: Player): void {
    this.moveSpeedStat = player.statSpeed;
    this.movementLocked = player.movementLocked;

    const displaced = player.moveEpoch !== this.moveEpoch;
    this.moveEpoch = player.moveEpoch;

    const drift = Math.hypot(player.x - this.playerX, player.y - this.playerY);
    if (displaced || this.movementLocked || drift >= AUTHORITATIVE_SNAP_DISTANCE) {
      this.playerX = player.x;
      this.playerY = player.y;
      this.lastSentX = player.x;
      this.lastSentY = player.y;
    }
  }

  updateObstacles(obstacles: Obstacle[]): void {
    this.obstacles = obstacles;
  }

  setMobileControlsEnabled(enabled: boolean): void {
    this.mobileControlsEnabled = enabled;
    if (!enabled) {
      this.mobileMoveX = 0;
      this.mobileMoveY = 0;
    }
  }

  setMobileMoveVector(x: number, y: number, magnitude: number): void {
    if (!this.inputEnabled) {
      this.mobileMoveX = 0;
      this.mobileMoveY = 0;
      return;
    }
    const clamped = Math.max(0, Math.min(1, magnitude));
    const mag = Math.hypot(x, y);
    if (mag <= 0.001 || clamped <= 0.01) {
      this.mobileMoveX = 0;
      this.mobileMoveY = 0;
      return;
    }

    const nx = x / mag;
    const ny = y / mag;
    this.mobileMoveX = nx * clamped;
    this.mobileMoveY = ny * clamped;
    this.lastMobileDirection = { x: nx, y: ny };
  }

  triggerMobileAttack(): void {
    if (!this.inputEnabled) return;
    this.sendBasicAttack({
      x: this.playerX + this.lastMobileDirection.x * DASH_AIM_DISTANCE,
      y: this.playerY + this.lastMobileDirection.y * DASH_AIM_DISTANCE,
    });
  }

  triggerMobileAttackWithDirection(direction: { x: number; y: number; magnitude: number }): void {
    if (!this.inputEnabled) return;
    if (direction.magnitude >= MOBILE_AIM_THRESHOLD) {
      this.sendBasicAttack(undefined, direction);
      return;
    }
    this.triggerMobileAttack();
  }

  triggerMobileDodge(): void {
    if (!this.inputEnabled) return;
    this.sendDodgeWithDirection(this.lastMobileDirection);
  }

  triggerMobileDodgeWithDirection(direction: { x: number; y: number; magnitude: number }): void {
    if (!this.inputEnabled) return;
    if (direction.magnitude >= MOBILE_AIM_THRESHOLD) {
      this.sendDodgeWithDirection(direction);
      return;
    }
    this.triggerMobileDodge();
  }

  TriggerMobileHidden(direction: { x: number; y: number; magnitude: number }): void {
    const aim = direction.magnitude >= MOBILE_AIM_THRESHOLD ? direction : this.lastMobileDirection;
    this.castAbility('hidden', aim);
  }

  triggerMobileSpecial(): void {
    if (!this.inputEnabled) return;
    this.castAbility('special');
  }

  triggerMobileSpecialWithDirection(direction: { x: number; y: number; magnitude: number }): void {
    if (!this.inputEnabled) return;
    if (direction.magnitude >= MOBILE_AIM_THRESHOLD) {
      this.castAbility('special', direction);
      return;
    }
    this.triggerMobileSpecial();
  }

  triggerMobileUltimateCast(): void {
    if (!this.inputEnabled) return;
    this.castAbility('ultimate');
  }

  triggerMobileUltimateCastWithDirection(direction: { x: number; y: number; magnitude: number }): void {
    if (!this.inputEnabled) return;
    if (direction.magnitude >= MOBILE_AIM_THRESHOLD) {
      this.castAbility('ultimate', direction);
      return;
    }
    this.triggerMobileUltimateCast();
  }

  triggerMobileUltimateHold(): void {
    if (!this.inputEnabled) return;
    this.startUltimateHold();
  }

  triggerMobileUltimateHoldWithDirection(direction: { x: number; y: number; magnitude: number }): void {
    if (!this.inputEnabled) return;
    if (direction.magnitude >= MOBILE_AIM_THRESHOLD) {
      this.startUltimateHold(direction);
      return;
    }
    this.triggerMobileUltimateHold();
  }

  triggerMobileUltimateRelease(): void {
    this.stopUltimateHold();
  }

  setInputEnabled(enabled: boolean): void {
    if (this.inputEnabled === enabled) return;
    this.inputEnabled = enabled;
    if (!enabled) {
      this.pressedCodes.clear();
      this.pointerDown = false;
      this.pointerId = null;
      this.pointerType = null;
      this.pointerMoved = false;
      this.mobileMoveX = 0;
      this.mobileMoveY = 0;
      this.stopUltimateHold();
    }
  }

  private update(frameTime = performance.now()): void {
    const dtMs = this.lastFrameTime > 0
      ? Math.max(0, Math.min(90, frameTime - this.lastFrameTime))
      : 1000 / 60;
    this.lastFrameTime = frameTime;

    if (!this.inputEnabled || this.movementLocked) {
      requestAnimationFrame((t) => this.update(t));
      return;
    }

    const moveStep = getMoveUnitsPerSecond(this.moveSpeedStat) * dtMs / 1000;

    let dx = 0;
    let dy = 0;

    const hasMobileMove = this.mobileControlsEnabled && Math.hypot(this.mobileMoveX, this.mobileMoveY) > 0.01;

    if (hasMobileMove) {
      dx += this.mobileMoveX * moveStep;
      dy += this.mobileMoveY * moveStep;
    }

    const keyboard = this.getKeyboardDirection();
    const hasKeyboardInput = !hasMobileMove && (keyboard.x !== 0 || keyboard.y !== 0);
    if (!hasMobileMove) {
      dx += keyboard.x * moveStep;
      dy += keyboard.y * moveStep;
    }

    // Pointer drag -> continuous movement toward pointer (touch/pen)
    let hasPointerInput = false;
    if (!this.mobileControlsEnabled && this.pointerType !== 'mouse' && this.pointerDown && this.pointerMoved && this.screenToWorld) {
      const world = this.screenToWorld(this.pointerCanvasX, this.pointerCanvasY);
      const dirX = world.x - this.playerX;
      const dirY = world.y - this.playerY;
      const mag = Math.hypot(dirX, dirY);
      if (mag > 0.5) {
        hasPointerInput = true;
        dx += (dirX / mag) * moveStep;
        dy += (dirY / mag) * moveStep;
      }
    }

    // If mixed inputs almost cancel each other, keep keyboard intent to avoid
    // getting stuck while trying to combine movement controls.
    if (!hasMobileMove && hasKeyboardInput && hasPointerInput && Math.hypot(dx, dy) < moveStep * 0.25) {
      dx = keyboard.x * moveStep;
      dy = keyboard.y * moveStep;
    }

    // Keep speed stable when mixing keyboard and pointer input at the same time.
    const inputMag = Math.hypot(dx, dy);
    if (inputMag > moveStep && inputMag > 0.001) {
      const scale = moveStep / inputMag;
      dx *= scale;
      dy *= scale;
    }

    if (dx !== 0 || dy !== 0) {
      const target = {
        x: Math.max(0, Math.min(WORLD_WIDTH, this.playerX + dx)),
        y: Math.max(0, Math.min(WORLD_HEIGHT, this.playerY + dy)),
      };
      const resolved = ResolveMove({ x: this.playerX, y: this.playerY }, target, this.obstacles);
      this.playerX = resolved.x;
      this.playerY = resolved.y;
    }

    // Checked outside the input branch so the final position is sent after stopping.
    const now = Date.now();
    const hasUnsentMove = this.playerX !== this.lastSentX || this.playerY !== this.lastSentY;
    if (hasUnsentMove && now - this.lastSendTime >= SEND_RATE) {
      this.client.sendMove(this.playerX, this.playerY, this.moveEpoch);
      this.lastSentX = this.playerX;
      this.lastSentY = this.playerY;
      this.lastSendTime = now;
    }

    requestAnimationFrame((t) => this.update(t));
  }
}
