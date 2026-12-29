import { CREEP_STATS, type CreepDesign } from '../../../shared/src/creeps';
import { CREEP_PRESENTATION_ORDER, SPRITE_COLORS, getCreepPresentation } from '../domains/creeps/presentation';
import { drawGhost, drawBat, drawCat, drawVampire, drawZombie, drawMedusa, drawSphynx } from '../rendering/sprites';

type Preview = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  design: CreepDesign;
  isWip: boolean;
  name: string;
  colorIdx: number;
  displayW: number;
  displayH: number;
  dpr: number;
  wrapper: HTMLDivElement;
};

export class CreepsShowcase {
  private previews: Preview[] = [];
  private selectedDesign: CreepDesign | null = null;
  private raf?: number;
  private resizeListener?: () => void;
  private scrollListener?: () => void;
  private keydownListener?: (event: KeyboardEvent) => void;
  private outsidePointerListener?: (event: PointerEvent) => void;
  private selectCb?: (design: CreepDesign) => void;
  private container?: HTMLElement;
  private popover?: HTMLDivElement;
  private popoverTitleEl?: HTMLDivElement;
  private popoverStatEls: Record<'hp' | 'damage' | 'speed' | 'dodge', HTMLSpanElement> | null = null;
  private popoverAnchor?: HTMLDivElement;

