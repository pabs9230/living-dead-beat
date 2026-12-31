import { CreepDesign } from '../types';

export interface CreepStatsProfile {
  maxHealth: number;
  damage: number;
  speed: number;
  dodge: number;
}

export const CREEP_DESIGNS: CreepDesign[] = [
  'ghost',
  'bat',
  'cat',
  'vampire',
  'zombie',
  'medusa',
  'sphynx',
];

const WIP_CREEPS: CreepDesign[] = ['ghost', 'vampire', 'zombie'];

export const CREEP_STATS: Record<CreepDesign, CreepStatsProfile> = {
  ghost: { maxHealth: 75, damage: 16, speed: 32, dodge: 24 },
  bat: { maxHealth: 62, damage: 18, speed: 38, dodge: 26 },
  cat: { maxHealth: 80, damage: 17, speed: 39, dodge: 20 },
  vampire: { maxHealth: 92, damage: 21, speed: 31, dodge: 17 },
  zombie: { maxHealth: 118, damage: 23, speed: 24, dodge: 10 },
  medusa: { maxHealth: 88, damage: 20, speed: 28, dodge: 16 },
  sphynx: { maxHealth: 96, damage: 19, speed: 30, dodge: 18 },
};

export function isCreepDesign(value: unknown): value is CreepDesign {
  return typeof value === 'string' && CREEP_DESIGNS.includes(value as CreepDesign);
}

export function IsPlayableCreep(value: unknown): value is CreepDesign {
  return isCreepDesign(value) && !WIP_CREEPS.includes(value);
}

export function randomCreepDesign(): CreepDesign {
  return CREEP_DESIGNS[Math.floor(Math.random() * CREEP_DESIGNS.length)];
}
