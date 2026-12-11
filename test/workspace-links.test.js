import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {buildProject, extractProject} from '../src/index.js';
import {readArchive} from '../src/archive.js';

const declarations = `import {Stage, looks, control, data, operator, workspace} from 'scratch-js-sb3-converter/blocks';
const stage = Stage({variables: {frame: 1}});
stage.whenFlagClicked(() => {
  looks.switchBackdrop(data.get('frame'), first);
  looks.switchBackdrop(second);
  if (condition) { control.wait(amount); }
});
const task = stage.procedure('task', () => {}, {detachedInputs: {old: removed}});
const first = stage.reporter(() => workspace.menu('backdrop', 'Spring'), {x:25,y:20,shadow:true});
const second = stage.reporter(() => workspace.menu('backdrop', 'Summer'), {x:75,y:20,shadow:true});
const condition = stage.reporter(() => operator.equals(1, 1));
const amount = stage.reporter(() => data.get('frame'));
const removed = stage.reporter(() => workspace.parameter('previous', 'boolean'), {shadow:true});`;

function temp(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'scratch-workspace-links-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  return dir;
}

test('shared workspace menus, reporters and removed procedure inputs retain their identities through edits', t => {
  const dir = temp(t), js = path.join(dir, 'input.js'), sb3 = path.join(dir, 'input.sb3');
  const folder = path.join(dir, 'editable'), edited = path.join(folder, 'project.js');
  writeFileSync(js, declarations);
  buildProject(js, sb3);
  const original = readArchive(sb3).project;
  const blocks = original.targets[0].blocks;
  const menus = Object.entries(blocks).filter(([, b]) => b.opcode === 'looks_backdrops');
  assert.equal(menus.length, 2);
  assert.ok(menus.every(([, b]) => b.topLevel && b.shadow && b.parent === null));
  const [spring] = menus.find(([, b]) => b.fields.BACKDROP[0] === 'Spring');
  const [summer] = menus.find(([, b]) => b.fields.BACKDROP[0] === 'Summer');
  const switches = Object.values(blocks).filter(b => b.opcode === 'looks_switchbackdropto');
  assert.equal(switches[0].inputs.BACKDROP[2], spring);
  assert.deepEqual(switches[1].inputs.BACKDROP, [1, summer]);
  assert.deepEqual(extractProject(sb3, folder), []);
  const text = readFileSync(edited, 'utf8');
  buildProject(edited, sb3);
  assert.deepEqual(readArchive(sb3).project, original);
  const change = text.replace('workspace.menu("backdrop", "Spring")', 'workspace.menu("backdrop", "Autumn")')
    .replace('looks.switchBackdrop(data.get("frame"), Spring)', 'looks.switchBackdrop(data.get("frame"), Summer)')
    .replace(/, "detachedInputs": \{"old": previous\}/, '');
  assert.ok(!change.includes('"detachedInputs"'));
  writeFileSync(edited, change);
  buildProject(edited, sb3);
  blocks[spring].fields.BACKDROP[0] = 'Autumn';
  switches[0].inputs.BACKDROP[2] = summer;
  const proto = Object.values(blocks).find(b => b.opcode === 'procedures_prototype');
  delete proto.inputs.old;
  assert.deepEqual(readArchive(sb3).project, original);
});

test('workspace links reject missing declarations, wrong socket types and circular value dependencies', t => {
  const dir = temp(t), js = path.join(dir, 'input.js'), sb3 = path.join(dir, 'output.sb3');
  for (const [source, expected] of [
    [declarations.replace('const first =', 'const renamed ='), /Unknown workspace menu/],
    [declarations.replace("workspace.menu('backdrop', 'Spring')", "workspace.menu('costume', 'Spring')"), /incompatible workspace reporter/],
    [declarations.replace('if (condition)', 'if (amount)'), /incompatible workspace reporter/],
    [declarations.replace('old: removed', 'old: missing'), /Unknown workspace reporter/],
    [declarations + '\nconst cycle = stage.reporter(() => operator.not(cycle));', /Cyclic workspace/],
  ]) {
    writeFileSync(js, source);
    assert.throws(() => buildProject(js, sb3), expected);
  }
});
