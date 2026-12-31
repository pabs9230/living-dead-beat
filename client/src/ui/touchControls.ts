import { type AbilitySlot } from '../../../shared/src/combat';
import { isTouchDevice } from '../domains/controls/device';

export type AimVector = { x: number; y: number; magnitude: number };
export type TouchSlot = Extract<AbilitySlot, 'hidden' | 'special' | 'ultimate'>;

type AbilityButtonState = {
  status: 'ready' | 'cooling' | 'casting';
  text: string;
  fillRatio: number;
};

type TouchControlsCallbacks = {
  onMove: (vector: AimVector) => void;
  onAttack: () => void;
  onDash: (direction: AimVector) => void;
  onCast: (slot: TouchSlot, vector: AimVector) => void;
  onUltimateHold: (isHolding: boolean) => void;
};

type Gesture = { pointerId: number; startX: number; startY: number; hasDashed: boolean; holdTimer: number; attackTimer: number };

const ZERO_AIM: AimVector = { x: 0, y: 0, magnitude: 0 };
const JOYSTICK_RADIUS = 44;
const JOYSTICK_DEAD_ZONE = 0.15;
// Tilting this much already moves at full speed.
const JOYSTICK_FULL_TILT = 0.55;
const SWIPE_DISTANCE = 30;
const HOLD_DELAY_MS = 180;
const HOLD_ATTACK_INTERVAL_MS = 120;
const HINT_MS = 6000;

function GetVector(dx: number, dy: number, radius: number): AimVector {
  const distance = Math.hypot(dx, dy);
  if (distance <= 0.001) return ZERO_AIM;
  return { x: dx / distance, y: dy / distance, magnitude: Math.min(1, distance / radius) };
}

// The left half of the screen is a joystick that appears under the thumb.
// On the right half a tap attacks, holding keeps attacking and a swipe dashes.
export class TouchControls {
  static isTouchDevice(): boolean {
    return isTouchDevice();
  }

  private readonly root = document.createElement('div');
  private readonly joystick = document.createElement('div');
  private readonly stick = document.createElement('div');
  private readonly attackGuide = document.createElement('div');
  private readonly dashState = document.createElement('div');
  private readonly hint = document.createElement('div');
  private readonly buttons: Record<TouchSlot, HTMLButtonElement>;
  private readonly listeners = new AbortController();
  private joystickPointerId: number | null = null;
  private joystickX = 0;
  private joystickY = 0;
  private gesture: Gesture | null = null;
  private isUltimateHeld = false;

  constructor(parent: HTMLElement, private readonly surface: HTMLElement, private readonly callbacks: TouchControlsCallbacks) {
    this.root.id = 'touch-controls';
    this.joystick.className = 'touch-joystick';
    this.stick.className = 'touch-stick';
    this.attackGuide.className = 'touch-attack';
    this.attackGuide.textContent = 'Attack';
    this.dashState.className = 'touch-dash';
    this.hint.className = 'touch-toast';
    this.hint.textContent = 'Right side: tap to attack, hold to keep attacking, swipe to dash';
    this.joystick.appendChild(this.stick);

    const buttonZone = document.createElement('div');
    buttonZone.className = 'touch-buttons';
    this.buttons = {
      hidden: this.CreateButton('hidden', 'Hidden'),
      special: this.CreateButton('special', 'Special'),
      ultimate: this.CreateButton('ultimate', 'Ultimate'),
    };
    buttonZone.append(this.buttons.hidden, this.buttons.special, this.buttons.ultimate, this.dashState);
    this.root.append(this.joystick, this.attackGuide, buttonZone, this.hint);
    parent.appendChild(this.root);

    const options = { signal: this.listeners.signal };
    surface.addEventListener('pointerdown', (e) => this.OnPointerDown(e), options);
    surface.addEventListener('pointermove', (e) => this.OnPointerMove(e), options);
    surface.addEventListener('pointerup', (e) => this.OnPointerEnd(e, true), options);
    surface.addEventListener('pointercancel', (e) => this.OnPointerEnd(e, false), options);
  }

  destroy(): void {
    this.listeners.abort();
    this.StopGesture();
    this.root.remove();
  }

  ShowHint(): void {
    this.hint.classList.add('visible');
    window.setTimeout(() => this.hint.classList.remove('visible'), HINT_MS);
  }

  // The bat channels its ultimate for as long as the button is held.
  SetUltimateHeld(isHeld: boolean): void {
    this.isUltimateHeld = isHeld;
  }

  updateAbilityState(slot: AbilitySlot, state: AbilityButtonState): void {
    if (slot === 'dodge') {
      this.dashState.textContent = state.status === 'cooling' ? `Dash ${state.text}` : 'Dash ready';
      this.dashState.classList.toggle('cooling', state.status === 'cooling');
    }
    if (slot === 'basic' || slot === 'dodge') return;

    const button = this.buttons[slot];
    button.classList.remove('ready', 'cooling', 'casting');
    button.classList.add(state.status);
    (button.querySelector('.touch-btn-fill') as HTMLElement).style.height = `${Math.round(state.fillRatio * 100)}%`;
    (button.querySelector('.touch-btn-cooldown') as HTMLElement).textContent = state.status === 'cooling' ? state.text : '';
  }

