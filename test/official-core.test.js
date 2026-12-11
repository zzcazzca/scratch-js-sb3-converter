import assert from 'node:assert/strict';
import {copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {BLOCK_METHODS, COMMANDS} from '../src/block-spec.js';
import {readArchive} from '../src/archive.js';
import {buildProject, extractProject} from '../src/index.js';

// Captured from the getPrimitives()/getHats() tables in @scratch/scratch-vm 16.0.1.
const official = JSON.parse(readFileSync(new URL('./fixtures/core-opcodes.json', import.meta.url)));
const media = {costumes: 'cat', backdrops: 'Backdrop', sounds: 'chime'};
function exampleArgument(arg) {
  if (arg.kind === 'boolean') return 'sensing.mouseDown()';
  if (arg.kind === 'binding') return arg.table === 'lists' ? '"items"' : '"score"';
  if (arg.kind === 'menu' && arg.resource) return JSON.stringify(media[arg.resource]);
  return JSON.stringify(arg.fallback ?? '1');
}
function source() {
  const lines = [`
import {Stage, Sprite, motion, looks, sound, data, sensing, operator, control, events} from 'scratch-js-sb3-converter/blocks';
const stage = Stage();
const cat = Sprite({name:'Cat', costumes:[{name:'cat',file:'cat.svg',center:[20,20]}],
  sounds:[{name:'chime',file:'chime.wav'}], variables:{score:0}, lists:{items:[1, 'two', true]}});
stage.whenClicked(() => {});
cat.whenClicked(() => {});
cat.whenKeyPressed('x', () => {});
cat.whenBackdropSwitches('Backdrop', () => {});
cat.whenTouching('_mouse_', () => {});
cat.whenGreaterThan('TIMER', 3, () => {});
cat.whenBroadcastReceived('go', () => {});
cat.whenCloneStarts(() => {});
const check = cat.procedure('test %s %b', (v, b) => { if (b) { looks.say(v); } });
cat.whenFlagClicked(() => {
  check('X', false);
  data.set('score', data.get('score') + motion.xPosition());
  looks.say(data.listContents('items'));
  if (motion.xPosition() > 0) {} else { looks.show(); }
  events.broadcast('go'); events.broadcastAndWait('go');
  control.repeat(2, () => {}); control.forEach('score', 2, () => {});
  control.repeatUntil(true, () => {}); control.waitUntil(true);
  control.while(false, () => {}); control.allAtOnce(() => {});
  control.createCloneOf('_myself_'); control.deleteThisClone();
  control.forever(() => {}); control.stop('this script');
});`];
  for (const [name, spec] of Object.entries(COMMANDS)) {
    const args = spec.inputs.map(([, , value]) => JSON.stringify(value));
    lines.push('cat.stack(() => { ' + name + '(' + args.join(', ') + '); });');
  }
  for (const [name, spec] of Object.entries(BLOCK_METHODS)) {
    if (spec.extension || !spec.opcode) continue;
    const call = name + '(' + spec.args.map(exampleArgument).join(', ') + ')';
    lines.push(spec.result === 'statement' ? 'cat.stack(() => { ' + call + '; });' : 'cat.reporter(() => ' + call + ');');
  }
  return lines.join('\n');
}
test('all registered core VM opcodes are represented in an editable SB3 round trip', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'scratch-core-inventory-'));
  t.after(() => rmSync(dir, {force: true, recursive: true}));
  const author = path.join(dir, 'author.js'), sb3 = path.join(dir, 'input.sb3');
  const extracted = path.join(dir, 'source'), rebuilt = path.join(dir, 'rebuilt.sb3');
  copyFileSync(new URL('../examples/walker/assets/stand.svg', import.meta.url), path.join(dir, 'cat.svg'));
  copyFileSync(new URL('../examples/walker/assets/chime.wav', import.meta.url), path.join(dir, 'chime.wav'));
  writeFileSync(author, source());
  buildProject(author, sb3);
  const original = readArchive(sb3);
  const used = new Set();
  for (const target of original.project.targets) for (const block of Object.values(target.blocks)) {
    used.add(block.opcode);
    for (const row of Object.values(block.inputs ?? {})) for (const input of row.slice(1)) {
      if (input?.[0] === 12) used.add('data_variable');
      if (input?.[0] === 13) used.add('data_listcontents');
    }
  }
  assert.deepEqual(official.filter(op => !used.has(op)), []);
  assert.deepEqual(extractProject(sb3, extracted), []);
  const code = path.join(extracted, 'project.js');
  assert.doesNotMatch(readFileSync(code, 'utf8'), /\.block\(/);
  buildProject(code, rebuilt);
  assert.deepEqual(readArchive(rebuilt), original);
});
