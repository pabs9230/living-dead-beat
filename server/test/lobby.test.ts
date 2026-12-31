import assert from 'assert';
import { LobbyView, ServerToClientEvent } from '../../shared/src/types';
import { LobbyManager } from '../src/lobby/LobbyManager';
import { handleClientMessage } from '../src/messageHandler';

let clock = 1_000_000;
Date.now = () => clock;

const inbox: Array<{ playerId: string; event: ServerToClientEvent }> = [];
const runs: Array<{ nickname: string; cycles: number }> = [];
const lobbies = new LobbyManager(
	(playerId, event) => inbox.push({ playerId, event }),
	(entries) => {
		runs.push(...entries);
		return [];
	},
);

function Advance(durationMs: number): void {
	for (let elapsed = 0; elapsed < durationMs; elapsed += 50) {
		clock += 50;
		lobbies.Tick();
	}
}

function Join(id: string, code: string): string | null {
	return lobbies.Join(code, { id, nickname: id, design: 'cat' });
}

function GetView(): LobbyView {
	return lobbies.Get('ana')!.GetView();
}

function GetMatch() {
	return lobbies.Get('ana')!.GetGame('ana');
}

function ClearWave(): void {
	GetMatch().getState().enemies = {};
	Advance(50);
}

assert.strictEqual(lobbies.Create({ id: 'ana', nickname: 'ana', design: 'medusa' }), null);
const { code } = GetView();
assert.match(code, /^[A-Z2-9]{5}$/);
assert.strictEqual(Join('bob', 'nope'), 'not_found');
assert.strictEqual(Join('bob', ` ${code.toLowerCase()} `), null);

// Only the master opens and starts the lobby
const lobby = lobbies.Get('ana')!;
lobby.SetPublic('bob', true);
lobby.Start('bob');
assert.strictEqual(GetView().isPublic, false);
assert.strictEqual(GetView().phase, 'waiting');
lobby.SetPublic('ana', true);
lobbies.SendList(['stranger', 'bob']);
const lists = inbox.filter(({ event }) => event.type === 'lobby_list');
assert.deepStrictEqual(lists.map(({ playerId }) => playerId), ['stranger']);

// The room is peaceful and everyone sees the others
Advance(1000);
assert.deepStrictEqual(Object.keys(lobby.GetGame('bob').getVisibleStateForPlayer('bob').players), ['ana', 'bob']);
assert.strictEqual(Object.keys(lobby.GetGame('bob').getState().enemies).length, 0);
const roomEpoch = lobby.GetGame('bob').getPlayer('bob')!.moveEpoch;
lobby.SelectCreep('bob', 'bat');
assert.strictEqual(lobby.GetGame('bob').getPlayer('bob')!.hiddenAbilityId, 'echo_pulse');
assert.ok(lobby.GetGame('bob').getPlayer('bob')!.moveEpoch > roomEpoch);

// Creeps in progress cannot be played, not even by asking the server directly
handleClientMessage('bob', { type: 'lobby_select_creep', creepDesign: 'zombie' }, lobbies);
assert.strictEqual(GetView().members[1].design, 'bat');
handleClientMessage('bob', { type: 'lobby_select_creep', creepDesign: 'sphynx' }, lobbies);
assert.strictEqual(GetView().members[1].design, 'sphynx');
handleClientMessage('dan', { type: 'lobby_create', nickname: 'dan', creepDesign: 'ghost' }, lobbies);
assert.strictEqual(lobbies.Get('dan'), undefined);

lobby.Start('ana');
Advance(9900);
assert.strictEqual(GetView().phase, 'countdown');
Advance(100);
assert.strictEqual(GetView().phase, 'playing');
assert.ok(GetView().members.every((member) => member.status === 'alive'));

