import { LoginScreen, type LobbyRequest } from './ui/loginScreen';
import { GameClient } from './network/gameClient';
import { GameRenderer } from './rendering/renderer';
import { InputHandler } from './input/inputHandler';
import { AscensionScreen } from './ui/AscensionScreen';
import { LobbyScreen } from './ui/LobbyScreen';
import { Tutorial } from './ui/Tutorial';
import { GameSounds } from './audio/GameSounds';
import { TouchControls } from './ui/touchControls';
import { DescribeEnhancements } from './domains/creeps/presentation';
import { isTouchDevice, isViewportPortrait, readViewportSnapshot, type ViewportSnapshot } from './domains/controls/device';
import { type AbilitySlot } from '../../shared/src/combat';
import { HIDDEN_ABILITIES } from '../../shared/src/ascension';
import { GameState, Player, WORLD_WIDTH, WORLD_HEIGHT, SessionStateMeta, RankingEntry, type LobbyError } from '../../shared/src/types';

const LOGIN_SOUNDTRACK_URL = new URL('../living_dead_bits.wav', import.meta.url).href;

// Read Vite environment variables when provided. Vite exposes variables prefixed
// with `VITE_` through `import.meta.env`. Priority:
// 1) `VITE_WS_URL` — full websocket URL (e.g. wss://game.mawgrim.com/ws), or a path (e.g. /ws) on the host and port of the page
// 2) If page loaded over HTTPS -> default to `wss://<host>/ws` (proxied by nginx)
// 3) If page loaded over HTTP -> default to `ws://<host>:<VITE_WS_PORT||4041>`
const _env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {};
function buildWsUrl(): string {
  console.log('Client environment variables:', _env);
  if (_env.VITE_WS_URL) return new URL(_env.VITE_WS_URL, window.location.href).href.replace(/^http/, 'ws');
  const host = window.location.hostname;
  const customPath = _env.VITE_WS_PATH ?? '';
  if (window.location.protocol === 'https:') {
    console.warn('Page loaded over HTTPS, defaulting to secure WebSocket connection. If the server is not configured for this, set VITE_WS_URL explicitly to a ws:// URL.');
    // For HTTPS we assume nginx terminates TLS and proxies a /ws path to the server.
    const path = customPath || '/ws';
    return `wss://${host}${path.startsWith('/') ? path : `/${path}`}`;
  }
  // HTTP fallback uses ws:// with an explicit port (useful for local dev)
  const port = _env.VITE_WS_PORT ?? 4041;
  const pathPart = customPath ? (customPath.startsWith('/') ? customPath : `/${customPath}`) : '';
  return `ws://${host}:${port}${pathPart}`;
}
const WS_URL = buildWsUrl();
const SITE_LOAD_TIMEOUT_MS = 20000;
const MATCH_LOAD_TIMEOUT_MS = 5000;
const LOBBY_ERRORS: Record<LobbyError, string> = {
  not_found: 'There is no lobby with that code.',
  lobby_full: 'That lobby is full.',
  server_full: 'Too many lobbies are open. Please try again later.',
};
const REJOIN_KEY = 'rejoin_request';
const ABILITY_ORDER: AbilitySlot[] = ['basic', 'hidden', 'dodge', 'special', 'ultimate'];

// The timeout keeps a stalled download or connection from trapping the player on the loading screen.
async function ShowLoadingUntil(tasks: Promise<unknown>[], timeoutMs: number): Promise<void> {
  document.body.classList.add('loading');
  const timeout = new Promise((resolve) => window.setTimeout(resolve, timeoutMs));
  await Promise.race([Promise.all(tasks), timeout]);
  document.body.classList.remove('loading');
}

function NextFrame(): Promise<number> {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

// Best-effort mobile landscape lock. Some browsers require fullscreen first,
// and some may deny the request depending on permissions/platform limitations.
async function ensureMobileLandscape(): Promise<void> {
  if (!isTouchDevice()) return;
  const orientation = screen.orientation as ScreenOrientation & {
    lock?: (orientation: 'any' | 'natural' | 'landscape' | 'portrait' | 'portrait-primary' | 'portrait-secondary' | 'landscape-primary' | 'landscape-secondary') => Promise<void>;
  };
  if (!orientation || typeof orientation.lock !== 'function') return;

  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
  } catch (_) {
    // Ignore fullscreen denial and still try orientation lock.
  }

  try {
    await orientation.lock('landscape');
  } catch (_) {
    // Ignore platforms that block programmatic orientation changes.
  }
}

function setupMobileOrientationState(
  gameScreen: HTMLDivElement,
  getViewportSnapshot: () => ViewportSnapshot,
  onPortraitDetected: () => void
): () => void {
  if (!isTouchDevice()) return () => {};

  const applyOrientationClass = () => {
    const isPortrait = isViewportPortrait(getViewportSnapshot());
    gameScreen.classList.toggle('mobile-portrait', isPortrait);
  };

  const onChange = () => {
    applyOrientationClass();
    if (gameScreen.classList.contains('mobile-portrait')) {
      onPortraitDetected();
    }
  };

  applyOrientationClass();
  window.addEventListener('resize', onChange);
  screen.orientation?.addEventListener?.('change', onChange);
  (window as Window & { visualViewport?: VisualViewport }).visualViewport?.addEventListener?.('resize', onChange);

  return () => {
    window.removeEventListener('resize', onChange);
    screen.orientation?.removeEventListener?.('change', onChange);
    (window as Window & { visualViewport?: VisualViewport }).visualViewport?.removeEventListener?.('resize', onChange);
  };
}

