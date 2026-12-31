import { CreepsShowcase } from './creepsShowcase';
import { isTouchDevice } from '../domains/controls/device';
import { isCreepDesign, type CreepDesign } from '../../../shared/src/creeps';
import { LobbySummary, MAX_LOBBY_PLAYERS, RankingEntry } from '../../../shared/src/types';

type LoginScreenOptions = {
  soundtrackUrl?: string;
};

// Without a code, the player opens a new lobby.
export type LobbyRequest = { nickname: string; creepDesign: CreepDesign; code: string | null; isTutorial?: boolean };

export class LoginScreen {
  private screen: HTMLDivElement;
  private nicknameInput: HTMLInputElement;
  private createBtn: HTMLButtonElement;
  private joinBtn: HTMLButtonElement;
  private tutorialBtn: HTMLButtonElement;
  private codeInput: HTMLInputElement;
  private creepControlsEl: HTMLDivElement;
  private selectedCreepWrapEl: HTMLDivElement;
  private selectedCreepEl: HTMLSpanElement;
  private lobbyListEl: HTMLUListElement;
  private shownLobbies = '';
  private isLoading = false;
  private rankingListEl: HTMLUListElement;
  private errorMsg: HTMLDivElement;
  private enterCb?: (request: LobbyRequest) => void;
  private showcase?: CreepsShowcase;
  private selectedCreep: CreepDesign | null;
  private soundtrack?: HTMLAudioElement;
  private soundtrackUrl?: string;
  private soundtrackUnlockHandler?: () => void;
  private soundtrackUnlockListenersBound = false;

