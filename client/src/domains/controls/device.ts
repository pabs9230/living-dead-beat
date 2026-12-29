export type ViewportSnapshot = {
  width: number;
  height: number;
  scale: number;
};

export function isTouchDevice(): boolean {
  const uaMobile = /Android|iPhone|iPad|iPod|Mobi|Mobile/i.test(navigator.userAgent || '');
  return (
    (navigator.maxTouchPoints && navigator.maxTouchPoints > 0) ||
    ('ontouchstart' in window) ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    uaMobile
  );
}

export function readViewportSnapshot(): ViewportSnapshot {
  const vv = (window as Window & { visualViewport?: VisualViewport }).visualViewport;
  return {
    width: vv?.width ? Math.round(vv.width) : window.innerWidth,
    height: vv?.height ? Math.round(vv.height) : window.innerHeight,
    scale: vv?.scale ?? 1,
  };
}

export function isViewportPortrait(snapshot: ViewportSnapshot): boolean {
  const orientationType = screen.orientation?.type;
  if (orientationType) return orientationType.startsWith('portrait');
  if (window.matchMedia) return window.matchMedia('(orientation: portrait)').matches;
  return snapshot.height > snapshot.width;
}
