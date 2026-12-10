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
