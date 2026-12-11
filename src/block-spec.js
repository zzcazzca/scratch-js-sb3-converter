import {EXTENSION_METHODS} from './extension-spec.js';

// A value socket names its SB3 input, the primitive shadow tag and its default.
const number = (name, fallback) => [name, 4, fallback];
const text = (name, fallback = '') => [name, 10, fallback];
const command = (opcode, inputs = [], spriteOnly = false) => ({ opcode, inputs, spriteOnly });

export const COMMANDS = Object.freeze({
  'motion.move': command('motion_movesteps', [number('STEPS', '10')], true),
  'motion.goTo': command('motion_gotoxy', [number('X', '0'), number('Y', '0')], true),
  'motion.turnRight': command('motion_turnright', [number('DEGREES', '15')], true),
  'motion.turnLeft': command('motion_turnleft', [number('DEGREES', '15')], true),
  'motion.changeX': command('motion_changexby', [number('DX', '10')], true),
  'motion.changeY': command('motion_changeyby', [number('DY', '10')], true),
  'looks.show': command('looks_show', [], true),
  'looks.hide': command('looks_hide', [], true),
  'looks.say': command('looks_say', [text('MESSAGE')], true),
  'looks.nextCostume': command('looks_nextcostume', [], true),
  'control.wait': command('control_wait', [['DURATION', 5, '1']]),
});

export const MENUS = Object.freeze({
  'looks.switchCostume': {
    opcode: 'looks_switchcostumeto', slot: 'COSTUME', menu: 'looks_costume', resource: 'costumes', spriteOnly: true,
  },
  'looks.switchBackdrop': {
    opcode: 'looks_switchbackdropto', slot: 'BACKDROP', menu: 'looks_backdrops', resource: 'backdrops', spriteOnly: false,
  },
  'looks.switchBackdropAndWait': {
    opcode: 'looks_switchbackdroptoandwait', slot: 'BACKDROP', menu: 'looks_backdrops', resource: 'backdrops', spriteOnly: false,
  },
  'sound.play': {
    opcode: 'sound_play', slot: 'SOUND_MENU', menu: 'sound_sounds_menu', resource: 'sounds', spriteOnly: false,
  },
  'sound.playUntilDone': {
    opcode: 'sound_playuntildone', slot: 'SOUND_MENU', menu: 'sound_sounds_menu', resource: 'sounds', spriteOnly: false,
  },
});

export const KEYS = new Set([
  ...'abcdefghijklmnopqrstuvwxyz0123456789', 'space', 'any', 'enter',
  'up arrow', 'down arrow', 'left arrow', 'right arrow',
]);

// The VM keyboard also emits single-character keys outside the flyout list.
export const isScratchKey = key => key.length === 1 || KEYS.has(key.toLowerCase());

// Scalar and Boolean sockets, dropdown fields and variable/list bindings are
// shared by the compiler and decompiler so each method has a single signature.
const value = (slot, type = 4, fallback = '') => ({kind: 'value', slot, type, fallback});
const bool = slot => ({kind: 'boolean', slot});
const field = slot => ({kind: 'field', slot});
const binding = (slot, table) => ({kind: 'binding', slot, table});
const menu = (slot, menu, fallback) => ({kind: 'menu', slot, menu, fallback});
const statement = (opcode, ...args) => ({opcode, args, result: 'statement'});
const scalar = (opcode, ...args) => ({opcode, args, result: 'scalar'});
const sprite = spec => ({...spec, spriteOnly: true});
const predicate = (opcode, ...args) => ({opcode, args, result: 'boolean'});
const list = binding('LIST', 'lists');
const variable = binding('VARIABLE', 'variables');
const item = value('ITEM', 10);
const index = value('INDEX', 7, '1');
const numbers = [value('NUM1'), value('NUM2')];
const operands = [value('OPERAND1', 10), value('OPERAND2', 10)];
const conditions = [bool('OPERAND1'), bool('OPERAND2')];
const strings = [value('STRING1', 10), value('STRING2', 10)];