  private OnPointerDown(e: PointerEvent): void {
    // Laptops with a touch screen keep using the mouse as on desktop.
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    const rect = this.surface.getBoundingClientRect();
    if (e.clientX - rect.left < rect.width / 2) {
      if (this.joystickPointerId !== null) return;
      this.joystickPointerId = e.pointerId;
      this.joystickX = e.clientX;
      this.joystickY = e.clientY;
      this.MoveJoystick(e);
    } else {
      if (this.gesture) return;
      const holdTimer = window.setTimeout(() => this.StartAttacking(), HOLD_DELAY_MS);
      this.gesture = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, hasDashed: false, holdTimer, attackTimer: 0 };
      const parentRect = this.root.getBoundingClientRect();
      this.attackGuide.classList.add('active');
      this.attackGuide.style.left = `${e.clientX - parentRect.left}px`;
      this.attackGuide.style.top = `${e.clientY - parentRect.top}px`;
    }
    this.surface.setPointerCapture(e.pointerId);
  }

  private OnPointerMove(e: PointerEvent): void {
    if (e.pointerId === this.joystickPointerId) this.MoveJoystick(e);
    const gesture = this.gesture;
    if (e.pointerId !== gesture?.pointerId || gesture.hasDashed || gesture.attackTimer) return;
    const dx = e.clientX - gesture.startX;
    const dy = e.clientY - gesture.startY;
    if (Math.hypot(dx, dy) < SWIPE_DISTANCE) return;
    window.clearTimeout(gesture.holdTimer);
    gesture.hasDashed = true;
    this.callbacks.onDash(GetVector(dx, dy, SWIPE_DISTANCE));
  }

  private OnPointerEnd(e: PointerEvent, isRelease: boolean): void {
    if (e.pointerId === this.joystickPointerId) {
      this.joystickPointerId = null;
      this.joystick.classList.remove('active');
      this.joystick.removeAttribute('style');
      this.stick.removeAttribute('style');
      this.callbacks.onMove(ZERO_AIM);
    }
    if (e.pointerId !== this.gesture?.pointerId) return;
    const isTap = isRelease && !this.gesture.hasDashed && !this.gesture.attackTimer;
    this.StopGesture();
    if (isTap) this.callbacks.onAttack();
  }

  private StartAttacking(): void {
    if (!this.gesture) return;
    this.callbacks.onAttack();
    this.gesture.attackTimer = window.setInterval(() => this.callbacks.onAttack(), HOLD_ATTACK_INTERVAL_MS);
  }

  private StopGesture(): void {
    window.clearTimeout(this.gesture?.holdTimer);
    window.clearInterval(this.gesture?.attackTimer);
    this.gesture = null;
    this.attackGuide.classList.remove('active');
    this.attackGuide.removeAttribute('style');
  }

  private MoveJoystick(e: PointerEvent): void {
    let dx = e.clientX - this.joystickX;
    let dy = e.clientY - this.joystickY;
    const vector = GetVector(dx, dy, JOYSTICK_RADIUS);
    // The base follows a thumb that goes too far, so turning back responds at once.
    const excess = Math.hypot(dx, dy) - JOYSTICK_RADIUS;
    if (excess > 0) {
      this.joystickX += vector.x * excess;
      this.joystickY += vector.y * excess;
      dx = vector.x * JOYSTICK_RADIUS;
      dy = vector.y * JOYSTICK_RADIUS;
    }

    const parentRect = this.root.getBoundingClientRect();
    this.joystick.classList.add('active');
    this.joystick.style.left = `${this.joystickX - parentRect.left}px`;
    this.joystick.style.top = `${this.joystickY - parentRect.top}px`;
    this.stick.style.transform = `translate(${dx}px, ${dy}px)`;
    this.callbacks.onMove(vector.magnitude < JOYSTICK_DEAD_ZONE
      ? ZERO_AIM
      : { ...vector, magnitude: Math.min(1, vector.magnitude / JOYSTICK_FULL_TILT) });
  }

  private CreateButton(slot: TouchSlot, label: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `touch-btn touch-btn-${slot}`;
    for (const part of ['fill', 'label', 'cooldown', 'aim']) {
      const element = document.createElement('div');
      element.className = `touch-btn-${part}`;
      if (part === 'label') element.textContent = label;
      button.appendChild(element);
    }
    this.BindButton(slot, button);
    return button;
  }

  // A tap aims by itself; dragging before the release chooses the direction.
  private BindButton(slot: TouchSlot, button: HTMLButtonElement): void {
    let pointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let vector = ZERO_AIM;
    let isHolding = false;

    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (pointerId !== null) return;
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      vector = ZERO_AIM;
      button.setPointerCapture(e.pointerId);
      button.classList.add('pressed');
      isHolding = slot === 'ultimate' && this.isUltimateHeld;
      if (isHolding) this.callbacks.onUltimateHold(true);
    });
    button.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId || isHolding) return;
      vector = GetVector(e.clientX - startX, e.clientY - startY, JOYSTICK_RADIUS);
      button.style.setProperty('--aim-x', `${vector.x * vector.magnitude * JOYSTICK_RADIUS}px`);
      button.style.setProperty('--aim-y', `${vector.y * vector.magnitude * JOYSTICK_RADIUS}px`);
      button.classList.toggle('aiming', vector.magnitude > JOYSTICK_DEAD_ZONE);
    });
    const Finish = (e: PointerEvent, isRelease: boolean) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      button.classList.remove('pressed', 'aiming');
      if (isHolding) this.callbacks.onUltimateHold(false);
      else if (isRelease) this.callbacks.onCast(slot, vector);
    };
    button.addEventListener('pointerup', (e) => Finish(e, true));
    button.addEventListener('pointercancel', (e) => Finish(e, false));
  }
}
