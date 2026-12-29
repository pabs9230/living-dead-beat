import { HiddenAbilityId } from '../../../shared/src/ascension';
import { CombatTarget, FindStatus, GetAngle } from './combat_api';
import { HiddenCast } from './HiddenCast';

// Returning false means there was nothing to hit, so the cooldown is not spent.
export type HiddenStrategy = (cast: HiddenCast) => boolean | void;

const SHARD_ANGLES = [-0.36, -0.18, 0, 0.18, 0.36];

export const HIDDEN_STRATEGIES: Record<HiddenAbilityId, HiddenStrategy> = {
	// Sphynx
	falling_block: (cast) => cast.Circle(cast.AimWithin(160), 60, 150),
	twin_obelisks: (cast) => {
		const center = cast.AimWithin(170);
		cast.Circle(center, 65, 110);
		cast.Later(300, () => cast.Circle(center, 65, 110));
	},
	sarcophagus: (cast) => cast.Circle(cast.AimWithin(170), 75, 240, { petrifyMs: 800 }),
	colossus_fist: (cast) => cast.Circle(cast.AimWithin(190), 130, 380, { petrifyMs: 1000 }),
	sand_fan: (cast) => cast.Cone(130, 60, 110, { slowMs: 1000 }),
	dune_wave: (cast) => cast.Line(190, 90, 160, { push: 60 }),
	quicksand: (cast) => cast.Zone({ center: cast.AimWithin(180), radius: 100, durationMs: 3000, ticks: 6, percent: 45, slowMs: 700 }),
	sandstorm: (cast) => cast.Zone({ radius: 140, durationMs: 4000, ticks: 8, percent: 50, slowMs: 700 }),
	sun_dart: (cast) => cast.Line(300, 26, 120, { maxTargets: 2 }),
	scarab_volley: (cast) => cast.Seek(3, 320, 75),
	ray_of_ra: (cast) => cast.Line(380, 50, 270),
	second_sun: (cast) => {
		const center = cast.AimWithin(200);
		cast.Zone({ center, radius: 120, durationMs: 3000, ticks: 3, percent: 90 });
		cast.Later(3200, () => cast.Circle(center, 120, 130));
	},

	// Cat
	rending_swipe: (cast) => cast.Circle(cast.caster, 90, 90),
	triple_whirl: (cast) => {
		for (let spin = 0; spin < 3; spin++) cast.Later(spin * 160, () => cast.Circle(cast.caster, 95, 50));
	},
	thousand_cuts: (cast) => {
		for (let cut = 0; cut < 6; cut++) cast.Later(cut * 80, () => cast.Cone(110, 80, 35));
	},
	nine_lives_frenzy: (cast) => {
		if (!cast.Seek(9, 200, 45, {}, 100)) return false;
		cast.game.AddStatus(cast.caster, 'untouchable', 900);
	},
	shadow_claw: (cast) => {
		cast.Line(260, 30, 100, { maxTargets: 1 });
	},
	afterimage: (cast) => {
		const center = { x: cast.caster.x, y: cast.caster.y };
		cast.game.AddDecoy(center, 1500);
		cast.Zone({ center, radius: 90, durationMs: 1500, ticks: 0, percent: 0 });
		cast.Later(1500, () => cast.Circle(center, 90, 140));
	},
	night_hop: (cast) => {
		const target = cast.GetNearby(240)[0];
		if (!target) return false;
		const angle = GetAngle(cast.caster, target);
		cast.game.Blink(cast.caster, { x: target.x + Math.cos(angle) * 34, y: target.y + Math.sin(angle) * 34 });
		cast.Hit([target], 200);
		cast.game.AddStatus(cast.caster, 'hidden', 600);
	},
	eclipse_prowl: (cast) => {
		for (let shadow = 0; shadow < 3; shadow++) cast.Later(shadow * 170, () => cast.Line(320, 54, 120));
	},
	needle_paw: (cast) => {
		const target = cast.GetNearby(84)[0];
		if (!target) return false;
		cast.ShowLine(84, 12, GetAngle(cast.caster, target));
		cast.Hit([target], 70, { bleed: 60 });
	},
	open_vein: (cast) => cast.Line(140, 40, 80, { bleed: 100 }),
	hemorrhage: (cast) => cast.Circle(cast.caster, 130, 100, { GetExtraPercent: (target) => FindStatus(target, 'bleed') ? 120 : 0 }),
	crimson_harvest: (cast) => {
		const { game, caster } = cast;
		const bleeding = game.TargetsInCircle(caster, caster, 160).filter((target) => FindStatus(target, 'bleed'));
		// Each target is caught by one burst at most, so packed groups do not multiply the damage.
		const caught = new Set<CombatTarget>(bleeding.flatMap((target) => game.TargetsInCircle(caster, target, 70)));
		cast.Circle(caster, 160, 180);
		cast.Hit([...caught], 120);
	},

	// Medusa
	venom_spit: (cast) => cast.Line(280, 28, 110, { poison: 40, maxTargets: 1 }),
	acid_pool: (cast) => cast.Zone({ center: cast.AimWithin(200), radius: 80, durationMs: 3000, ticks: 6, percent: 35 }),
	toxic_bloom: (cast) => cast.Circle(cast.AimWithin(180), 110, 0, { toxic: 200 }),
	plague_basin: (cast) => cast.Zone({
		center: cast.AimWithin(200), radius: 150, durationMs: 4000, ticks: 8, percent: 50,
		OnTick: (_center, targets) => targets.forEach((target) => cast.game.AddStatus(target, 'weakened', 700, { value: 0.2 })),
	}),
	stone_glance: (cast) => cast.Cone(140, 40, 110, { slowMs: 1000 }),
	stone_shards: (cast) => {
		const hits = new Map<CombatTarget, number>();
		for (const offset of SHARD_ANGLES) {
			const angle = cast.angle + offset;
			const target = cast.GetLineTargets(240, 16, angle)[0];
			const previousHits = target ? hits.get(target) ?? 0 : 0;
			cast.ShowLine(240, 10, angle);
			if (!target || previousHits >= 3) continue;
			hits.set(target, previousHits + 1);
			cast.Hit([target], 60);
		}
	},
	cracked_idol: (cast) => cast.Cone(170, 70, 200, { GetExtraPercent: (target) => FindStatus(target, 'petrify') ? 100 : 0 }),
	statue_garden: (cast) => {
		const center = cast.AimWithin(180);
		cast.Circle(center, 140, 220, { petrifyMs: 1000 });
		cast.Later(1000, () => cast.Circle(center, 140, 160));
	},
	viper_lash: (cast) => cast.Line(150, 40, 130),
	twin_vipers: (cast) => cast.Seek(2, 300, 110),
	hydra_bite: (cast) => {
		for (let head = 0; head < 3; head++) cast.Later(head * 130, () => cast.Cone(130, 80, 80, { push: -20 }));
	},
	world_serpent: (cast) => cast.Line(420, 110, 380, { push: 60 }),

	// Bat
	echo_pulse: (cast) => cast.Circle(cast.caster, 120, 120, { push: 30 }),
	ricochet_screech: (cast) => cast.Bounce(4, 260, 160, 130),
	resonance: (cast) => {
		cast.Circle(cast.caster, 180, 130);
		cast.Later(450, () => cast.Circle(cast.caster, 180, 130));
	},
	cathedral_scream: (cast) => cast.Cone(300, 80, 360, { petrifyMs: 800 }),
	blood_sip: (cast) => cast.Seek(1, 200, 140, { healRatio: 0.25 }),
	red_mist: (cast) => cast.Zone({ center: cast.AimWithin(200), radius: 90, durationMs: 3000, ticks: 6, percent: 35, healRatio: 0.15 }),
	hemo_lance: (cast) => cast.Line(340, 44, 240, { healRatio: 0.2, healCap: 12 }),
	blood_moon: (cast) => cast.Zone({
		center: cast.AimWithin(200), radius: 160, durationMs: 4000, ticks: 8, percent: 50,
		OnTick: (center) => cast.game.GetAllies(center, 160).forEach((ally) => cast.game.Heal(ally, 2)),
	}),
	fledgling: (cast) => cast.Seek(1, 300, 140),
	hungry_trio: (cast) => cast.Seek(3, 300, 80),
	orbiting_colony: (cast) => cast.Zone({ radius: 110, durationMs: 4000, ticks: 8, percent: 35 }),
	endless_night: (cast) => cast.Seek(8, 300, 55, {}, 120),
};
