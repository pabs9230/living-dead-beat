import assert from 'assert';
import { GameStateManager } from '../src/gameState';
import { CREEP_KITS, createEmptyCooldowns } from '../../shared/src/combat';
import { CREEP_STATS } from '../../shared/src/creeps';
import { CreepDesign, Obstacle, Player } from '../../shared/src/types';
import { OverlapsObstacle, ResolveMove } from '../../shared/src/world';

function CreatePlayer(design: CreepDesign): Player {
  const stats = CREEP_STATS[design];
  return {
    id: design, nickname: design, x: 1000, y: 1000, action: 'idle', spriteVariant: 0, design, colorIdx: 0,
    maxHealth: stats.maxHealth, health: stats.maxHealth, statDamage: stats.damage, statSpeed: stats.speed,
    statDodge: stats.dodge, lastActionTime: 0, role: CREEP_KITS[design].role, activeCooldowns: createEmptyCooldowns(),
    activeStatuses: [], castState: null, isDead: false, deathStartedAtMs: 0, deathDeadlineMs: 0, pvpEnabled: false,
    moveEpoch: 0, movementLocked: false, hiddenAbilityId: null, enhancements: {}, damageMultiplier: 1, pendingPicks: 0,
    ascensionOffer: null,
  };
}

const game = new GameStateManager();
game.getState().obstacles = [];

const cat = CreatePlayer('cat');
game.addPlayer(cat);
assert.ok(game.updatePlayerPosition('cat', 1005, 1000, 0));
assert.ok(game.tryCastAbility('cat', 'dodge', 1400, 1000));
const dashedX = cat.x;
assert.ok(dashedX > 1150);
assert.strictEqual(game.updatePlayerPosition('cat', 1010, 1000, 0), false);
assert.strictEqual(cat.x, dashedX);
assert.ok(game.updatePlayerPosition('cat', dashedX + 5, 1000, cat.moveEpoch));

const medusa = CreatePlayer('medusa');
game.addPlayer(medusa);
assert.ok(game.tryCastAbility('medusa', 'special', 1400, 1000));
assert.strictEqual(game.getVisibleStateForPlayer('medusa').players.medusa.movementLocked, true);
assert.strictEqual(game.updatePlayerPosition('medusa', 1005, 1000, medusa.moveEpoch), false);

const tomb: Obstacle = { id: 1, type: 'tomb', x: 100, y: 100 };
assert.deepStrictEqual(ResolveMove({ x: 70, y: 100 }, { x: 80, y: 105 }, [tomb]), { x: 70, y: 105 });
assert.deepStrictEqual(ResolveMove({ x: 100, y: 100 }, { x: 105, y: 100 }, [tomb]), { x: 105, y: 100 });
assert.deepStrictEqual(ResolveMove({ x: 71, y: 59 }, { x: 74, y: 62 }, [tomb]), { x: 74, y: 59 });

const lake: Obstacle = { id: 2, type: 'lake', x: 500, y: 500, rx: 100, ry: 50 };
assert.ok(OverlapsObstacle(500, 500, lake));
assert.ok(!OverlapsObstacle(605, 560, lake));

console.log('movement checks passed');