export const BLOCK_METHODS = Object.freeze({
  ...EXTENSION_METHODS,
  'control.getCounter': scalar('control_get_counter'),
  'control.incrementCounter': statement('control_incr_counter'),
  'control.clearCounter': statement('control_clear_counter'),
  ...Object.fromEntries(Object.entries(MENUS).map(([name, desc]) => [name, {
    ...statement(desc.opcode, {kind: 'menu', ...desc}), spriteOnly: desc.spriteOnly,
  }])),
  'motion.glideTo': sprite(statement('motion_glidesecstoxy', value('SECS', 4, '1'), value('X', 4, '0'), value('Y', 4, '0'))),
  'motion.glideToTarget': sprite(statement('motion_glideto', value('SECS', 4, '1'), menu('TO', 'motion_glideto_menu', '_random_'))),
  'motion.bounceOnEdge': sprite(statement('motion_ifonedgebounce')),
  'motion.scrollRight': statement('motion_scroll_right', value('DISTANCE')),
  'motion.scrollUp': statement('motion_scroll_up', value('DISTANCE')),
  'motion.alignScene': statement('motion_align_scene', field('ALIGNMENT')),
  'motion.xScroll': scalar('motion_xscroll'),
  'motion.yScroll': scalar('motion_yscroll'),
  'motion.setX': sprite(statement('motion_setx', value('X'))),
  'motion.setY': sprite(statement('motion_sety', value('Y'))),
  'motion.goToTarget': sprite(statement('motion_goto', menu('TO', 'motion_goto_menu', '_random_'))),
  'motion.pointTowards': sprite(statement('motion_pointtowards', menu('TOWARDS', 'motion_pointtowards_menu', '_mouse_'))),
  'motion.pointInDirection': sprite(statement('motion_pointindirection', value('DIRECTION', 8, '90'))),
  'motion.setRotationStyle': sprite(statement('motion_setrotationstyle', field('STYLE'))),
  'motion.yPosition': sprite(scalar('motion_yposition')),
  'motion.direction': sprite(scalar('motion_direction')),
  'looks.sayFor': sprite(statement('looks_sayforsecs', value('MESSAGE', 10), value('SECS', 4, '2'))),
  'looks.thinkFor': sprite(statement('looks_thinkforsecs', value('MESSAGE', 10), value('SECS', 4, '2'))),
  'looks.nextBackdrop': statement('looks_nextbackdrop'),
  'looks.backdrop': scalar('looks_backdropnumbername', field('NUMBER_NAME')),
  'looks.hideAllSprites': statement('looks_hideallsprites'),
  'looks.changeStretch': statement('looks_changestretchby', value('CHANGE')),
  'looks.setStretch': statement('looks_setstretchto', value('STRETCH')),
  'looks.think': sprite(statement('looks_think', value('MESSAGE', 10))),
  'looks.setEffect': statement('looks_seteffectto', field('EFFECT'), value('VALUE')),
  'looks.changeEffect': statement('looks_changeeffectby', field('EFFECT'), value('CHANGE')),
  'looks.clearEffects': statement('looks_cleargraphiceffects'),
  'looks.setSize': sprite(statement('looks_setsizeto', value('SIZE', 4, '100'))),
  'looks.changeSize': sprite(statement('looks_changesizeby', value('CHANGE'))),
  'looks.goToLayer': sprite(statement('looks_gotofrontback', field('FRONT_BACK'))),
  'looks.moveLayers': sprite(statement('looks_goforwardbackwardlayers', field('FORWARD_BACKWARD'), value('NUM', 7, '1'))),
  'looks.costume': sprite(scalar('looks_costumenumbername', field('NUMBER_NAME'))),
  'looks.size': sprite(scalar('looks_size')),
  'sound.setEffect': statement('sound_seteffectto', field('EFFECT'), value('VALUE')),
  'sound.changeEffect': statement('sound_changeeffectby', field('EFFECT'), value('VALUE')),
  'sound.clearEffects': statement('sound_cleareffects'),
  'sound.beatsMenu': scalar('sound_beats_menu', field('BEATS')),
  'sound.effectsMenu': scalar('sound_effects_menu', field('EFFECT')),
  'sound.stopAll': statement('sound_stopallsounds'),
  'sound.changeVolume': statement('sound_changevolumeby', value('VOLUME')),
  'sound.setVolume': statement('sound_setvolumeto', value('VOLUME', 4, '100')),
  'sound.volume': scalar('sound_volume'),
  'sensing.touchingColor': predicate('sensing_touchingcolor', value('COLOR', 9, '#000000')),
  'sensing.colorTouchingColor': predicate('sensing_coloristouchingcolor', value('COLOR', 9, '#000000'), value('COLOR2', 9, '#000000')),
  'sensing.distanceTo': scalar('sensing_distanceto', menu('DISTANCETOMENU', 'sensing_distancetomenu', '_mouse_')),
  'sensing.setDragMode': statement('sensing_setdragmode', field('DRAG_MODE')),
  'sensing.resetTimer': statement('sensing_resettimer'),
  'sensing.current': scalar('sensing_current', field('CURRENTMENU')),
  'sensing.daysSince2000': scalar('sensing_dayssince2000'),
  'sensing.loudness': scalar('sensing_loudness'),
  'sensing.isLoud': predicate('sensing_loud'),
  'sensing.online': predicate('sensing_online'),
  'sensing.userId': scalar('sensing_userid'),
  'sensing.keyPressed': predicate('sensing_keypressed', menu('KEY_OPTION', 'sensing_keyoptions', 'space')),
  'sensing.touching': predicate('sensing_touchingobject', menu('TOUCHINGOBJECTMENU', 'sensing_touchingobjectmenu', '_mouse_')),
  'sensing.propertyOf': scalar('sensing_of', field('PROPERTY'), menu('OBJECT', 'sensing_of_object_menu', '_stage_')),
  'sensing.mouseDown': predicate('sensing_mousedown'),
  'sensing.mouseX': scalar('sensing_mousex'),
  'sensing.mouseY': scalar('sensing_mousey'),
  'sensing.askAndWait': statement('sensing_askandwait', value('QUESTION', 10)),
  'sensing.answer': scalar('sensing_answer'),
  'sensing.timer': scalar('sensing_timer'),
  'sensing.username': scalar('sensing_username'),
  'operator.subtract': scalar('operator_subtract', ...numbers),
  'operator.multiply': scalar('operator_multiply', ...numbers),
  'operator.divide': scalar('operator_divide', ...numbers),
  'operator.mod': scalar('operator_mod', ...numbers),
  'operator.equals': predicate('operator_equals', ...operands),
  'operator.lessThan': predicate('operator_lt', ...operands),
  'operator.and': predicate('operator_and', ...conditions),
  'operator.or': predicate('operator_or', ...conditions),
  'operator.not': predicate('operator_not', bool('OPERAND')),
  'operator.random': scalar('operator_random', value('FROM', 4, '1'), value('TO', 4, '10')),
  'operator.round': scalar('operator_round', value('NUM')),
  'operator.math': scalar('operator_mathop', field('OPERATOR'), value('NUM')),
  'operator.join': scalar('operator_join', ...strings),
  'operator.contains': predicate('operator_contains', ...strings),
  'operator.length': scalar('operator_length', value('STRING', 10)),
  'operator.letterOf': scalar('operator_letter_of', value('LETTER', 6, '1'), value('STRING', 10)),
  'data.showVariable': statement('data_showvariable', variable),
  'data.hideVariable': statement('data_hidevariable', variable),
  'data.change': statement('data_changevariableby', variable, value('VALUE', 4, '1')),
  'data.addToList': statement('data_addtolist', list, item),
  'data.insertAtList': statement('data_insertatlist', list, index, item),
  'data.replaceItemOfList': statement('data_replaceitemoflist', list, index, item),
  'data.deleteOfList': statement('data_deleteoflist', list, index),
  'data.deleteAllOfList': statement('data_deletealloflist', list),
  'data.showList': statement('data_showlist', list),
  'data.hideList': statement('data_hidelist', list),
  'data.itemOfList': scalar('data_itemoflist', list, index),
  'data.itemNumberOfList': scalar('data_itemnumoflist', list, item),
  'data.lengthOfList': scalar('data_lengthoflist', list),
  'data.listContains': predicate('data_listcontainsitem', list, item),
  'data.listContents': {primitive: 13, table: 'lists', result: 'scalar'},
});

