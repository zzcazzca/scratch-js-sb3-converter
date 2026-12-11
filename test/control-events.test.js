import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {zipSync, unzipSync} from 'fflate';
import {buildProject, extractProject} from 'scratch-js-sb3-converter';
import {readArchive, writeArchive} from '../src/archive.js';

test('sensor and touching hats, obsolete loops and copied parameters are editable through the archive API', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'scratch-vm-control-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const js = path.join(dir, 'author.js'), sb3 = path.join(dir, 'input.sb3');
  const folder = path.join(dir, 'source'), edited = path.join(folder, 'project.js');
  const output = path.join(dir, 'output.sb3');
  writeFileSync(js, `import {Stage, control, data, workspace} from 'scratch-js-sb3-converter/blocks';
const stage = Stage({variables: {i: 0, limit: 3}});
stage.whenGreaterThan("TIMER", data.get("limit"), () => {
  control.forEach("i", "4", () => {
    control.while(workspace.parameter("copied", "boolean"), () => { control.incrementCounter(); });
  }, "external");
});
stage.whenTouching(data.get("i"), "_edge_", () => {
  control.allAtOnce(() => { control.wait(control.getCounter()); control.clearCounter(); });
});
stage.whenTouching("_mouse_", () => {});
stage.whenKeyPressed("手", () => {});
const show = stage.procedure("compare %s %b", (first, last) => {
  if (last) { control.wait(workspace.parameter("unbound", "string/number")); }
}, {labels:["equal","equal"], ids:["a","b"]});
stage.whenFlagClicked(() => { show("5", true); });`);
  buildProject(js, sb3);
  const {project, assets} = readArchive(sb3);
  const blocks = project.targets[0].blocks;
  const rows = opcode => Object.values(blocks).filter(b => b.opcode === opcode);
  assert.deepEqual(rows('event_whengreaterthan')[0].fields, {WHENGREATERTHANMENU: ['TIMER', null]});
  assert.deepEqual(rows('event_whengreaterthan')[0].inputs.VALUE[2], [4, '10']);
  const [dynamic, direct] = rows('event_whentouchingobject');
  assert.deepEqual(blocks[dynamic.inputs.TOUCHINGOBJECTMENU[2]].fields, {TOUCHINGOBJECTMENU: ['_edge_', null]});
  assert.equal(blocks[direct.inputs.TOUCHINGOBJECTMENU[1]].opcode, 'event_touchingobjectmenu');
  const loop = rows('control_for_each')[0];
  assert.deepEqual(loop.inputs.VALUE, [1, [10, '4']]);
  assert.deepEqual(loop.fields.VARIABLE, ['i', 'external']);
  assert.equal(blocks[loop.inputs.SUBSTACK[1]].opcode, 'control_while');
  for (const op of ['get_counter', 'incr_counter', 'clear_counter', 'all_at_once']) assert.equal(rows('control_' + op).length, 1);
  // A call saved with its old socket ID must retain its original binding.
  const call = rows('procedures_call')[0];
  call.mutation.argumentids = '["old","b"]';
  call.inputs.old = call.inputs.a;
  delete call.inputs.a;
  writeArchive(sb3, project, assets);
  assert.deepEqual(extractProject(sb3, folder), []);
  const source = readFileSync(edited, 'utf8');
  for (const part of ['whenGreaterThan("TIMER"', 'whenTouching(data.get("i"), "_edge_"',
    'control.allAtOnce(', 'control.forEach(', 'control.while(', 'control.callProcedure("compare %s %b"',
    'workspace.parameter("copied", "boolean")', 'workspace.parameter("unbound", "string/number")']) {
    assert.ok(source.includes(part), part);
  }
  buildProject(edited, output);
  assert.deepEqual(readArchive(output).project, project);
  writeFileSync(edited, source.replace('control.forEach("i", "4"', 'control.forEach("i", "8"'));
  buildProject(edited, output);
  loop.inputs.VALUE = [1, [10, '8']];
  assert.deepEqual(readArchive(output).project, project);
});

test('broadcasts, nested control flow and clones survive an editable key change', t => {
  const directory = mkdtempSync(path.join(tmpdir(), 'scratch-control-events-'));
  t.after(() => rmSync(directory, {recursive: true, force: true}));
  const author = path.join(directory, 'author.js');
  const input = path.join(directory, 'game.sb3');
  const output = path.join(directory, 'edited.sb3');
  const extracted = path.join(directory, 'source');
  writeFileSync(path.join(directory, 'cat.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>');
  writeFileSync(author, `import {Stage, Sprite, control, data, events} from 'scratch-js-sb3-converter/blocks';
const stage = Stage({variables: {message: 'ready'}});
const cat = Sprite({name: 'Cat', costumes: [{name: 'Cat', file: 'cat.svg', center: [5, 5]}]});
stage.whenBroadcastReceived('ready', () => { control.stop('other scripts in sprite'); });
cat.whenKeyPressed('x', () => {
  control.repeatUntil(false, () => { control.createCloneOf('_myself_'); });
  events.broadcastAndWait('ready');
});
cat.whenCloneStarts(() => {
  control.forever(() => { control.waitUntil(true); events.broadcast(data.get('message'), 'ready'); control.deleteThisClone(); });
});`);
  buildProject(author, input);
  const contents = unzipSync(readFileSync(input));
  const manifest = JSON.parse(Buffer.from(contents['project.json']));
  const stage = manifest.targets[0], cat = manifest.targets[1];
  const [[messageId, messageName]] = Object.entries(stage.broadcasts);
  assert.equal(messageName, 'ready');
  const find = (target, opcode) => Object.values(target.blocks).find(b => b.opcode === opcode);
  assert.deepEqual(find(stage, 'event_whenbroadcastreceived').fields.BROADCAST_OPTION, ['ready', messageId]);
  assert.deepEqual(find(cat, 'event_broadcastandwait').inputs.BROADCAST_INPUT, [1, [11, 'ready', messageId]]);
  const [mode, variable, shadow] = find(cat, 'event_broadcast').inputs.BROADCAST_INPUT;
  assert.equal(mode, 3);
  assert.deepEqual(variable.slice(0, 2), [12, 'message']);
  assert.deepEqual(shadow, [11, 'ready', messageId]);
  const loop = find(cat, 'control_repeat_until');
  loop.inputs.CONDITION = [1, null]; // An empty boolean socket as saved by Scratch.
  contents['project.json'] = Buffer.from(JSON.stringify(manifest));
  writeFileSync(input, zipSync(contents));
  assert.deepEqual(extractProject(input, extracted), []);
  const source = path.join(extracted, 'project.js');
  const editable = readFileSync(source, 'utf8');
  for (const method of ['whenBroadcastReceived', 'whenCloneStarts', 'broadcastAndWait', 'createCloneOf', 'repeatUntil', 'waitUntil']) {
    assert.ok(editable.includes('.' + method + '('), method);
  }
  assert.ok(editable.includes('whenKeyPressed("x"'));
  writeFileSync(source, editable.replace('whenKeyPressed("x"', 'whenKeyPressed("y"'));
  buildProject(source, output);
  find(cat, 'event_whenkeypressed').fields.KEY_OPTION[0] = 'y';
  assert.deepEqual(JSON.parse(Buffer.from(unzipSync(readFileSync(output))['project.json'])), manifest);
});
