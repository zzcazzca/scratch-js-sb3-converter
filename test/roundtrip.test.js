import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { unzipSync, zipSync } from 'fflate';
import { buildProject, extractProject } from 'scratch-js-sb3-converter';

const example = fileURLToPath(new URL('../examples/walker/project.js', import.meta.url));
const cli = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
const digest = data => createHash('md5').update(data).digest('hex');

function unpack(file) {
  const {'project.json': manifest, ...assets} = unzipSync(readFileSync(file));
  return {project: JSON.parse(Buffer.from(manifest).toString('utf8')), assets};
}

function pack(file, {project, assets}) {
  writeFileSync(file, zipSync({'project.json': Buffer.from(JSON.stringify(project)), ...assets}));
}

function assertSameArchive(actual, expected) {
  assert.deepEqual(actual, expected);
  for (let i = 0; i < expected.project.targets.length; i++) {
    assert.deepEqual(Object.keys(actual.project.targets[i].blocks), Object.keys(expected.project.targets[i].blocks));
  }
}

function paths(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'scratch-js-sb3-converter-test-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const folder = path.join(dir, 'extracted');
  return {dir, folder, original: path.join(dir, 'input.sb3'), result: path.join(dir, 'result.sb3'),
    js: path.join(folder, 'project.js')};
}