// Everyone enters immune for 3 seconds, and attacking ends it at once
function IsImmune(id: string): boolean {
	return Boolean(GetMatch().getPlayer(id)!.activeStatuses?.some((status) => status.kind === 'untouchable'));
}
function GetHurt(id: string): boolean {
	const player = GetMatch().getPlayer(id)!;
	const before = player.health;
	GetMatch()['damagePlayersInCircle'](player.x, player.y, 10, 5, 0.5);
	return player.health < before || player.activeStatuses!.some((status) => status.kind === 'slow');
}
assert.ok(IsImmune('ana') && IsImmune('bob'));
assert.ok(!GetHurt('ana') && !GetHurt('bob'));
GetMatch().tryCastAbility('bob', 'dodge', 0, 0);
assert.ok(IsImmune('bob'));
assert.ok(GetMatch().tryCastAbility('ana', 'basic', 0, 0));
assert.ok(GetHurt('ana') && !GetHurt('bob'));
Advance(2850);
assert.ok(IsImmune('bob'));
Advance(200);
assert.ok(GetHurt('bob'));

// A ghost can look around but not act, and comes back when the wave falls
const bob = GetMatch().getPlayer('bob')!;
GetMatch().getState().enemies = { ...GetMatch().getState().enemies };
bob.isDead = true;
bob.health = 0;
bob.x = bob.y = 1000;
clock += 50;
assert.ok(GetMatch().updatePlayerPosition('bob', 1005, 1000, bob.moveEpoch));
assert.strictEqual(GetMatch().tryCastAbility('bob', 'basic', 1100, 1000), false);
assert.strictEqual(GetView().members[1].status, 'ghost');
ClearWave();
assert.strictEqual(bob.isDead, false);
assert.strictEqual(bob.health, Math.round(bob.maxHealth * 0.2));

// Late arrivals pick one card per beaten wave before they can enter
assert.strictEqual(Join('cid', code), null);
Advance(50);
const cid = lobby.GetGame('cid').getPlayer('cid')!;
assert.strictEqual(cid.pendingPicks, 1);
lobby.EnterMatch('cid');
assert.strictEqual(GetView().members[2].status, 'room');
assert.ok(lobby.GetGame('cid').PickAscension('cid', 0));
lobby.EnterMatch('cid');
assert.strictEqual(GetView().members[2].status, 'alive');
assert.strictEqual(lobby.GetGame('cid'), GetMatch());
assert.ok(IsImmune('cid'));

// The boss is the fourth wave, and beating it saves the run
for (let wave = 2; wave <= 4; wave++) {
	assert.strictEqual(runs.length, 0);
	Advance(15100);
	for (const id of ['ana', 'bob', 'cid']) GetMatch().getPlayer(id)!.health = GetMatch().getPlayer(id)!.maxHealth;
	ClearWave();
}
assert.deepStrictEqual(runs, ['ana', 'bob', 'cid'].map((nickname) => ({ nickname, cycles: 1 })));
Advance(15100);

// The oldest member inherits the lobby, and losing everyone ends the match
const match = GetMatch();
for (const id of ['ana', 'bob', 'cid']) match.getPlayer(id)!.isDead = true;
Advance(50);
assert.strictEqual(GetView().phase, 'waiting');
assert.ok(GetView().members.every((member) => member.status === 'room'));
const gameOvers = inbox.filter(({ event }) => event.type === 'game_over');
assert.deepStrictEqual(gameOvers.map(({ playerId }) => playerId), ['ana', 'bob', 'cid']);
assert.deepStrictEqual(lobby.GetGame('cid').getPlayer('cid')!.enhancements, {});
lobbies.Leave('ana');
assert.strictEqual(lobby.GetView().masterId, 'bob');

for (let i = 0; i < 8; i++) assert.strictEqual(Join(`extra${i}`, code), null);
assert.strictEqual(Join('eleventh', code), 'lobby_full');
for (const id of lobby.GetMemberIds()) lobbies.Leave(id);
assert.strictEqual(Join('bob', code), 'not_found');

console.log('lobby checks passed');