  constructor(containerId = 'creeps-showcase') {
    const container = document.getElementById(containerId);
    if (!container) return;
    this.container = container;
    this.createPopover();

    const designs: CreepDesign[] = [...CREEP_PRESENTATION_ORDER];

    for (let i = 0; i < designs.length; i++) {
      const d = designs[i];
      const presentation = getCreepPresentation(d);
      const wrapper = document.createElement('div');
      wrapper.className = 'creep';
      wrapper.tabIndex = 0;
      wrapper.setAttribute('role', 'button');
      wrapper.setAttribute('aria-label', `Select ${presentation.displayName} creep`);
      wrapper.setAttribute('aria-haspopup', 'dialog');
      wrapper.setAttribute('aria-expanded', 'false');

      const canvas = document.createElement('canvas');
      // desired CSS display size for the preview
      const displaySize = 120;
      canvas.style.width = `${displaySize}px`;
      canvas.style.height = `${displaySize}px`;
      // set high-DPI backing store for crisp small details
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      canvas.width = displaySize * dpr;
      canvas.height = displaySize * dpr;
      canvas.className = 'creep-canvas';
      wrapper.appendChild(canvas);

      const label = document.createElement('div');
      label.className = 'label';
      label.textContent = presentation.displayName;
      wrapper.appendChild(label);

      if (presentation.isWip) {
        wrapper.classList.add('is-wip');
        const wipBadge = document.createElement('div');
        wipBadge.className = 'wip-badge';
        wipBadge.textContent = 'W.I.P.';
        wrapper.appendChild(wipBadge);
      }

      container.appendChild(wrapper);

      const ctx = canvas.getContext('2d')!;
      // scale drawing so 1 unit == 1 CSS pixel (avoid manual scaling in draw routines)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const preview = { canvas, ctx, design: d, isWip: presentation.isWip, name: presentation.displayName, colorIdx: i % SPRITE_COLORS.length, displayW: displaySize, displayH: displaySize, dpr, wrapper };
      this.previews.push(preview);

      const select = () => {
        this.setSelectedDesign(d);
        this.showStatsPopover(preview);
        this.selectCb?.(d);
      };

      wrapper.addEventListener('click', select);
      wrapper.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          select();
        }
      });
    }

    // initial responsive sizing and attach resize listener
    this.updateSizes();
    this.resizeListener = () => {
      this.updateSizes();
      this.updatePopoverPosition();
    };
    window.addEventListener('resize', this.resizeListener);
    this.scrollListener = () => this.updatePopoverPosition();
    window.addEventListener('scroll', this.scrollListener, true);
    container.addEventListener('scroll', this.scrollListener, { passive: true });
    this.keydownListener = (event: KeyboardEvent) => {
      if (event.key === 'Escape') this.hideStatsPopover();
    };
    document.addEventListener('keydown', this.keydownListener);
    this.outsidePointerListener = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (this.popover?.contains(target)) return;
      this.hideStatsPopover();
    };
    document.addEventListener('pointerdown', this.outsidePointerListener);

    this.raf = requestAnimationFrame((t) => this.loop(t));
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = undefined;
    if (this.resizeListener) window.removeEventListener('resize', this.resizeListener);
    if (this.scrollListener) {
      window.removeEventListener('scroll', this.scrollListener, true);
      this.container?.removeEventListener('scroll', this.scrollListener);
    }
    if (this.keydownListener) document.removeEventListener('keydown', this.keydownListener);
    if (this.outsidePointerListener) document.removeEventListener('pointerdown', this.outsidePointerListener);
    this.popover?.remove();
    this.popover = undefined;
    this.popoverAnchor = undefined;
  }

  private createPopover() {
    const popover = document.createElement('div');
    popover.className = 'creep-stats-popover';
    popover.hidden = true;
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-modal', 'false');

    const title = document.createElement('div');
    title.className = 'creep-stats-popover-title';
    popover.appendChild(title);

    const makeRow = (labelText: string) => {
      const row = document.createElement('div');
      row.className = 'creep-stats-popover-row';
      const label = document.createElement('span');
      label.textContent = labelText;
      const value = document.createElement('strong');
      value.textContent = '-';
      row.appendChild(label);
      row.appendChild(value);
      popover.appendChild(row);
      return value;
    };

    this.popoverStatEls = {
      hp: makeRow('HP'),
      damage: makeRow('Damage'),
      speed: makeRow('Speed'),
      dodge: makeRow('Dodge'),
    };

    document.body.appendChild(popover);
    this.popover = popover;
    this.popoverTitleEl = title;
  }

  private showStatsPopover(preview: Preview) {
    if (!this.popover || !this.popoverTitleEl || !this.popoverStatEls) return;
    const stats = CREEP_STATS[preview.design];
    this.popoverTitleEl.textContent = `${preview.name} Stats`;
    this.popoverStatEls.hp.textContent = String(stats.maxHealth);
    this.popoverStatEls.damage.textContent = String(stats.damage);
    this.popoverStatEls.speed.textContent = String(stats.speed);
    this.popoverStatEls.dodge.textContent = String(stats.dodge);
    this.popover.classList.remove('is-entering');
    this.popover.hidden = false;
    this.popoverAnchor = preview.wrapper;
    this.updatePopoverAria();
    this.updatePopoverPosition();
    void this.popover.offsetWidth;
    this.popover.classList.add('is-entering');
  }

  private hideStatsPopover() {
    if (!this.popover) return;
    this.popover.classList.remove('is-entering');
    this.popover.hidden = true;
    this.popoverAnchor = undefined;
    this.updatePopoverAria();
  }

  private updatePopoverAria() {
    for (const preview of this.previews) {
      preview.wrapper.setAttribute('aria-expanded', String(preview.wrapper === this.popoverAnchor && !this.popover?.hidden));
    }
  }

  private updatePopoverPosition() {
    if (!this.popover || this.popover.hidden || !this.popoverAnchor) return;

    const anchorRect = this.popoverAnchor.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const margin = 12;
    const gap = 12;

    this.popover.style.left = '0px';
    this.popover.style.top = '0px';
    const popoverRect = this.popover.getBoundingClientRect();
    const compactMode = viewportWidth <= 720;

    let left = anchorRect.left + (anchorRect.width - popoverRect.width) / 2;
    const belowTop = anchorRect.bottom + gap;
    const aboveTop = anchorRect.top - popoverRect.height - gap;
    const fitsBelow = belowTop + popoverRect.height <= viewportHeight - margin;
    const fitsAbove = aboveTop >= margin;
    let top = belowTop;

    if (compactMode) {
      left = (viewportWidth - popoverRect.width) / 2;
      if (fitsBelow) {
        top = belowTop;
      } else if (fitsAbove) {
        top = aboveTop;
      } else {
        top = (viewportHeight - popoverRect.height) / 2;
      }
    } else if (fitsAbove) {
      top = aboveTop;
    } else if (fitsBelow) {
      top = belowTop;
    } else {
      top = Math.max(margin, (viewportHeight - popoverRect.height) / 2);
    }

    left = Math.min(Math.max(margin, left), viewportWidth - popoverRect.width - margin);
    top = Math.min(Math.max(margin, top), viewportHeight - popoverRect.height - margin);

    this.popover.style.left = `${Math.round(left)}px`;
    this.popover.style.top = `${Math.round(top)}px`;
  }

  private computeDisplaySize(containerW: number, containerH: number, count: number) {
    const gap = Math.max(4, Math.min(10, Math.round(window.innerHeight * 0.01)));
    const maxSize = 200;
    const minSize = window.innerHeight < 520 ? 46 : 54;
    const labelHeight = window.innerHeight < 560 ? 14 : 18;

    let bestSize = minSize;
    let bestCols = count;

    // Evaluate all column counts and keep the biggest sprite size that fits both axes.
    for (let columns = 1; columns <= count; columns++) {
      const rows = Math.ceil(count / columns);
      const widthBudget = Math.max(0, containerW - Math.max(0, (columns - 1) * gap) - 8);
      const heightBudget = Math.max(0, containerH - Math.max(0, (rows - 1) * gap) - rows * labelHeight - 6);
      const sizeByWidth = Math.floor(widthBudget / columns);
      const sizeByHeight = Math.floor(heightBudget / rows);
      const size = Math.min(maxSize, sizeByWidth, sizeByHeight);
      if (size >= bestSize) {
        bestSize = size;
        bestCols = columns;
      }
    }

    return {
      size: Math.max(minSize, Math.min(maxSize, bestSize)),
      columns: bestCols,
      gap,
    };
  }

  private updateSizes() {
    const container = document.getElementById('creeps-showcase');
    if (!container || this.previews.length === 0) return;
    const metrics = this.computeDisplaySize(container.clientWidth, container.clientHeight, this.previews.length);
    const displaySize = metrics.size;

    container.style.gap = `${metrics.gap}px`;

    for (const p of this.previews) {
      p.displayW = displaySize;
      p.displayH = displaySize;
      p.wrapper.style.width = `${displaySize}px`;
      p.wrapper.style.flexBasis = `${displaySize}px`;
      p.canvas.style.width = `${displaySize}px`;
      p.canvas.style.height = `${displaySize}px`;
      const dpi = p.dpr;
      p.canvas.width = Math.max(1, Math.floor(displaySize * dpi));
      p.canvas.height = Math.max(1, Math.floor(displaySize * dpi));
      // reset transform to map CSS pixels to drawing units
      p.ctx.setTransform(dpi, 0, 0, dpi, 0, 0);
    }
  }

  private loop(ts: number) {
    for (let i = 0; i < this.previews.length; i++) {
      const p = this.previews[i];
      this.drawPreview(p, ts, i);
    }
    this.raf = requestAnimationFrame((t) => this.loop(t));
  }

  private drawPreview(p: Preview, time: number, idx: number) {
    const ctx = p.ctx;
    const w = p.displayW;
    const h = p.displayH;
    // clear in CSS pixel coordinates (context is already scaled)
    ctx.clearRect(0, 0, w, h);

    // subtle background + vignette
    ctx.fillStyle = 'rgba(10,0,0,0.18)';
    ctx.fillRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = grad; ctx.fillRect(0,0,w,h);

    ctx.save();
    ctx.translate(w/2, h*0.62);
    const bob = Math.sin((time * 0.001) + idx * 0.56) * 6;

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(0, 26, 20, 7, 0, 0, Math.PI*2); ctx.fill();

    const colors = SPRITE_COLORS[p.colorIdx];
    const design = p.design;

    switch (design) {
      case 'ghost': drawGhost(ctx, bob, colors, time, false, idx); break;
      case 'bat': drawBat(ctx, bob, colors, time, false, idx); break;
      case 'cat': drawCat(ctx, bob, colors, time, false, idx); break;
      case 'vampire': drawVampire(ctx, bob, colors, time, false, idx); break;
      case 'zombie': drawZombie(ctx, bob, colors, time, false, idx); break;
      case 'medusa': drawMedusa(ctx, bob, colors, time, false, idx); break;
      case 'sphynx': drawSphynx(ctx, bob, colors, time, false, idx); break;
      default: drawGhost(ctx, bob, colors, time, false, idx); break;
    }

    ctx.restore();

    if (p.isWip) {
      ctx.save();
      const vignette = ctx.createRadialGradient(w * 0.5, h * 0.44, w * 0.08, w * 0.5, h * 0.5, w * 0.7);
      vignette.addColorStop(0, 'rgba(86, 16, 26, 0)');
      vignette.addColorStop(0.7, 'rgba(60, 10, 18, 0.16)');
      vignette.addColorStop(1, 'rgba(12, 0, 2, 0.5)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255, 176, 190, 0.08)';
      ctx.lineWidth = 1;
      for (let y = 2; y < h; y += 4) {
        ctx.beginPath();
        ctx.moveTo(0, y + ((idx + y) % 3 === 0 ? 0.5 : 0));
        ctx.lineTo(w, y + ((idx + y) % 3 === 0 ? 0.5 : 0));
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(118, 16, 30, 0.12)';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.74, w * 0.23, h * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (this.selectedDesign !== null && p.design === this.selectedDesign) {
      p.wrapper.classList.add('selected');
    } else {
      p.wrapper.classList.remove('selected');
    }
  }

  setSelectedDesign(design: CreepDesign | null): void {
    this.selectedDesign = design;
    for (const preview of this.previews) {
      preview.wrapper.setAttribute('aria-pressed', String(preview.design === design));
    }
  }

  onSelect(cb: (design: CreepDesign) => void): void {
    this.selectCb = cb;
  }

}
