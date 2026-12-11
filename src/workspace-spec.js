import {BLOCK_METHODS, cloneMenu, touchingEventMenu} from './block-spec.js';
import {EXTENSION_MENUS} from './extension-spec.js';

// These names select the same dropdown definitions used by their host blocks.
function menuFor(method) {
  const {menu, slot} = BLOCK_METHODS[method].args.find(arg => arg.kind === 'menu');
  return {opcode: menu, slot};
}

export const workspaceMenuKinds = Object.freeze({
  ...Object.fromEntries(Object.values(EXTENSION_MENUS).map(({menu, slot, fallback}) =>
    [menu, {opcode: menu, slot, fallback}])),
  listIndexAll: {opcode: 'data_listindexall', slot: 'INDEX'},
  listIndexRandom: {opcode: 'data_listindexrandom', slot: 'INDEX'},
  beats: {opcode: 'sound_beats_menu', slot: 'BEATS'},
  soundEffect: {opcode: 'sound_effects_menu', slot: 'EFFECT'},
  eventTouching: {opcode: touchingEventMenu.menu, slot: touchingEventMenu.slot},
  costume: menuFor('looks.switchCostume'),
  backdrop: menuFor('looks.switchBackdrop'),
  sound: menuFor('sound.play'),
  key: menuFor('sensing.keyPressed'),
  target: menuFor('motion.goToTarget'),
  glideTarget: menuFor('motion.glideToTarget'),
  distanceTarget: menuFor('sensing.distanceTo'),
  directionTarget: menuFor('motion.pointTowards'),
  touching: menuFor('sensing.touching'),
  object: menuFor('sensing.propertyOf'),
  clone: {opcode: cloneMenu.menu, slot: cloneMenu.slot},
});

// Primitive tags from the official SB3 serializer's primitiveOpcodeInfoMap.
export const shadowTags = Object.freeze({number: 4, positiveNumber: 5, wholeNumber: 6, integer: 7, angle: 8, color: 9, text: 10});