test('command-line build, extract and rebuild from a separate working directory', t => {
  const p = paths(t);
  const run = (...args) => execFileSync(process.execPath, [cli, ...args], {cwd: p.dir});
  run('build', example, '-o', p.original);
  run('extract', p.original, '-o', p.folder);
  const source = readFileSync(p.js, 'utf8');
  assert.match(source, /whenKeyPressed\(["']x["']/);
  assert.match(source, /\.procedure\(/);
  assert.match(source, /motion\.move\(/);
  run('build', p.js, '-o', p.result);
  const original = unpack(p.original);
  assertSameArchive(unpack(p.result), original);
  assert.equal(Object.keys(original.assets).length, 4);
  const [stage, sprite] = original.project.targets;
  assert.equal(stage.isStage, true);
  assert.equal(sprite.costumes.length, 2);
  assert.equal(sprite.sounds.length, 1);
});

test('editing extracted key and arguments rewrites the native event and procedure call', t => {
  const p = paths(t);
  buildProject(example, p.original);
  assert.deepEqual(extractProject(p.original, p.folder), []);
  const before = readFileSync(p.js, 'utf8');
  const after = before.replace(/whenKeyPressed\((["'])x\1/, 'whenKeyPressed("y"')
    .replace(/advance\(10, true\)/, 'advance(17, false)');
  assert.notEqual(before, after);
  writeFileSync(p.js, after);
  buildProject(p.js, p.result);
  const {blocks} = unpack(p.result).project.targets[1];
  const hat = Object.values(blocks).find(b => b.opcode === 'event_whenkeypressed');
  assert.equal(hat.fields.KEY_OPTION[0], 'y');
  const call = blocks[hat.next];
  assert.equal(call.opcode, 'procedures_call');
  const [amount, change] = JSON.parse(call.mutation.argumentids);
  assert.deepEqual(call.inputs[amount], [1, [10, '17']]);
  assert.equal(call.inputs[change], undefined);
});

test('the compact prototype produced by Scratch GUI remains a readable procedure', t => {
  const p = paths(t);
  buildProject(example, p.original);
  const native = unpack(p.original);
  const blocks = native.project.targets[1].blocks;
  const definition = Object.values(blocks).find(b => b.opcode === 'procedures_definition');
  const slot = definition.inputs.custom_block;
  const prototype = blocks[slot[1]];
  for (const [, reporter] of Object.values(prototype.inputs)) delete blocks[reporter];
  prototype.inputs = {};
  prototype.shadow = false;
  slot[0] = 2;
  pack(p.original, native);
  assert.deepEqual(extractProject(p.original, p.folder), []);
  assert.match(readFileSync(p.js, 'utf8'), /\.procedure\(/);
  buildProject(p.js, p.result);
  assertSameArchive(unpack(p.result), native);
});

test('foreign scripts, comments, monitors and native block order survive next to editable events', t => {
  const p = paths(t);
  buildProject(example, p.original);
  const native = unpack(p.original);
  const sprite = native.project.targets[1];
  native.project.extensions = ['vendor'];
  native.project.monitors = [{id: 'watch-x', mode: 'default', opcode: 'motion_xposition',
    params: {}, spriteName: sprite.name, value: sprite.x, width: 0, height: 0, x: 10, y: 8, visible: true}];
  const stamp = {opcode: 'vendor_stamp', parent: null, next: null, topLevel: true, inputs: {}, fields: {},
    shadow: false, x: 432, y: 181, comment: 'annotation'};
  sprite.comments.annotation = {blockId: 'stamp-id', x: 50, y: 35, width: 160, height: 80,
    minimized: false, text: 'Stamp this costume'};
  const entries = Object.entries(sprite.blocks);
  entries.splice(2, 0, ['stamp-id', stamp]);
  sprite.blocks = Object.fromEntries(entries);
  pack(p.original, native);
  assert.ok(extractProject(p.original, p.folder).length);
  assert.match(readFileSync(p.js, 'utf8'), /whenKeyPressed\(/);
  buildProject(p.js, p.result);
  assertSameArchive(unpack(p.result), native);
  const source = readFileSync(p.js, 'utf8');
  assert.match(source, /\.block\("stamp-id", "vendor_stamp"/);
  writeFileSync(p.js, source.replace('"stamp-id", "vendor_stamp"', '"stamp-id", "vendor_clear"'));
  buildProject(p.js, p.result);
  stamp.opcode = 'vendor_clear';
  assertSameArchive(unpack(p.result), native);
});

test('literal extension block records can be authored, linked and edited without project metadata', t => {
  const p = paths(t);
  const js = path.join(p.dir, 'author.js');
  const source = [
    "import {Stage} from 'scratch-js-sb3-converter/blocks';",
    'const stage = Stage();',
    'stage.block("hat", "vendor_event", {parent:null,next:"action",inputs:{},fields:{},topLevel:true,shadow:false,x:20,y:40});',
    'stage.block("action", "vendor_action", {parent:"hat",next:null,inputs:{VALUE:[1,[10,"hello"]]},fields:{},topLevel:false,shadow:false});'
  ].join('\n');
  writeFileSync(js, source);
  buildProject(js, p.original);
  assert.ok(extractProject(p.original, p.folder).length);
  const extracted = readFileSync(p.js, 'utf8');
  const changed = extracted.replace('[10,"hello"]', '[10,"world"]');
  assert.notEqual(extracted, changed);
  writeFileSync(p.js, changed);
  buildProject(p.js, p.result);
  const expected = unpack(p.original);
  expected.project.targets[0].blocks.action.inputs.VALUE[1][1] = 'world';
  assertSameArchive(unpack(p.result), expected);
});

test('extracted costumes can be edited and receive a new content address', t => {
  const p = paths(t);
  buildProject(example, p.original);
  const original = unpack(p.original);
  const backdrop = original.project.targets[0].costumes[0];
  extractProject(p.original, p.folder);
  const dir = path.join(p.folder, 'assets');
  const file = readdirSync(dir).map(name => path.join(dir, name))
    .find(name => digest(readFileSync(name)) === backdrop.assetId);
  assert.ok(file, 'extracted backdrop file');
  const changed = Buffer.from(readFileSync(file, 'utf8').replace('</svg>', '<!-- edited -->\n</svg>'));
  assert.notEqual(digest(changed), backdrop.assetId);
  writeFileSync(file, changed);
  buildProject(p.js, p.result);
  const rebuilt = unpack(p.result);
  const item = rebuilt.project.targets[0].costumes[0];
  assert.equal(item.assetId, digest(changed));
  assert.equal(item.md5ext, item.assetId + '.svg');
  assert.deepEqual(Buffer.from(rebuilt.assets[item.md5ext]), changed);
  assert.deepEqual(rebuilt.project.targets[1].costumes, original.project.targets[1].costumes);
});

test('invalid source is rejected without running JS or replacing a previously built project', t => {
  const p = paths(t);
  buildProject(example, p.result);
  const before = readFileSync(p.result);
  const invalid = path.join(p.dir, 'invalid.js');
  const mark = 'scratchJsSourceWasExecuted';
  writeFileSync(invalid, 'import {Stage} from "scratch-js-sb3-converter/blocks";\nconst stage=Stage({});\n' +
    'globalThis.' + mark + ' = true;\n');
  assert.throws(() => buildProject(invalid, p.result));
  assert.equal(globalThis[mark], undefined);
  assert.deepEqual(readFileSync(p.result), before);
  const malformed = path.join(p.dir, 'malformed.sb3');
  writeFileSync(malformed, 'incomplete archive');
  assert.throws(() => extractProject(malformed, p.folder));
  assert.equal(existsSync(p.folder), false);
});

test('an unsupported custom procedure retains its callers and the other target stays editable', t => {
  const p = paths(t);
  buildProject(example, p.original);
  const native = unpack(p.original);
  const sprite = native.project.targets[1];
  const definition = Object.values(sprite.blocks).find(b => b.opcode === 'procedures_definition');
  const first = sprite.blocks[definition.next];
  first.opcode = 'vendor_custommotion';
  pack(p.original, native);
  const warnings = extractProject(p.original, p.folder);
  assert.ok(warnings.length >= 3);
  const js = readFileSync(p.js, 'utf8');
  assert.match(js, /stage\.whenFlagClicked\(/);
  assert.doesNotMatch(js, /\.whenKeyPressed\(/);
  buildProject(p.js, p.result);
  assertSameArchive(unpack(p.result), native);
});

test('editing a literal preserves the covered shadow in another socket of the same block', t => {
  const p = paths(t);
  const author = path.join(p.dir, 'author.js');
  writeFileSync(path.join(p.dir, 'cat.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>');
  writeFileSync(author, `import {Stage, Sprite, motion, data} from 'scratch-js-sb3-converter/blocks';
const stage = Stage();
const cat = Sprite({name: 'Cat', variables: {score: 5}, costumes: [{name: 'cat', file: 'cat.svg', center: [1, 1]}]});
cat.whenKeyPressed('x', () => { motion.goTo(12, data.get('score')); });`);
  buildProject(author, p.original);
  const native = unpack(p.original);
  const blocks = native.project.targets[1].blocks;
  const goTo = Object.values(blocks).find(b => b.opcode === 'motion_gotoxy');
  goTo.inputs.Y[2][1] = '42';
  pack(p.original, native);
  assert.deepEqual(extractProject(p.original, p.folder), []);
  const before = readFileSync(p.js, 'utf8');
  const after = before.replace('motion.goTo(12,', 'motion.goTo(25,');
  assert.notEqual(after, before);
  writeFileSync(p.js, after);
  buildProject(p.js, p.result);
  goTo.inputs.X[1][1] = '25';
  assertSameArchive(unpack(p.result), native);
});

test('unreachable remnants stay outside editable script bodies and follow their owner on deletion', t => {
  const p = paths(t);
  buildProject(example, p.original);
  const native = unpack(p.original);
  const blocks = native.project.targets[1].blocks;
  const hatId = Object.keys(blocks).find(id => blocks[id].opcode === 'event_whenkeypressed');
  blocks.remnant = {opcode:'looks_hide', parent:hatId, next:'remnant-next', inputs:{}, fields:{},
    shadow:false, topLevel:false};
  blocks['remnant-next'] = {opcode:'vendor_disconnected', parent:'remnant', next:null, inputs:{}, fields:{},
    shadow:false, topLevel:false};
  pack(p.original, native);
  assert.deepEqual(extractProject(p.original, p.folder), []);
  const source = readFileSync(p.js, 'utf8');
  assert.match(source, /whenKeyPressed\("x"/);
  assert.match(source, /\.block\("remnant-next", "vendor_disconnected"/);
  buildProject(p.js, p.result);
  assertSameArchive(unpack(p.result), native);
  const marker = '// @scratch-id ' + Buffer.from(hatId).toString('base64url');
  const start = source.indexOf(marker);
  assert.ok(start >= 0);
  const end = source.indexOf('\n});', start);
  assert.ok(end > start);
  writeFileSync(p.js, source.slice(0, start) + source.slice(end + '\n});'.length));
  buildProject(p.js, p.result);
  const edited = unpack(p.result).project.targets[1].blocks;
  assert.ok(!Object.hasOwn(edited, hatId) && !Object.hasOwn(edited, 'remnant') && !Object.hasOwn(edited, 'remnant-next'));
  assert.ok(Object.values(edited).some(b => b.opcode === 'procedures_definition'));
});
