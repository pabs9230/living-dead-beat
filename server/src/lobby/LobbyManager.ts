import { randomInt } from 'crypto';
import { LobbyError, LobbySummary, Player, RankingEntry, ServerToClientEvent } from '../../../shared/src/types';
import { readRankingTop, recordCyclesForPlayers } from '../ranking';
import { Lobby, LobbyServices } from './Lobby';
import { PlayerProfile } from './player_factory';

const MAX_LOBBIES = 20;
const MAX_LISTED_LOBBIES = 10;
const CODE_LENGTH = 5;
// Without 0/O and 1/I/L, which are easy to confuse when read aloud.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// Registry of every open lobby, by code and by player.
export class LobbyManager implements LobbyServices {
	private readonly lobbies = new Map<string, Lobby>();
	private readonly lobbyByPlayer = new Map<string, Lobby>();
	private rankingTop = readRankingTop();

	constructor(
		readonly Send: (playerId: string, event: ServerToClientEvent) => void,
		private readonly recordCycles = recordCyclesForPlayers,
	) {}

	Get(playerId: string): Lobby | undefined {
		return this.lobbyByPlayer.get(playerId);
	}

	Create(profile: PlayerProfile): LobbyError | null {
		if (this.lobbies.size >= MAX_LOBBIES) return 'server_full';
		const lobby = new Lobby(this.CreateCode(), this);
		this.lobbies.set(lobby.code, lobby);
		return this.Join(lobby.code, profile);
	}

	Join(code: string, profile: PlayerProfile): LobbyError | null {
		const lobby = this.lobbies.get(code.trim().toUpperCase());
		if (!lobby) return 'not_found';
		if (lobby.IsFull) return 'lobby_full';
		this.lobbyByPlayer.set(profile.id, lobby);
		lobby.Add(profile);
		return null;
	}

	Leave(playerId: string): void {
		const lobby = this.lobbyByPlayer.get(playerId);
		if (!lobby) return;
		this.lobbyByPlayer.delete(playerId);
		lobby.Remove(playerId);
		if (lobby.Size === 0) this.lobbies.delete(lobby.code);
	}

	Tick(): void {
		for (const lobby of this.lobbies.values()) lobby.Tick();
	}

	SendList(playerIds: Iterable<string>): void {
		const event: ServerToClientEvent = { type: 'lobby_list', lobbies: this.GetPublicLobbies(), rankingTop: this.rankingTop };
		for (const id of playerIds) {
			if (!this.lobbyByPlayer.has(id)) this.Send(id, event);
		}
	}

	RecordRun(players: Player[], cycles: number): void {
		this.rankingTop = this.recordCycles(players.map(({ nickname }) => ({ nickname, cycles })));
	}

	GetRankingTop(): RankingEntry[] {
		return this.rankingTop;
	}

	// Ongoing matches first, the ones with more cleared maps on top.
	private GetPublicLobbies(): LobbySummary[] {
		const GetProgress = ({ match }: LobbySummary) => match ? match.cycleCount * 10 + match.hordeIndex + (match.bossPhase ? 1 : 0) : -1;
		return [...this.lobbies.values()]
			.filter((lobby) => lobby.IsPublic)
			.map((lobby) => lobby.GetSummary())
			.sort((a, b) => GetProgress(b) - GetProgress(a))
			.slice(0, MAX_LISTED_LOBBIES);
	}

	private CreateCode(): string {
		let code = '';
		while (code.length < CODE_LENGTH) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
		return this.lobbies.has(code) ? this.CreateCode() : code;
	}
}
