import { CreepsShowcase } from './creepsShowcase';
import { isTouchDevice } from '../domains/controls/device';
import { isCreepDesign, type CreepDesign } from '../../../shared/src/creeps';
import { RankingEntry, SessionStateMeta } from '../../../shared/src/types';

type LoginScreenOptions = {
  soundtrackUrl?: string;
};

export class LoginScreen {
  private screen: HTMLDivElement;
  private nicknameInput: HTMLInputElement;
  private joinBtn: HTMLButtonElement;
  private creepControlsEl: HTMLDivElement;
  private selectedCreepWrapEl: HTMLDivElement;
  private selectedCreepEl: HTMLSpanElement;
  private lobbyCountEl: HTMLSpanElement;
  private lobbyCycleEl: HTMLSpanElement;
  private rankingListEl: HTMLUListElement;
  private errorMsg: HTMLDivElement;
  private joinCb?: (nickname: string, creepDesign: CreepDesign) => void;
  private showcase?: CreepsShowcase;
  private selectedCreep: CreepDesign | null;
  private soundtrack?: HTMLAudioElement;
  private soundtrackUrl?: string;
  private soundtrackUnlockHandler?: () => void;
  private soundtrackUnlockListenersBound = false;

  constructor(options: LoginScreenOptions = {}) {
    this.screen = document.getElementById('login-screen') as HTMLDivElement;
    this.nicknameInput = document.getElementById('nickname-input') as HTMLInputElement;
    this.joinBtn = document.getElementById('join-btn') as HTMLButtonElement;
    this.creepControlsEl = document.getElementById('creep-controls') as HTMLDivElement;
    this.selectedCreepWrapEl = document.getElementById('selected-creep-wrap') as HTMLDivElement;
    this.selectedCreepEl = document.getElementById('selected-creep') as HTMLSpanElement;
    this.lobbyCountEl = document.getElementById('login-lobby-count') as HTMLSpanElement;
    this.lobbyCycleEl = document.getElementById('login-lobby-cycle') as HTMLSpanElement;
    this.rankingListEl = document.getElementById('login-ranking-list') as HTMLUListElement;
    this.errorMsg = document.getElementById('error-msg') as HTMLDivElement;
    this.selectedCreep = null;

    this.setupSoundtrack(options.soundtrackUrl);

    this.joinBtn.addEventListener('click', () => this.handleJoin());
    this.nicknameInput.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') this.handleJoin();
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
    this.updateLobbyState();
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

  private handleJoin(): void {
    const nickname = this.nicknameInput.value.trim();
    if (!nickname) {
      this.setError('Please enter a nickname.');
      return;
    }
    if (!this.selectedCreep) {
      this.setError('Please select a creep.');
      return;
    }
    this.joinCb?.(nickname, this.selectedCreep);
  }

  onJoin(cb: (nickname: string, creepDesign: CreepDesign) => void): void {
    this.joinCb = cb;
  }

  setLoading(loading: boolean): void {
    this.joinBtn.disabled = loading;
    this.joinBtn.textContent = loading ? 'Connecting...' : 'Enter the Night';
  }

  setError(msg: string): void {
    this.errorMsg.textContent = msg;
  }

  updateLobbyState(state?: { totalPlayers?: number; session?: SessionStateMeta; rankingTop?: RankingEntry[] }): void {
    const totalPlayers = state?.totalPlayers ?? 0;
    const session = state?.session;
    const ranking = state?.rankingTop;

    this.lobbyCountEl.textContent = `${totalPlayers}/10`;
    this.lobbyCycleEl.textContent = session ? `Cycle ${session.cycleCount}` : 'Awaiting survivors';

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