  constructor(options: LoginScreenOptions = {}) {
    this.screen = document.getElementById('login-screen') as HTMLDivElement;
    this.nicknameInput = document.getElementById('nickname-input') as HTMLInputElement;
    this.createBtn = document.getElementById('create-btn') as HTMLButtonElement;
    this.joinBtn = document.getElementById('join-btn') as HTMLButtonElement;
    this.tutorialBtn = document.getElementById('tutorial-btn') as HTMLButtonElement;
    this.codeInput = document.getElementById('code-input') as HTMLInputElement;
    this.creepControlsEl = document.getElementById('creep-controls') as HTMLDivElement;
    this.selectedCreepWrapEl = document.getElementById('selected-creep-wrap') as HTMLDivElement;
    this.selectedCreepEl = document.getElementById('selected-creep') as HTMLSpanElement;
    this.lobbyListEl = document.getElementById('login-lobby-list') as HTMLUListElement;
    this.rankingListEl = document.getElementById('login-ranking-list') as HTMLUListElement;
    this.errorMsg = document.getElementById('error-msg') as HTMLDivElement;
    this.selectedCreep = null;

    this.setupSoundtrack(options.soundtrackUrl);

    this.createBtn.addEventListener('click', () => this.Enter(null));
    this.joinBtn.addEventListener('click', () => this.JoinWithCode());
    this.tutorialBtn.addEventListener('click', () => this.StartTutorial());
    this.nicknameInput.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') this.Enter(null);
    });
    this.codeInput.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') this.JoinWithCode();
    });
    // start the creeps preview showcase (will no-op if container missing)
    this.showcase = new CreepsShowcase();
    this.showcase.onSelect((design: CreepDesign) => {
      if (!isCreepDesign(design)) return;
      this.playSoundtrack();
      this.selectedCreep = design;
      this.setError('');
      this.applySelectedCreep();
    });
    this.applySelectedCreep();
    this.UpdateLobbies([], []);
  }

  FocusNickname(): void {
    // Avoid auto-focusing the nickname input on touch devices (prevents keyboard from popping up)
    if (!isTouchDevice()) this.nicknameInput.focus();
  }

  async LoadSoundtrack(): Promise<void> {
    if (!this.soundtrackUrl) return;
    let source = this.soundtrackUrl;
    try {
      const response = await fetch(this.soundtrackUrl);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      source = URL.createObjectURL(await response.blob());
    } catch (err) {
      console.warn('Soundtrack preload failed, streaming it instead:', err);
    }
    // The player may have joined a match while this was downloading.
    if (!this.soundtrack) {
      URL.revokeObjectURL(source);
      return;
    }
    this.soundtrack.src = source;
    this.playSoundtrack();
  }

  private applySelectedCreep(): void {
    this.creepControlsEl.hidden = this.selectedCreep === null;
    this.selectedCreepWrapEl.hidden = this.selectedCreep === null;
    this.selectedCreepEl.textContent = this.selectedCreep ?? '';
    this.showcase?.setSelectedDesign(this.selectedCreep);
  }

  private JoinWithCode(): void {
    const code = this.codeInput.value.trim();
    if (code) this.Enter(code);
    else this.setError('Please enter a lobby code.');
  }

  // Runs in a private lobby of its own, so neither a nickname nor a creep is needed.
  private StartTutorial(): void {
    if (this.isLoading) return;
    this.enterCb?.({
      nickname: this.nicknameInput.value.trim() || 'Player',
      creepDesign: this.selectedCreep ?? 'cat',
      code: null,
      isTutorial: true,
    });
  }

  private Enter(code: string | null): void {
    if (this.isLoading) return;
    const nickname = this.nicknameInput.value.trim();
    if (!nickname) {
      this.setError('Please enter a nickname.');
      return;
    }
    if (!this.selectedCreep) {
      this.setError('Please select a creep.');
      return;
    }
    this.enterCb?.({ nickname, creepDesign: this.selectedCreep, code });
  }

  OnEnter(cb: (request: LobbyRequest) => void): void {
    this.enterCb = cb;
  }

  setLoading(loading: boolean): void {
    this.isLoading = loading;
    this.joinBtn.disabled = loading;
    this.tutorialBtn.disabled = loading;
    this.createBtn.disabled = loading;
    this.createBtn.textContent = loading ? 'Connecting...' : 'Create a lobby';
  }

  setError(msg: string): void {
    this.errorMsg.textContent = msg;
  }

  UpdateLobbies(lobbies: LobbySummary[], ranking: RankingEntry[]): void {
    this.ShowLobbies(lobbies);
    this.rankingListEl.innerHTML = '';
    if (!ranking || ranking.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'No runs recorded';
      this.rankingListEl.appendChild(li);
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
      this.rankingListEl.appendChild(li);
    });
  }

  private ShowLobbies(lobbies: LobbySummary[]): void {
    // Rebuilding an unchanged list would swallow clicks and lose the keyboard focus.
    const shown = JSON.stringify(lobbies.map(({ match, ...lobby }) => [lobby, match?.mapName, match?.cycleCount, match?.hordeIndex, match?.bossPhase]));
    if (shown === this.shownLobbies) return;
    this.shownLobbies = shown;

    this.lobbyListEl.replaceChildren(...lobbies.map((lobby) => {
      const { code, masterNickname, players, match } = lobby;
      const item = document.createElement('li');
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = `${masterNickname} (${players}/${MAX_LOBBY_PLAYERS})`;
      const progress = document.createElement('span');
      progress.className = 'score';
      const wave = match?.bossPhase ? 'Boss' : `Horde ${match?.hordeIndex}/3`;
      progress.textContent = match ? `Cycle ${match.cycleCount} · ${match.mapName} · ${wave}` : 'Gathering';
      const join = document.createElement('button');
      join.type = 'button';
      join.className = 'lobby-button';
      join.textContent = players < MAX_LOBBY_PLAYERS ? 'Join' : 'Full';
      join.disabled = players >= MAX_LOBBY_PLAYERS;
      join.setAttribute('aria-label', `Join the lobby of ${masterNickname}`);
      join.addEventListener('click', () => this.Enter(code));
      item.append(name, join, progress);
      return item;
    }));
    if (lobbies.length > 0) return;
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = 'No public lobbies right now';
    this.lobbyListEl.append(empty);
  }

  hide(): void {
    // stop preview animation and hide the screen
    this.showcase?.stop();
    this.teardownSoundtrack();
    document.body.classList.remove('login-active');
    this.screen.style.display = 'none';
  }

  private setupSoundtrack(soundtrackUrl?: string): void {
    if (!soundtrackUrl) return;

    this.soundtrackUrl = soundtrackUrl;
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0.38;
    this.soundtrack = audio;

    this.soundtrackUnlockHandler = () => this.playSoundtrack();
    document.addEventListener('pointerdown', this.soundtrackUnlockHandler, { passive: true });
    document.addEventListener('keydown', this.soundtrackUnlockHandler);
    this.soundtrackUnlockListenersBound = true;
  }

  private playSoundtrack(): void {
    if (!this.soundtrack?.src) return;
    if (!this.soundtrack.paused) {
      this.clearSoundtrackUnlockListeners();
      return;
    }

    void this.soundtrack.play()
      .then(() => {
        this.clearSoundtrackUnlockListeners();
      })
      .catch(() => {
        // Ignore autoplay rejections; the next user interaction will retry.
      });
  }

  private clearSoundtrackUnlockListeners(): void {
    if (!this.soundtrackUnlockListenersBound || !this.soundtrackUnlockHandler) return;
    document.removeEventListener('pointerdown', this.soundtrackUnlockHandler);
    document.removeEventListener('keydown', this.soundtrackUnlockHandler);
    this.soundtrackUnlockListenersBound = false;
    this.soundtrackUnlockHandler = undefined;
  }

  private teardownSoundtrack(): void {
    this.clearSoundtrackUnlockListeners();
    if (!this.soundtrack) return;
    this.soundtrack.pause();
    this.soundtrack.currentTime = 0;
    URL.revokeObjectURL(this.soundtrack.src);
    this.soundtrack.src = '';
    this.soundtrack.load();
    this.soundtrack = undefined;
  }
}
