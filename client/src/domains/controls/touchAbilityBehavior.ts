import { CreepDesign } from '../../../../shared/src/creeps';
import { TouchButtonBehavior } from '../../ui/touchControls';

export type TouchAbilityBehaviorConfig = {
  special: TouchButtonBehavior;
  ultimate: TouchButtonBehavior;
};

export function getTouchAbilityBehavior(design?: CreepDesign): TouchAbilityBehaviorConfig {
  if (design === 'medusa') {
    return { special: 'directional-release', ultimate: 'directional-release' };
  }
  if (design === 'bat') {
    return { special: 'tap', ultimate: 'hold' };
  }
  return { special: 'tap', ultimate: 'tap' };
}
