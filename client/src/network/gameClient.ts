import {
  ServerToClientEvent, ClientToServerEvent, GameState, CreepDesign, AbilitySlot, GameOverEvent, LobbyError, LobbyListEvent, LobbyUpdateEvent,
} from '../../../shared/src/types';

type ConnectedCallback = () => void;
type JoinSuccessCallback = (playerId: string, state: GameState) => void;
type GameStateCallback = (state: GameState) => void;
type ChatCallback = (playerId: string, nickname: string, text: string, timestamp: number) => void;
type LobbyListCallback = (event: LobbyListEvent) => void;
type LobbyUpdateCallback = (event: LobbyUpdateEvent) => void;
type LobbyErrorCallback = (reason: LobbyError) => void;
type GameOverCallback = (event: GameOverEvent) => void;
type ConnectionLostCallback = () => void;

const MAX_SILENT_SECONDS = 8;

export class GameClient {
  private ws: WebSocket;
  private connectedCb?: ConnectedCallback;
  private joinSuccessCb?: JoinSuccessCallback;
  private gameStateCb?: GameStateCallback;
  private chatCb?: ChatCallback;
  private lobbyListCb?: LobbyListCallback;
  private lobbyUpdateCb?: LobbyUpdateCallback;
  private lobbyErrorCb?: LobbyErrorCallback;
  private gameOverCb?: GameOverCallback;
  private connectionLostCb?: ConnectionLostCallback;
  private silentSeconds = 0;
  private readonly silenceTimer: number;

  constructor(url: string) {
    this.ws = new WebSocket(url);

    this.ws.addEventListener('open', () => {
      this.connectedCb?.();
    });

    this.ws.addEventListener('message', (event: MessageEvent) => {
      this.silentSeconds = 0;
      try {
        const msg = JSON.parse(event.data as string) as ServerToClientEvent;
        this.handleMessage(msg);
      } catch (err) {
        console.error('Failed to parse server message:', err);
      }
    });

    this.ws.addEventListener('close', () => this.LoseConnection());
    // The server always talks at least once per second, and a dropped network does not always close the socket.
    this.silenceTimer = window.setInterval(() => {
      if (++this.silentSeconds >= MAX_SILENT_SECONDS) this.LoseConnection();
    }, 1000);
  }

  private LoseConnection(): void {
    const NotifyLost = this.connectionLostCb;
    this.disconnect();
    NotifyLost?.();
  }

  private handleMessage(msg: ServerToClientEvent): void {
    switch (msg.type) {
      case 'join_success':
        this.joinSuccessCb?.(msg.playerId, msg.state);
        break;
      case 'game_state_update':
        this.gameStateCb?.(msg.state);
        break;
      case 'chat_broadcast':
        this.chatCb?.(msg.playerId, msg.nickname, msg.text, msg.timestamp);
        break;
      case 'lobby_list':
        this.lobbyListCb?.(msg);
        break;
      case 'lobby_update':
        this.lobbyUpdateCb?.(msg);
        break;
      case 'lobby_error':
        this.lobbyErrorCb?.(msg.reason);
        break;
      case 'game_over':
        this.gameOverCb?.(msg);
        break;
    }
  }

  CreateLobby(nickname: string, creepDesign: CreepDesign): void {
    this.send({ type: 'lobby_create', nickname, creepDesign });
  }

  JoinLobby(code: string, nickname: string, creepDesign: CreepDesign): void {
    this.send({ type: 'lobby_join', code, nickname, creepDesign });
  }

  SelectCreep(creepDesign: CreepDesign): void {
    this.send({ type: 'lobby_select_creep', creepDesign });
  }

  SetLobbyPublic(isPublic: boolean): void {
    this.send({ type: 'lobby_set_public', isPublic });
  }

  StartLobby(): void {
    this.send({ type: 'lobby_start' });
  }

  EnterMatch(): void {
    this.send({ type: 'lobby_enter' });
  }

  sendMove(x: number, y: number, epoch: number): void {
    this.send({ type: 'player_move', x, y, epoch });
  }

  sendAttack(x?: number, y?: number): void {
    this.send({ type: 'player_attack', x, y });
  }

  sendDodgeTo(x: number, y: number): void {
    this.send({ type: 'player_dodge', x, y });
  }

  sendChat(text: string): void {
    this.send({ type: 'chat_message', text });
  }

  sendAbilityCast(slot: AbilitySlot, x?: number, y?: number): void {
    this.send({ type: 'ability_cast', slot, x, y });
  }

  sendAbilityHold(slot: AbilitySlot, isHolding: boolean, x?: number, y?: number): void {
    this.send({ type: 'ability_hold', slot, isHolding, x, y });
  }

  SendAscensionPick(cardIndex: number): void {
    this.send({ type: 'ascension_pick', cardIndex });
  }

  sendPvpToggle(enabled: boolean): void {
    this.send({ type: 'player_toggle_pvp', enabled });
  }

  disconnect(): void {
    window.clearInterval(this.silenceTimer);
    this.connectionLostCb = undefined;
    this.ws.close();
  }

  private send(event: ClientToServerEvent): void {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(event));
    }
  }

  onConnected(cb: ConnectedCallback): void { this.connectedCb = cb; }
  onJoinSuccess(cb: JoinSuccessCallback): void { this.joinSuccessCb = cb; }
  onGameStateUpdate(cb: GameStateCallback): void { this.gameStateCb = cb; }
  onChatMessage(cb: ChatCallback): void { this.chatCb = cb; }
  OnLobbyList(cb: LobbyListCallback): void { this.lobbyListCb = cb; }
  OnLobbyUpdate(cb: LobbyUpdateCallback): void { this.lobbyUpdateCb = cb; }
  OnLobbyError(cb: LobbyErrorCallback): void { this.lobbyErrorCb = cb; }
  OnGameOver(cb: GameOverCallback): void { this.gameOverCb = cb; }
  OnConnectionLost(cb: ConnectionLostCallback): void { this.connectionLostCb = cb; }
}
