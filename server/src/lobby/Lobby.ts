import {
	CreepDesign, LobbyMember, LobbyPhase, LobbySummary, LobbyView, MAX_LOBBY_PLAYERS, Player, RankingEntry, ServerToClientEvent,
} from '../../../shared/src/types';
import { GameStateManager } from '../gameState';
import { CreatePlayer, PlayerProfile } from './player_factory';

const COUNTDOWN_MS = 10000;
const VIEW_INTERVAL_TICKS = 5;

type Member = PlayerProfile & { grantedPicks: number };

export interface LobbyServices {
	Send(playerId: string, event: ServerToClientEvent): void;
	RecordRun(players: Player[], cycles: number): void;
	GetRankingTop(): RankingEntry[];
}

// Everyone is either in the room or in the match. The match only exists while it is being played.
export class Lobby {
	private readonly members = new Map<string, Member>();
	private readonly room = new GameStateManager(true);
	private match: GameStateManager | null = null;
	private countdownEndsAtMs: number | null = null;
	private isPublic = false;
	private ticks = 0;

	constructor(readonly code: string, private readonly services: LobbyServices) {}

	get IsPublic(): boolean {
		return this.isPublic;
	}

	get Size(): number {
		return this.members.size;
	}

	get IsFull(): boolean {
		return this.members.size >= MAX_LOBBY_PLAYERS;
	}

	// Members keep their order of arrival, so the oldest one inherits the lobby.
	private get masterId(): string {
		return this.members.keys().next().value ?? '';
	}

	private get phase(): LobbyPhase {
		if (this.match) return 'playing';
		return this.countdownEndsAtMs === null ? 'waiting' : 'countdown';
	}

	GetMemberIds(): string[] {
		return [...this.members.keys()];
	}

	GetGame(playerId: string): GameStateManager {
		return this.match?.getPlayer(playerId) ? this.match : this.room;
	}

	Add(profile: PlayerProfile): void {
		const member = { ...profile, grantedPicks: 0 };
		this.members.set(member.id, member);
		this.PlaceInRoom(member);
		this.services.Send(member.id, {
			type: 'join_success', playerId: member.id, state: this.room.getVisibleStateForPlayer(member.id),
		});
		this.SendView();
	}

	Remove(playerId: string): void {
		this.GetGame(playerId).removePlayer(playerId);
		this.members.delete(playerId);
		this.SendView();
	}

	SelectCreep(playerId: string, design: CreepDesign): void {
		const member = this.members.get(playerId);
		if (!member || !this.room.getPlayer(playerId)) return;
		member.design = design;
		this.PlaceInRoom(member);
		this.SendView();
	}

	SetPublic(playerId: string, isPublic: boolean): void {
		if (playerId !== this.masterId) return;
		this.isPublic = isPublic;
		this.SendView();
	}

	Start(playerId: string): void {
		if (playerId !== this.masterId || this.phase !== 'waiting') return;
		this.countdownEndsAtMs = Date.now() + COUNTDOWN_MS;
		this.SendView();
	}

	EnterMatch(playerId: string): void {
		const player = this.room.getPlayer(playerId);
		if (!this.match || !player || player.pendingPicks > 0) return;
		this.room.removePlayer(playerId);
		player.health = player.maxHealth;
		player.activeStatuses = [];
		player.castState = null;
		this.PlaceInGame(this.match, player, player.moveEpoch + 1);
		this.SendView();
	}

	Tick(): void {
		if (this.countdownEndsAtMs !== null && Date.now() >= this.countdownEndsAtMs) this.StartMatch();
		if (this.room.getPlayerCount() > 0) this.room.incrementTick();
		if (this.match) {
			this.match.incrementTick();
			if (this.match.HasSurvivors()) this.GrantMissedPicks(this.match);
			else this.EndMatch(this.match);
		}
		this.SendState();
		if (++this.ticks % VIEW_INTERVAL_TICKS === 0) this.SendView();
	}

	SendState(): void {
		for (const id of this.members.keys()) {
			this.services.Send(id, { type: 'game_state_update', state: this.GetGame(id).getVisibleStateForPlayer(id) });
		}
	}

	GetSummary(): LobbySummary {
		return {
			code: this.code,
			masterNickname: this.members.get(this.masterId)?.nickname ?? '',
			players: this.members.size,
			match: this.match?.buildSessionMeta() ?? null,
		};
	}

	GetView(): LobbyView {
		return {
			code: this.code,
			isPublic: this.isPublic,
			phase: this.phase,
			masterId: this.masterId,
			countdownRemainingMs: this.countdownEndsAtMs === null ? null : Math.max(0, this.countdownEndsAtMs - Date.now()),
			members: [...this.members.values()].map((member) => this.DescribeMember(member)),
			match: this.match?.buildSessionMeta() ?? null,
		};
	}

	private DescribeMember({ id, nickname, design }: Member): LobbyMember {
		const game = this.GetGame(id);
		const player = game.getPlayer(id);
		const matchStatus = player?.isDead ? 'ghost' : 'alive';
		return {
			id,
			nickname,
			design,
			status: game === this.room ? 'room' : matchStatus,
			hiddenAbilityId: player?.hiddenAbilityId ?? null,
			enhancements: player?.enhancements ?? {},
			pendingPicks: player?.pendingPicks ?? 0,
		};
	}

	private SendView(): void {
		const event: ServerToClientEvent = { type: 'lobby_update', lobby: this.GetView(), rankingTop: this.services.GetRankingTop() };
		for (const id of this.members.keys()) this.services.Send(id, event);
	}

	private StartMatch(): void {
		this.countdownEndsAtMs = null;
		const match = new GameStateManager();
		match.OnMapCleared = (players, cycles) => this.services.RecordRun(players, cycles);
		this.match = match;
		for (const member of this.members.values()) {
			const epoch = this.LeaveGame(this.room, member.id);
			this.PlaceInGame(match, CreatePlayer(member, epoch), epoch);
		}
		this.SendView();
	}

	private EndMatch(match: GameStateManager): void {
		const { mapName, cycleCount } = match.buildSessionMeta();
		for (const member of this.members.values()) {
			if (match.getPlayer(member.id)) this.services.Send(member.id, { type: 'game_over', mapName, cycles: cycleCount });
			this.PlaceInRoom(member);
		}
		this.match = null;
		this.SendView();
	}

	private GrantMissedPicks(match: GameStateManager): void {
		for (const member of this.members.values()) {
			const missedPicks = match.AscensionCount - member.grantedPicks;
			if (missedPicks <= 0 || !this.room.getPlayer(member.id)) continue;
			this.room.GrantPicks(member.id, missedPicks, match.AscensionCount);
			member.grantedPicks = match.AscensionCount;
		}
	}

	// Gives the member a fresh creep, in the same spot when they were already in the room.
	private PlaceInRoom(member: Member): void {
		const previous = this.room.getPlayer(member.id);
		const epoch = this.LeaveGame(this.GetGame(member.id), member.id);
		member.grantedPicks = 0;
		this.PlaceInGame(this.room, CreatePlayer(member, epoch), epoch, previous);
	}

	private LeaveGame(game: GameStateManager, playerId: string): number {
		const epoch = game.getPlayer(playerId)?.moveEpoch ?? 0;
		game.removePlayer(playerId);
		return epoch + 1;
	}

	private PlaceInGame(game: GameStateManager, player: Player, moveEpoch: number, spot = game.findSpawnPosition()): void {
		game.addPlayer(Object.assign(player, { x: spot.x, y: spot.y, moveEpoch }));
		if (game === this.match) game.GrantEntryImmunity(player);
	}
}
