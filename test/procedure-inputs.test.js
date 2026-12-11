import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {buildProject, extractProject} from '../src/index.js';
import {readArchive, writeArchive} from '../src/archive.js';

test('procedure signature recovers omitted parameter shadows and calls with inherited warp', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'scratch-procedure-inputs-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const input = path.join(dir, 'project.sb3');
  const js = path.join(dir, 'author.js');
  writeFileSync(js, [
    "import {Stage, control} from 'scratch-js-sb3-converter/blocks';",
    'const stage = Stage();',
    'const act = stage.procedure("pause %n if %b", (seconds, enabled) => {',
    '  if (enabled) { control.wait(seconds); }',
    '}, {ids: ["n", "b"], warp: true});',
    'stage.whenKeyPressed("x", () => { act(7, true); });',
  ].join('\n'));
  buildProject(js, input);
  const {project, assets} = readArchive(input);
  const blocks = project.targets[0].blocks;
  const prototype = Object.values(blocks).find(b => b.opcode === 'procedures_prototype');
  const call = Object.values(blocks).find(b => b.opcode === 'procedures_call');
  delete blocks[prototype.inputs.n[1]];
  delete prototype.inputs.n;
  delete prototype.parent;
  delete call.mutation.warp;
  writeArchive(input, project, assets);

  const folder = path.join(dir, 'extracted');
  assert.deepEqual(extractProject(input, folder), []);
  const extracted = path.join(folder, 'project.js');
  const source = readFileSync(extracted, 'utf8');
  assert.match(source, /"omittedInputs":\["n"\]/);
  assert.match(source, /control\.wait\(seconds\)/);
  const result = path.join(dir, 'result.sb3');
  buildProject(extracted, result);
  assert.deepEqual(readArchive(result).project, project);

  const changed = source.replace('(7, true);', '(9, true);');
  assert.notEqual(changed, source);
  writeFileSync(extracted, changed);
  buildProject(extracted, result);
  call.inputs.n[1][1] = '9';
  assert.deepEqual(readArchive(result).project, project);
});