// The page reloads to rejoin, so the request waits in the session storage.
function SaveRejoinRequest(request: LobbyRequest): void {
  try {
    sessionStorage.setItem(REJOIN_KEY, JSON.stringify(request));
  } catch {
    // Without storage the player joins again from the main screen.
  }
}

function TakeRejoinRequest(): LobbyRequest | null {
  try {
    const saved = sessionStorage.getItem(REJOIN_KEY);
    sessionStorage.removeItem(REJOIN_KEY);
    return saved ? JSON.parse(saved) as LobbyRequest : null;
  } catch {
    return null;
  }
}

function main(): void {
  const loginScreen = new LoginScreen({ soundtrackUrl: LOGIN_SOUNDTRACK_URL });
  let client: GameClient | null = null;
  let hasConnected = false;
  let joinRequested = false;
  let pendingRequest = TakeRejoinRequest();

  let markLobbyReady = () => {};
  const lobbyReady = new Promise<void>((resolve) => { markLobbyReady = resolve; });

  const SendRequest = (target: GameClient, { code, nickname, creepDesign }: LobbyRequest) => {
    if (code === null) target.CreateLobby(nickname, creepDesign);
    else target.JoinLobby(code, nickname, creepDesign);
  };

  const connectLobbyClient = () => {
    hasConnected = false;
    const nextClient = new GameClient(WS_URL);
    client = nextClient;

    nextClient.onConnected(() => {
      if (client !== nextClient) return;
      hasConnected = true;
      if (pendingRequest) SendRequest(nextClient, pendingRequest);
    });

    nextClient.OnLobbyList(({ lobbies, rankingTop }) => {
      if (client !== nextClient || joinRequested) return;
      loginScreen.UpdateLobbies(lobbies, rankingTop);
      markLobbyReady();
    });

    nextClient.onJoinSuccess((playerId, state) => {
      if (client !== nextClient) return;
      joinRequested = true;
      const isTutorial = Boolean(pendingRequest?.isTutorial);
      pendingRequest = null;
      loginScreen.hide();
      showGame(playerId, nextClient, state, isTutorial);
    });

    nextClient.OnLobbyError((reason) => {
      if (client !== nextClient) return;
      loginScreen.setLoading(false);
      loginScreen.setError(LOBBY_ERRORS[reason]);
      pendingRequest = null;
    });

    nextClient.OnConnectionLost(() => {
      if (client !== nextClient || joinRequested) return;
      hasConnected = false;
      loginScreen.setLoading(false);
      loginScreen.setError('Could not connect to server. Make sure the server is running.');
      client = null;
      markLobbyReady();
    });
  };

  connectLobbyClient();
  void ShowLoadingUntil([loginScreen.LoadSoundtrack(), lobbyReady], SITE_LOAD_TIMEOUT_MS)
    .then(() => loginScreen.FocusNickname());

  loginScreen.OnEnter((request) => {
    void ensureMobileLandscape();
    loginScreen.setLoading(true);
    loginScreen.setError('');
    pendingRequest = request;

    if (!client) {
      connectLobbyClient();
      return;
    }

    if (hasConnected) SendRequest(client, request);
  });
}

