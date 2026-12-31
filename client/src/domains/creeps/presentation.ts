import { ENHANCEMENTS, type EnhancementId } from '../../../../shared/src/ascension';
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
};

export const CREEP_PRESENTATION: Record<CreepDesign, CreepPresentation> = {
  ghost: { displayName: 'Ghost' },
  bat: { displayName: 'Bat' },
  cat: { displayName: 'Cat' },
  vampire: { displayName: 'Vampire' },
  zombie: { displayName: 'Zombie' },
  medusa: { displayName: 'Medusa' },
  sphynx: { displayName: 'Sphynx' },
};

export const CREEP_PRESENTATION_ORDER: CreepDesign[] = [...CREEP_DESIGNS];

export function getCreepPresentation(design: CreepDesign): CreepPresentation {
  return CREEP_PRESENTATION[design];
}

export function DescribeEnhancements(enhancements: Partial<Record<EnhancementId, number>>): string {
  return (Object.entries(enhancements) as [EnhancementId, number][])
    .map(([id, stacks]) => stacks > 1 ? `${ENHANCEMENTS[id].name} x${stacks}` : ENHANCEMENTS[id].name)
    .join(', ');
}
