import { CREEP_DESIGNS, CreepDesign } from '../../../../shared/src/creeps';

export type SpritePalette = {
  body: string;
  outline: string;
  name: string;
};

export const SPRITE_COLORS: SpritePalette[] = [
  { body: '#8B0000', outline: '#3a0000', name: 'Crimson' },
  { body: '#B22222', outline: '#4a0000', name: 'Blood' },
  { body: '#7f1a1a', outline: '#2f0f0f', name: 'Gore' },
  { body: '#d9b7bb', outline: '#5a1e2a', name: 'Pallor' },
];

export type CreepPresentation = {
  displayName: string;
  isWip: boolean;
};

export const CREEP_PRESENTATION: Record<CreepDesign, CreepPresentation> = {
  ghost: { displayName: 'Ghost', isWip: true },
  bat: { displayName: 'Bat', isWip: false },
  cat: { displayName: 'Cat', isWip: false },
  vampire: { displayName: 'Vampire', isWip: true },
  zombie: { displayName: 'Zombie', isWip: true },
  medusa: { displayName: 'Medusa', isWip: false },
  sphynx: { displayName: 'Sphynx', isWip: false },
};

export const CREEP_PRESENTATION_ORDER: CreepDesign[] = [...CREEP_DESIGNS];

export function getCreepPresentation(design: CreepDesign): CreepPresentation {
  return CREEP_PRESENTATION[design];
}