function showGame(playerId: string, client: GameClient, initialState: GameState, isTutorial: boolean): void {
  const gameScreen = document.getElementById('game-screen') as HTMLDivElement;
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const hudToggleBtn = document.getElementById('hud-toggle') as HTMLButtonElement | null;
  const chatToggle = document.getElementById('chat-toggle') as HTMLButtonElement | null;
  const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement | null;
  const pvpToggleBtn = document.getElementById('pvp-toggle') as HTMLButtonElement | null;
  const chatInput = document.getElementById('chat-input') as HTMLInputElement;
  const chatSend = document.getElementById('chat-send') as HTMLButtonElement;
  const sessionMapEl = document.getElementById('session-map') as HTMLSpanElement | null;
  const sessionPhaseEl = document.getElementById('session-phase') as HTMLSpanElement | null;
  const sessionDifficultyEl = document.getElementById('session-difficulty') as HTMLSpanElement | null;
  const rankingListEl = document.getElementById('ranking-list') as HTMLUListElement | null;
  const deathOverlay = document.getElementById('death-overlay') as HTMLDivElement | null;
  const deathStayBtn = document.getElementById('death-stay-btn') as HTMLButtonElement | null;
  const deathExitBtn = document.getElementById('death-exit-btn') as HTMLButtonElement | null;
  const gameOverOverlay = document.getElementById('game-over-overlay') as HTMLDivElement;
  const gameOverResult = document.getElementById('game-over-result') as HTMLDivElement;
  const connectionOverlay = document.getElementById('connection-overlay') as HTMLDivElement;
  const isTouchGame = TouchControls.isTouchDevice();
  const minimapEnabled = Boolean(minimapCanvas);
  const mobileSimplifiedMinimap = isTouchGame;
  document.body.classList.add('game-active');

  let stableViewport = readViewportSnapshot();
  const getGameplayViewportSnapshot = (): ViewportSnapshot => {
    const current = readViewportSnapshot();
    const chatFocused = document.activeElement === chatInput;
    const shouldFreeze = isTouchGame && (chatFocused || current.scale > 1.01);
    if (!shouldFreeze) {
      stableViewport = current;
      return current;
    }
    return stableViewport;
  };

  const requestLandscapeRetry = () => {
    if (isTouchDevice() && isViewportPortrait(getGameplayViewportSnapshot())) {
      void ensureMobileLandscape();
    }
  };

  const landscapeReady = ensureMobileLandscape();
  gameScreen.style.display = 'flex';
  const cleanupOrientationState = setupMobileOrientationState(gameScreen, getGameplayViewportSnapshot, requestLandscapeRetry);
  // Prevent default touch gestures (pinch/scroll) on the game canvas
  canvas.style.touchAction = 'none';

  const preventSafariGesture = (event: Event) => {
    event.preventDefault();
  };
  const preventMultiTouchZoom = (event: TouchEvent) => {
    if (event.touches.length > 1) event.preventDefault();
  };
  let lastTouchEndAt = 0;
  const preventDoubleTapZoom = (event: TouchEvent) => {
    const now = Date.now();
    if (now - lastTouchEndAt < 320) event.preventDefault();
    lastTouchEndAt = now;
  };

  if (isTouchGame) {
    gameScreen.addEventListener('gesturestart', preventSafariGesture as EventListener, { passive: false });
    gameScreen.addEventListener('gesturechange', preventSafariGesture as EventListener, { passive: false });
    gameScreen.addEventListener('gestureend', preventSafariGesture as EventListener, { passive: false });
    gameScreen.addEventListener('touchstart', preventMultiTouchZoom, { passive: false });
    gameScreen.addEventListener('touchmove', preventMultiTouchZoom, { passive: false });
    gameScreen.addEventListener('touchend', preventDoubleTapZoom, { passive: false });
  }

  // Responsive canvas sizing: keep the canvas centered and not full-bleed.
  // The canvas logical resolution is clamped to the world size and a small
  // padding so it remains centered on larger screens and fits on small ones.
  function resizeCanvasToFit() {
    const viewport = getGameplayViewportSnapshot();
    const viewportW = viewport.width;
    const viewportH = viewport.height;
    const padding = 48;
    const maxW = Math.max(200, Math.min(viewportW - padding, WORLD_WIDTH));
    const maxH = Math.max(160, Math.min(viewportH - padding, WORLD_HEIGHT));
    const worldAspect = WORLD_WIDTH / WORLD_HEIGHT;
    let targetW = maxW;
    let targetH = Math.round(targetW / worldAspect);
    if (isTouchGame) {
      // Small screens need every pixel they have.
      targetW = Math.min(viewportW, WORLD_WIDTH);
      targetH = Math.min(viewportH, WORLD_HEIGHT);
    } else if (targetH > maxH) {
      targetH = maxH;
      targetW = Math.round(targetH * worldAspect);
    }
    // Keep visual size, but cap internal render pixels on very large/high-DPI displays.
    const deviceDpr = Math.max(1, window.devicePixelRatio || 1);
    const maxRenderPixels = isTouchGame ? 1800000 : 2900000;
    const desiredPixels = targetW * targetH * deviceDpr * deviceDpr;
    const renderScale = desiredPixels > maxRenderPixels
      ? Math.sqrt(maxRenderPixels / Math.max(1, desiredPixels))
      : 1;
    const renderDpr = Math.max(0.72, deviceDpr * renderScale);

    canvas.width = Math.max(1, Math.round(targetW * renderDpr));
    canvas.height = Math.max(1, Math.round(targetH * renderDpr));
    canvas.style.width = `${targetW}px`;
    canvas.style.height = `${targetH}px`;
  }

  resizeCanvasToFit();

  const renderer = new GameRenderer(canvas, playerId);
  renderer.syncCanvasMetrics();
  renderer.updateState(initialState);
  const minimapCtx = minimapEnabled ? (minimapCanvas?.getContext('2d') ?? null) : null;
  const ascensionScreen = new AscensionScreen(gameScreen, (cardIndex) => client.SendAscensionPick(cardIndex));
  const inputHandler = new InputHandler(client, canvas, (cx, cy) => renderer.screenToWorld(cx, cy));
  inputHandler.setInputEnabled(false);
  const abilityHud = document.getElementById('ability-hud') as HTMLDivElement | null;
  const abilitySlotEls = new Map<AbilitySlot, HTMLDivElement>();
  let latestState = initialState;
  let latestLocalPlayer: Player | null = null;
  let localDeathActive = false;
  let isGhostMode = false;
  let minimapVisible = minimapEnabled;
  let hudCollapsed = isTouchGame;

  if (abilityHud) {
    for (const slot of ABILITY_ORDER) {
      const el = abilityHud.querySelector(`[data-slot="${slot}"]`) as HTMLDivElement | null;
      if (el) abilitySlotEls.set(slot, el);
    }
  }

  const touchKeyMap: Record<AbilitySlot, string> = {
    basic: 'ATK',
    hidden: 'HID',
    dodge: 'DOD',
    special: 'S1',
    ultimate: 'S2',
  };
  const desktopKeyMap: Record<AbilitySlot, string> = {
    basic: 'LMB',
    hidden: 'RMB',
    dodge: 'SPACE',
    special: 'Q',
    ultimate: 'E',
  };

  let touchControls: TouchControls | null = null;
  const applyAbilityKeyLabels = () => {
    for (const slot of ABILITY_ORDER) {
      const root = abilitySlotEls.get(slot);
      if (!root) continue;
      const keyEl = root.querySelector('.slot-key') as HTMLDivElement | null;
      if (!keyEl) continue;
      keyEl.textContent = isTouchGame ? touchKeyMap[slot] : desktopKeyMap[slot];
    }
  };

  const syncMinimapCanvas = () => {
    if (!minimapEnabled || !minimapCanvas) return;
    const rect = minimapCanvas.getBoundingClientRect();
    const dpr = mobileSimplifiedMinimap ? 1 : Math.max(1, window.devicePixelRatio || 1);
    const fallbackSize = mobileSimplifiedMinimap ? 120 : 160;
    const cssW = rect.width > 0 ? rect.width : fallbackSize;
    const cssH = rect.height > 0 ? rect.height : fallbackSize;
    const nextW = Math.max(1, Math.round(cssW * dpr));
    const nextH = Math.max(1, Math.round(cssH * dpr));
    if (minimapCanvas.width !== nextW || minimapCanvas.height !== nextH) {
      minimapCanvas.width = nextW;
      minimapCanvas.height = nextH;
    }
  };

  const drawMinimap = (state: GameState) => {
    if (!minimapEnabled || !minimapCanvas || !minimapCtx) return;
    syncMinimapCanvas();
    const ctx = minimapCtx;
    const pulseNowMs = performance.now();
    const width = minimapCanvas.width;
    const height = minimapCanvas.height;
    const size = Math.min(width, height);
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = size / 2;
    const padding = radius * 0.12;
    const radarRadius = radius - padding * 0.92;
    const bloopAgeMs = pulseNowMs % 2000;
    const bloopVisible = bloopAgeMs <= 1500;
    const bloopProgress = bloopVisible ? (bloopAgeMs / 1500) : 1;
    const bloopFade = bloopVisible ? (1 - bloopProgress) : 0;

    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius - 1, 0, Math.PI * 2);
    ctx.clip();

    if (mobileSimplifiedMinimap) {
      ctx.fillStyle = '#16070a';
    } else {
      const bg = ctx.createRadialGradient(centerX, centerY, radius * 0.14, centerX, centerY, radius);
      bg.addColorStop(0, 'rgba(92,18,24,0.94)');
      bg.addColorStop(0.4, 'rgba(50,10,16,0.97)');
      bg.addColorStop(0.78, 'rgba(20,4,8,0.99)');
      bg.addColorStop(1, 'rgba(7,1,3,1)');
      ctx.fillStyle = bg;
    }
    ctx.fillRect(0, 0, width, height);

    const haze = ctx.createRadialGradient(centerX, centerY, radius * 0.12, centerX, centerY, radius * 0.98);
    haze.addColorStop(0, 'rgba(255, 82, 96, 0.08)');
    haze.addColorStop(0.62, 'rgba(128, 12, 26, 0.14)');
    haze.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = mobileSimplifiedMinimap ? 'rgba(192, 70, 88, 0.22)' : 'rgba(170, 52, 72, 0.2)';
    ctx.lineWidth = Math.max(1, radius * 0.012);
    const ringCount = mobileSimplifiedMinimap ? 2 : 3;
    for (let ring = 1; ring <= ringCount; ring++) {
      ctx.beginPath();
      ctx.arc(centerX, centerY, radarRadius * (ring / ringCount), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(centerX, padding * 0.4);
    ctx.lineTo(centerX, height - padding * 0.4);
    ctx.moveTo(padding * 0.4, centerY);
    ctx.lineTo(width - padding * 0.4, centerY);
    ctx.stroke();

    const plot = (x: number, y: number) => {
      const normalizedX = Math.max(-1, Math.min(1, (x / WORLD_WIDTH) * 2 - 1));
      const normalizedY = Math.max(-1, Math.min(1, (y / WORLD_HEIGHT) * 2 - 1));
      const squareRadius = Math.max(Math.abs(normalizedX), Math.abs(normalizedY));

      if (squareRadius <= 0.0001) {
        return { x: centerX, y: centerY };
      }

      const angle = Math.atan2(normalizedY, normalizedX);
      const radialDistance = squareRadius * radarRadius;
      return {
        x: centerX + Math.cos(angle) * radialDistance,
        y: centerY + Math.sin(angle) * radialDistance,
      };
    };

    const drawBloopPoint = (
      pt: { x: number; y: number },
      baseRadius: number,
      fillStyle: string,
      ringStyle: string,
      coreStyle: string,
    ) => {
      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, baseRadius, 0, Math.PI * 2);
      ctx.fill();

      if (bloopVisible) {
        ctx.save();
        ctx.globalAlpha = 0.18 + bloopFade * 0.5;
        ctx.fillStyle = coreStyle;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, baseRadius * (1.2 + bloopFade * 0.85), 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 0.1 + bloopFade * 0.62;
        ctx.strokeStyle = ringStyle;
        ctx.lineWidth = Math.max(1, baseRadius * (mobileSimplifiedMinimap ? 0.95 : 0.72));
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, baseRadius * (1.35 + bloopProgress * 3.4), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    };

    for (const enemy of Object.values(state.enemies || {})) {
      const pt = plot(enemy.x, enemy.y);
      const dotRadius = enemy.isBoss
        ? (mobileSimplifiedMinimap ? radius * 0.055 : radius * 0.05)
        : (mobileSimplifiedMinimap ? radius * 0.032 : radius * 0.028);
      drawBloopPoint(
        pt,
        dotRadius,
        enemy.isBoss ? '#ffb36e' : '#ff6f88',
        enemy.isBoss ? 'rgba(255, 196, 132, 0.98)' : 'rgba(255, 124, 160, 0.96)',
        enemy.isBoss ? 'rgba(255, 186, 118, 0.56)' : 'rgba(255, 112, 146, 0.46)'
      );
    }

    const localPlayer = state.players?.[playerId];
    if (localPlayer) {
      const pt = plot(localPlayer.x, localPlayer.y);
      drawBloopPoint(
        pt,
        mobileSimplifiedMinimap ? radius * 0.04 : radius * 0.034,
        '#ffe0cb',
        'rgba(255, 233, 216, 0.98)',
        'rgba(255, 188, 166, 0.44)'
      );

      ctx.strokeStyle = 'rgba(255, 238, 224, 0.94)';
      ctx.lineWidth = Math.max(1, radius * 0.014);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, mobileSimplifiedMinimap ? radius * 0.07 : radius * 0.055, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
    ctx.strokeStyle = mobileSimplifiedMinimap ? 'rgba(224,126,142,0.92)' : 'rgba(210,96,118,0.88)';
    ctx.lineWidth = Math.max(1.5, mobileSimplifiedMinimap ? radius * 0.026 : radius * 0.022);
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius - ctx.lineWidth * 0.5, 0, Math.PI * 2);
    ctx.stroke();
  };

  const updateMinimapVisibility = () => {
    gameScreen.classList.toggle('minimap-hidden', !minimapVisible);
    minimapCanvas?.parentElement?.toggleAttribute('hidden', !minimapVisible);
  };

  const updateHudToggleUi = () => {
    if (!hudToggleBtn) return;
    const showingHud = !hudCollapsed;
    hudToggleBtn.textContent = showingHud ? '✕ Close' : '☰ Menu';
    hudToggleBtn.setAttribute('aria-pressed', showingHud ? 'true' : 'false');
  };

  const syncResponsiveHudMode = () => {
    gameScreen.classList.toggle('compact-touch-hud', isTouchGame);
    gameScreen.classList.toggle('hud-collapsed', hudCollapsed);
    updateHudToggleUi();
  };

  const returnToCreepSelection = () => {
    client.disconnect();
    window.location.reload();
  };

  const setChatInputEnabled = (enabled: boolean) => {
    chatInput.disabled = !enabled;
    chatSend.disabled = !enabled;
    if (!enabled) chatInput.blur();
  };

  const updateSessionHud = (session?: SessionStateMeta) => {
    if (!sessionMapEl || !sessionPhaseEl || !sessionDifficultyEl) return;
    if (!session) {
      sessionMapEl.textContent = 'Awaiting survivors';
      sessionPhaseEl.textContent = '—';
      sessionDifficultyEl.textContent = '—';
      return;
    }

    const wave = session.bossPhase ? 'Boss phase' : `Horde ${session.hordeIndex}/3`;
    const phaseLabel = session.ascensionRemainingMs === null ? wave : 'Crimson Ascension';
    const mapLabel = session.mapName || session.mapId;
    sessionMapEl.textContent = `${mapLabel} · Cycle ${session.cycleCount}`;
    sessionPhaseEl.textContent = phaseLabel;
    sessionDifficultyEl.textContent = `Tier ${session.difficultyTier + 1}`;
  };

  const updateRankingHud = (ranking?: RankingEntry[]) => {
    if (!rankingListEl) return;
    rankingListEl.innerHTML = '';
    if (!ranking || ranking.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'No runs recorded';
      rankingListEl.appendChild(li);
      return;
    }

    ranking.slice(0, 5).forEach((entry, idx) => {
      const li = document.createElement('li');
      const rank = document.createElement('span');
      rank.className = 'rank';
      rank.textContent = `${idx + 1}.`;
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = entry.nickname;
      const score = document.createElement('span');
      score.className = 'score';
      score.textContent = `${entry.cycles} cycles`;
      li.appendChild(rank);
      li.appendChild(name);
      li.appendChild(score);
      rankingListEl.appendChild(li);
    });
  };

  const updatePvpToggleUi = () => {
    if (!pvpToggleBtn) return;
    const enabled = Boolean(latestLocalPlayer?.pvpEnabled);
    pvpToggleBtn.textContent = enabled ? '☠ PVP ON' : '☠ PVP OFF';
    pvpToggleBtn.classList.toggle('enabled', enabled);
    pvpToggleBtn.classList.toggle('disabled', !enabled);
    pvpToggleBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    pvpToggleBtn.disabled = localDeathActive;
  };

  const setDeathScreenActive = (active: boolean) => {
    localDeathActive = active;
    gameScreen.classList.toggle('death-active', active);
    if (deathOverlay) deathOverlay.style.display = active ? '' : 'none';
    inputHandler.setInputEnabled(!active);
    setChatInputEnabled(!active);
    updatePvpToggleUi();
  };

  const SetGhostMode = (active: boolean) => {
    isGhostMode = active;
    gameScreen.classList.toggle('ghost-mode', active);
  };

  const UpdateDeath = (isDead: boolean) => {
    if (!isDead && isGhostMode) SetGhostMode(false);
    const needsChoice = isDead && !isGhostMode;
    if (needsChoice !== localDeathActive) setDeathScreenActive(needsChoice);
  };

  const updateAbilityHud = () => {
    if (!abilityHud || abilitySlotEls.size === 0) return;
    const player = latestLocalPlayer;

    for (const slot of ABILITY_ORDER) {
      const root = abilitySlotEls.get(slot);
      if (!root) continue;

      if (slot === 'hidden') {
        const nameEl = root.querySelector('.slot-name') as HTMLDivElement | null;
        const abilityId = player?.hiddenAbilityId;
        if (nameEl) nameEl.textContent = abilityId ? HIDDEN_ABILITIES[abilityId].name : 'None yet';
      }

      const stateEl = root.querySelector('.slot-state') as HTMLDivElement | null;
      const fillEl = root.querySelector('.slot-fill') as HTMLDivElement | null;

      let stateText = 'Ready';
      let fillRatio = 0;
      let cls: 'ready' | 'cooling' | 'casting' = 'ready';

      if (player?.castState && player.castState.slot === slot) {
        const elapsed = Date.now() - player.castState.startedAtMs;
        const castDuration = Math.max(1, player.castState.castDurationMs);
        const progress = Math.max(0, Math.min(1, elapsed / castDuration));
        stateText = `Casting ${Math.round(progress * 100)}%`;
        fillRatio = 1 - progress;
        cls = 'casting';
      } else {
        const cooldown = player?.activeCooldowns?.[slot] ?? null;
        if (cooldown) {
          const remaining = Math.max(0, cooldown.expiresAtMs - Date.now());
          if (remaining > 0) {
            const total = Math.max(1, cooldown.durationMs);
            fillRatio = Math.max(0, Math.min(1, remaining / total));
            stateText = `${(remaining / 1000).toFixed(1)}s`;
            cls = 'cooling';
          }
        }
      }

      root.classList.remove('ready', 'cooling', 'casting');
      root.classList.add(cls);

      if (stateEl) stateEl.textContent = stateText;
      if (fillEl) fillEl.style.height = `${Math.round(fillRatio * 100)}%`;
      touchControls?.updateAbilityState(slot, {
        status: cls,
        text: stateText,
        fillRatio,
      });
    }
  };

  applyAbilityKeyLabels();
  syncResponsiveHudMode();
  updateMinimapVisibility();
  if (minimapEnabled) drawMinimap(initialState);

  if (TouchControls.isTouchDevice()) {
    gameScreen.classList.add('touch-ui-active');
    touchControls = new TouchControls(gameScreen, canvas, {
      onMove: (vector) => inputHandler.setMobileMoveVector(vector),
      onAttack: () => inputHandler.AttackNearest(),
      onDash: (direction) => inputHandler.DashTowards(direction),
      onCast: (slot, vector) => inputHandler.CastWithTouch(slot, vector),
      onUltimateHold: (isHolding) => inputHandler.HoldUltimate(isHolding),
    });
  }

  hudToggleBtn?.addEventListener('click', () => {
    hudCollapsed = !hudCollapsed;
    syncResponsiveHudMode();
  });

  pvpToggleBtn?.addEventListener('click', () => {
    if (localDeathActive) return;
    if (!latestLocalPlayer) return;
    client.sendPvpToggle(!latestLocalPlayer.pvpEnabled);
  });

  deathStayBtn?.addEventListener('click', () => {
    SetGhostMode(true);
    setDeathScreenActive(false);
  });
  deathExitBtn?.addEventListener('click', returnToCreepSelection);

  const lobbyScreen = new LobbyScreen(gameScreen, {
    SelectCreep: (design) => client.SelectCreep(design),
    SetPublic: (isPublic) => client.SetLobbyPublic(isPublic),
    Start: () => client.StartLobby(),
    Enter: () => client.EnterMatch(),
    Leave: returnToCreepSelection,
  });
  const tutorial = isTutorial ? new Tutorial(gameScreen, returnToCreepSelection) : null;
  if (tutorial) lobbyScreen.SetMinimized(true);
  const sounds = new GameSounds(playerId);
  const soundToggleBtn = document.getElementById('sound-toggle') as HTMLButtonElement;
  const ShowSoundState = () => {
    soundToggleBtn.textContent = sounds.IsMuted ? '♪ Sound OFF' : '♪ Sound ON';
    soundToggleBtn.setAttribute('aria-pressed', String(!sounds.IsMuted));
  };
  soundToggleBtn.addEventListener('click', () => {
    sounds.SetMuted(!sounds.IsMuted);
    ShowSoundState();
    soundToggleBtn.blur();
  });
  ShowSoundState();

  let hasSeenTouchHint = false;
  let rejoinRequest: LobbyRequest | null = null;
  client.OnLobbyUpdate(({ lobby, rankingTop }) => {
    const self = lobby.members.find(({ id }) => id === playerId);
    if (self) rejoinRequest = { nickname: self.nickname, creepDesign: self.design, code: lobby.code };
    lobbyScreen.Update(lobby, playerId);
    sounds.UpdateCountdown(lobby.countdownRemainingMs);
    updateRankingHud(rankingTop);
    if (hasSeenTouchHint || gameScreen.classList.contains('in-lobby')) return;
    hasSeenTouchHint = true;
    touchControls?.ShowHint();
  });
  client.OnGameOver(({ mapName, cycles }) => {
    const progress = cycles === 0 ? 'before clearing a map' : `after clearing ${cycles} ${cycles === 1 ? 'map' : 'maps'}`;
    gameOverResult.textContent = `Your team fell in ${mapName} ${progress}.`;
    gameOverOverlay.hidden = false;
    sounds.Play('game_over');
  });
  client.OnConnectionLost(() => {
    inputHandler.setInputEnabled(false);
    connectionOverlay.hidden = false;
  });
  document.getElementById('connection-rejoin-btn')?.addEventListener('click', () => {
    if (rejoinRequest) SaveRejoinRequest(rejoinRequest);
    window.location.reload();
  });
  document.getElementById('connection-exit-btn')?.addEventListener('click', returnToCreepSelection);
  // Ghosts watch without touching, and a phone that sleeps drops the connection.
  const KeepScreenOn = () => {
    if (!document.hidden) void navigator.wakeLock?.request('screen').catch(() => undefined);
  };
  KeepScreenOn();
  document.addEventListener('visibilitychange', KeepScreenOn);
  document.getElementById('game-over-btn')?.addEventListener('click', () => { gameOverOverlay.hidden = true; });

  const localPlayer = initialState.players[playerId];
  if (localPlayer) {
    latestLocalPlayer = localPlayer;
    inputHandler.SyncWithServer(localPlayer);
    updateLocalStatsHud(localPlayer);
    updateAbilityHud();
    updatePvpToggleUi();
  }
  updatePvpToggleUi();
  updateSessionHud(initialState.session);
  if (minimapEnabled) drawMinimap(initialState);
  inputHandler.updateObstacles(initialState.obstacles);
  const initialCount = document.getElementById('player-count');
  if (initialCount) initialCount.textContent = String(initialState.totalPlayers);

  let markFirstSnapshot = () => {};
  const firstSnapshot = new Promise<void>((resolve) => { markFirstSnapshot = resolve; });

  client.onGameStateUpdate((state) => {
    latestState = state;
    renderer.updateState(state);
    sounds.Update(state);
    updateSessionHud(state.session);
    if (minimapEnabled) drawMinimap(state);
    inputHandler.updateObstacles(state.obstacles);
    inputHandler.UpdateTargets(Object.values(state.enemies));
    const local = state.players[playerId];
    ascensionScreen.Update(local, state.session);
    if (local) {
      latestLocalPlayer = local;
      inputHandler.SyncWithServer(local);
      tutorial?.Update(local);
      UpdateDeath(local.isDead);
      touchControls?.SetUltimateHeld(local.design === 'bat');
      updateLocalStatsHud(local);
      updateAbilityHud();
      updatePvpToggleUi();
    } else if (localDeathActive) {
      // Keep the death overlay stable even if the local player is temporarily absent
      // from an update; exiting the session should be an explicit user action.
      latestLocalPlayer = null;
    }
    const count = document.getElementById('player-count');
    if (count) count.textContent = String(state.totalPlayers);
    markFirstSnapshot();
  });
  client.onChatMessage((playerId, nickname, text) => {
    addChatMessage(nickname, text);
    // show a chat bubble above the speaking player
    try { renderer.showChatBubble(playerId, text); } catch (err) { /* noop if unavailable */ }
  });

  // Chat UI
  const refreshChatToggleLabel = () => {
    if (!chatToggle) return;
    chatToggle.textContent = gameScreen.classList.contains('chat-open') ? 'Cerrar chat' : 'Chat';
  };

  if (isTouchGame) {
    gameScreen.classList.remove('chat-open');
    refreshChatToggleLabel();
    chatToggle?.addEventListener('click', () => {
      const willOpen = !gameScreen.classList.contains('chat-open');
      gameScreen.classList.toggle('chat-open', willOpen);
      refreshChatToggleLabel();
      if (willOpen) {
        chatInput.focus();
        chatInput.select();
      } else {
        chatInput.blur();
      }
    });
  }

  function sendChat(): void {
    if (localDeathActive) return;
    const text = chatInput.value.trim();
    if (text) {
      client.sendChat(text);
      chatInput.value = '';
      chatInput.focus();
      chatInput.select();
    }
  }

  chatSend.addEventListener('click', sendChat);

  // Global Enter: open (focus) chat when pressed anywhere. If chat already focused,
  // the input handler below decides whether to send or blur.
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (localDeathActive) return;
    const active = document.activeElement as HTMLElement | null;
    if (e.key === 'm' || e.key === 'M') {
      if (!minimapEnabled) return;
      if (active === chatInput) return;
      e.preventDefault();
      e.stopPropagation();
      minimapVisible = !minimapVisible;
      updateMinimapVisibility();
      return;
    }
    if (e.key !== 'Enter') return;
    if (active === chatInput) return; // let chat input handler handle it
    e.preventDefault();
    e.stopPropagation();
    chatInput.focus();
    chatInput.select();
  });

  // When typing in chat: Enter with text sends and keeps chat open; Enter with empty text blurs (closes)
  chatInput.addEventListener('keydown', (e: KeyboardEvent) => {
    if (localDeathActive) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      const val = chatInput.value.trim();
      if (val) sendChat(); else chatInput.blur();
    } else {
      // stop propagation so game input doesn't react while typing
      e.stopPropagation();
    }
  });

  // Adjust chat container when on-screen keyboard / visualViewport changes (mobile)
  const chatContainerEl = document.getElementById('chat-container') as HTMLElement | null;
  const visualViewport = (window as Window & { visualViewport?: VisualViewport }).visualViewport;
  function adjustChatForViewport() {
    if (!chatContainerEl) return;
    const vv = visualViewport;
    if (!vv) {
      chatContainerEl.style.bottom = '';
      return;
    }
    // Keyboard height approximated by difference between layout viewport and visualViewport
    const kbHeight = Math.max(0, window.innerHeight - vv.height);
    const baseBottom = gameScreen.classList.contains('touch-ui-active') ? 156 : 20;
    chatContainerEl.style.bottom = `${kbHeight + baseBottom}px`;
  }

  chatInput.addEventListener('focus', () => {
    if (isTouchGame) {
      gameScreen.classList.add('chat-open');
      refreshChatToggleLabel();
    }
    if (visualViewport) {
      adjustChatForViewport();
      visualViewport.addEventListener('resize', adjustChatForViewport);
      visualViewport.addEventListener('scroll', adjustChatForViewport);
    } else {
      // fallback: ensure chat is visible
      chatContainerEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  chatInput.addEventListener('blur', () => {
    if (visualViewport) {
      visualViewport.removeEventListener('resize', adjustChatForViewport);
      visualViewport.removeEventListener('scroll', adjustChatForViewport);
    }
    if (chatContainerEl) chatContainerEl.style.bottom = '';
    if (isTouchGame) {
      window.setTimeout(() => {
        gameScreen.classList.remove('chat-open');
        refreshChatToggleLabel();
      }, 120);
    }
  });

  const syncViewportLayout = () => {
    resizeCanvasToFit();
    renderer.syncCanvasMetrics();
    syncResponsiveHudMode();
    if (minimapEnabled) drawMinimap(latestState);
  };

  let resizeSettleA: number | null = null;
  let resizeSettleB: number | null = null;
  const handleViewportResize = () => {
    syncViewportLayout();
    requestLandscapeRetry();

    // Mobile browsers often update viewport in multiple passes during rotation.
    if (resizeSettleA !== null) window.clearTimeout(resizeSettleA);
    if (resizeSettleB !== null) window.clearTimeout(resizeSettleB);
    resizeSettleA = window.setTimeout(() => {
      syncViewportLayout();
    }, 120);
    resizeSettleB = window.setTimeout(() => {
      syncViewportLayout();
    }, 320);
  };

  window.addEventListener('resize', handleViewportResize);
  screen.orientation?.addEventListener?.('change', handleViewportResize);
  visualViewport?.addEventListener?.('resize', handleViewportResize);

  const landscapeRetryTimers = [0, 180, 520, 1100].map((delay) => window.setTimeout(() => {
    requestLandscapeRetry();
    handleViewportResize();
  }, delay));

  const retryLandscapeLock = () => {
    requestLandscapeRetry();
  };
  window.addEventListener('pointerdown', retryLandscapeLock, { once: true, passive: true });

  const abilityHudTimer = window.setInterval(updateAbilityHud, 80);

  renderer.setLocalPositionGetter(() => inputHandler.getPosition());
  renderer.startRenderLoop();

  // The second frame starts only after the first one, with the map and creeps, has been drawn.
  const firstRender = firstSnapshot.then(NextFrame).then(NextFrame);
  void ShowLoadingUntil([landscapeReady, firstRender], MATCH_LOAD_TIMEOUT_MS)
    .then(() => inputHandler.setInputEnabled(!localDeathActive));

  window.addEventListener('beforeunload', () => {
    touchControls?.destroy();
    cleanupOrientationState();
    document.body.classList.remove('game-active');
    window.removeEventListener('resize', handleViewportResize);
    screen.orientation?.removeEventListener?.('change', handleViewportResize);
    visualViewport?.removeEventListener?.('resize', handleViewportResize);
    for (const timer of landscapeRetryTimers) window.clearTimeout(timer);
    if (resizeSettleA !== null) window.clearTimeout(resizeSettleA);
    if (resizeSettleB !== null) window.clearTimeout(resizeSettleB);
    if (isTouchGame) {
      gameScreen.removeEventListener('gesturestart', preventSafariGesture as EventListener);
      gameScreen.removeEventListener('gesturechange', preventSafariGesture as EventListener);
      gameScreen.removeEventListener('gestureend', preventSafariGesture as EventListener);
      gameScreen.removeEventListener('touchstart', preventMultiTouchZoom);
      gameScreen.removeEventListener('touchmove', preventMultiTouchZoom);
      gameScreen.removeEventListener('touchend', preventDoubleTapZoom);
    }
    window.clearInterval(abilityHudTimer);
  });
}

function updateLocalStatsHud(player: Player): void {
  const creepEl = document.getElementById('stat-creep');
  const hpEl = document.getElementById('stat-hp');
  const damageEl = document.getElementById('stat-dmg');
  const speedEl = document.getElementById('stat-spd');
  const dodgeEl = document.getElementById('stat-dodge');

  if (creepEl) creepEl.textContent = player.design;
  if (hpEl) hpEl.textContent = `${Math.max(0, Math.round(player.health))}/${Math.round(player.maxHealth)}`;
  if (damageEl) damageEl.textContent = String(Math.round(player.statDamage * player.damageMultiplier));
  if (speedEl) speedEl.textContent = String(Math.round(player.statSpeed));
  if (dodgeEl) dodgeEl.textContent = String(player.statDodge);

  const ascensionsEl = document.getElementById('stat-ascensions');
  if (!ascensionsEl) return;
  ascensionsEl.textContent = DescribeEnhancements(player.enhancements);
}

function addChatMessage(nickname: string, text: string): void {
  const messages = document.getElementById('chat-messages')!;
  const div = document.createElement('div');
  div.className = 'chat-msg';
  div.innerHTML = `<span class="sender">${escapeHtml(nickname)}:</span> <span class="text">${escapeHtml(text)}</span>`;
  messages.appendChild(div);
  // Keep only last 50 messages
  while (messages.children.length > 50) {
    messages.removeChild(messages.firstChild!);
  }
  messages.scrollTop = messages.scrollHeight;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

main();
