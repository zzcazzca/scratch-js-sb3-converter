import {EXTENSION_HATS} from './extension-spec.js';
import {BLOCK_METHODS, COMMANDS} from './block-spec.js';

// These bindings describe Scratch source to editors. The CLI parses the source
// statically, and Scratch runs the resulting project.
function compileOnly() {
  throw new Error('Compile this source with scratch-js-sb3-converter build, then open the .sb3 in Scratch.');
}
export const Project = compileOnly;
export const Stage = compileOnly;
export const Sprite = compileOnly;
const methodNames = [...Object.keys(COMMANDS), ...Object.keys(BLOCK_METHODS), ...Object.keys(EXTENSION_HATS)];
function category(module, extra = []) {
  const names = methodNames.filter(name => name.startsWith(module + '.')).map(name => name.split('.')[1]);
  names.push(...extra);
  return Object.freeze(Object.fromEntries(names.map(name => [name, compileOnly])));
}
export const motion = category('motion', ['xPosition']);
export const looks = category('looks');
export const sound = category('sound');
export const control = category('control', ['repeat', 'forever', 'repeatUntil', 'while', 'forEach', 'allAtOnce',
  'waitUntil', 'stop', 'createCloneOf', 'deleteThisClone', 'callProcedure']);
export const data = category('data', ['get', 'set']);
export const operator = category('operator');
export const sensing = category('sensing');
export const events = category('events', ['broadcast', 'broadcastAndWait']);
export const workspace = category('workspace', ['menu', 'parameter', 'shadow', 'noShadow']);

export const boost = category('boost');
export const ev3 = category('ev3');
export const faceSensing = category('faceSensing');
export const gdxfor = category('gdxfor');
export const makeymakey = category('makeymakey');
export const microbit = category('microbit');
export const music = category('music');
export const pen = category('pen');
export const text2speech = category('text2speech');
export const translate = category('translate');
export const videoSensing = category('videoSensing');
export const wedo2 = category('wedo2');
export const coreExample = category('coreExample');