export const EXPRESSION_OPERATORS = new Map([
  ['-', 'operator.subtract'], ['*', 'operator.multiply'], ['/', 'operator.divide'],
  ['<', 'operator.lessThan'], ['&&', 'operator.and'], ['||', 'operator.or'], ['!', 'operator.not'],
]);

export const cloneMenu = {slot: 'CLONE_OPTION', menu: 'control_create_clone_of_menu', fallback: '_myself_'};
export const touchingEventMenu = {slot: 'TOUCHINGOBJECTMENU', menu: 'event_touchingobjectmenu', fallback: '_mouse_'};
export const branchControls = {
  'control.forever': {opcode: 'control_forever', body: true},
  'control.allAtOnce': {opcode: 'control_all_at_once', body: true},
  'control.waitUntil': {opcode: 'control_wait_until', condition: true},
  'control.repeatUntil': {opcode: 'control_repeat_until', condition: true, body: true},
  'control.while': {opcode: 'control_while', condition: true, body: true},
};
export const stopOptions = new Set(['all', 'this script', 'other scripts in sprite']);

// Prefer the exact spelling when an imported project contains multiple IDs.
export function findBroadcastId(registry, name) {
  const entries = Object.entries(registry);
  const match = entries.find(([, value]) => value === name)
    ?? entries.find(([, value]) => typeof value === 'string' && value.toLowerCase() === name.toLowerCase());
  return match?.[0];
}
