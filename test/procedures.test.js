import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {buildProject, extractProject} from '../src/index.js';
import {readArchive, writeArchive} from '../src/archive.js';

test('editable procedure and key event preserve removed parameters and calls without a definition', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'scratch-procedure-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const input = path.join(dir, 'input.sb3'), output = path.join(dir, 'output.sb3');
  const js = path.join(dir, 'original.js');
  writeFileSync(js, [
    "import {Stage, control} from 'scratch-js-sb3-converter/blocks';",
    'const stage = Stage();',
    'const act = stage.procedure("wait %s if %b", (time, run) => {',
    '  if (run) { control.wait(time); }',
    '}, {ids: ["duration", "enabled"]});',
    'stage.whenKeyPressed("x", () => {',
    '  act(5, null);',
    '  control.callProcedure("deleted %s", [7], {ids: ["old-id"], warp: true});',
    '});'
  ].join('\n'));
  buildProject(js, input);
  const {project, assets} = readArchive(input);
  const blocks = project.targets[0].blocks;
  const proto = Object.values(blocks).find(b => b.opcode === 'procedures_prototype');
  proto.mutation.argumentdefaults = JSON.stringify(['', 'false', 'old default']);
  blocks.detached = {opcode: 'argument_reporter_boolean', parent: null, next: null, inputs: {},
    fields: {VALUE: ['removed', null]}, shadow: true, topLevel: true, x: 40, y: 90};
  proto.inputs.removed = [3, null, 'detached'];
  const call = Object.values(blocks).find(b => b.opcode === 'procedures_call' && b.mutation.proccode === 'wait %s if %b');
  call.inputs.enabled = [1, null];
  writeArchive(input, project, assets);

  const folder = path.join(dir, 'editable');
  extractProject(input, folder);
  const sourcePath = path.join(folder, 'project.js');
  const source = readFileSync(sourcePath, 'utf8');
  assert.match(source, /\.procedure\("wait %s if %b"/);
  assert.match(source, /\.whenKeyPressed\("x"/);
  assert.match(source, /control\.callProcedure\("deleted %s", \[7\]/);
  buildProject(sourcePath, output);
  assert.deepEqual(readArchive(output).project, project);

  const changed = source.replace('("x", ()', '("z", ()').replace('"deleted %s", [7]', '"deleted %s", [9]');
  writeFileSync(sourcePath, changed);
  buildProject(sourcePath, output);
  const hat = Object.values(blocks).find(b => b.opcode === 'event_whenkeypressed');
  const orphanCall = Object.values(blocks).find(b => b.opcode === 'procedures_call' && b.mutation.proccode === 'deleted %s');
  hat.fields.KEY_OPTION[0] = 'z';
  orphanCall.inputs['old-id'][1][1] = '9';
  assert.deepEqual(readArchive(output).project, project);
});

test('parentless prototypes use their unique definition and isolate ambiguous or orphaned blocks', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'scratch-prototype-parent-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const cli = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
  const run = (command, from, to) => execFileSync(process.execPath, [cli, command, from, '-o', to], {stdio: 'pipe'});
  const input = path.join(dir, 'input.sb3'), output = path.join(dir, 'output.sb3');
  const js = path.join(dir, 'author.js'), folder = path.join(dir, 'extracted');
  writeFileSync(js, [
    "import {Stage, control} from 'scratch-js-sb3-converter/blocks';",
    'const stage = Stage();',
    'const pause = stage.procedure("pause %s", (duration) => { control.wait(duration); control.wait(4); });',
    'const ambiguous = stage.procedure("ambiguous", () => {});',
    'stage.whenFlagClicked(() => { pause(1); });',
    'stage.whenKeyPressed("x", () => {});'
  ].join('\n'));
  run('build', js, input);
  const {project, assets} = readArchive(input);
  const blocks = project.targets[0].blocks;
  const definitions = Object.values(blocks).filter(b => b.opcode === 'procedures_definition');
  for (const definition of definitions) delete blocks[definition.inputs.custom_block[1]].parent;
  const shared = definitions.find(b => blocks[b.inputs.custom_block[1]].mutation.proccode === 'ambiguous');
  blocks.otherDefinition = structuredClone(shared);
  blocks.orphanPrototype = structuredClone(blocks[shared.inputs.custom_block[1]]);
  writeArchive(input, project, assets);

  run('extract', input, folder);
  const sourcePath = path.join(folder, 'project.js');
  const source = readFileSync(sourcePath, 'utf8');
  assert.match(source, /\.procedure\("pause %s"/);
  assert.match(source, /\.whenFlagClicked\(/);
  assert.match(source, /\.whenKeyPressed\("x"/);
  assert.doesNotMatch(source, /\.procedure\("ambiguous"/);
  const raw = JSON.parse(readFileSync(path.join(folder, 'project-data.json'), 'utf8')).targets.stage.raw;
  assert.deepEqual(raw, {});
  const records = [...source.matchAll(/^stage\.block\(("(?:\\.|[^"\\])*")/gm)].map(match => JSON.parse(match[1]));
  assert.deepEqual(records.sort(), [
    Object.keys(blocks).find(id => blocks[id] === shared), shared.inputs.custom_block[1],
    'otherDefinition', 'orphanPrototype'
  ].sort());
  run('build', sourcePath, output);
  assert.deepEqual(readArchive(output).project, project);

  assert.match(source, /control\.wait\(4\)/);
  writeFileSync(sourcePath, source.replace('control.wait(4)', 'control.wait(7)'));
  run('build', sourcePath, output);
  const literal = Object.values(blocks).find(b => b.inputs?.DURATION?.[1]?.[1] === '4');
  literal.inputs.DURATION[1][1] = '7';
  assert.deepEqual(readArchive(output).project, project);
});
