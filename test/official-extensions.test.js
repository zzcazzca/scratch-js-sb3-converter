import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as bindings from 'scratch-js-sb3-converter/blocks';
import {buildProject, extractProject} from 'scratch-js-sb3-converter';
import {readArchive, writeArchive} from '../src/archive.js';

// Independent fixture derived from all 13 builtinExtensions in @scratch/scratch-vm
// 16.0.1 and their getInfo() results. Each row gives [opcode, blockType, ...args].
// Each arg gives its slot and primitive tag, inline field or shadow opcode/field.
const extensions = JSON.parse(readFileSync(new URL('./fixtures/extension-blocks.json', import.meta.url)));
const standalone = [['note', 'NOTE', '64'], ['matrix', 'MATRIX', '0010000100111110010000100']];
for (const [extension, {menus}] of Object.entries(extensions)) {
  for (const name of menus) standalone.push([extension + '_menu_' + name, name, 'edited menu']);
}

function sourceForBlocks() {
  const names = ['Stage', 'workspace', ...Object.keys(extensions)];
  const lines = ["import {" + names.join(', ') + "} from 'scratch-js-sb3-converter/blocks';", 'const stage = Stage();'];
  for (const [extension, {blocks}] of Object.entries(extensions)) {
    for (const [name, type, ...args] of blocks) {
      const call = extension + '.' + name + '(' + args.map(arg => JSON.stringify(arg.at(-1))).join(', ') + ')';
      if (type === 'hat') lines.push('stage.when(' + call + ', () => {});');
      else if (type === 'command') lines.push('stage.stack(() => { ' + call + '; });');
      else lines.push('stage.reporter(() => ' + call + ');');
    }
  }
  for (const [opcode, , choice] of standalone) {
    lines.push('stage.reporter(() => workspace.menu(' + JSON.stringify(opcode) + ', ' + JSON.stringify(choice) + '), {shadow:true});');
  }
  return lines.join('\n');
}

test('every registered Scratch extension block and menu builds, extracts to named JS and rebuilds losslessly', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'scratch-extension-test-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const source = path.join(dir, 'source.js');
  const sb3 = path.join(dir, 'all.sb3');
  writeFileSync(source, sourceForBlocks());
  buildProject(source, sb3);
  const before = readArchive(sb3);
  assert.deepEqual(before.project.extensions.slice().sort(), Object.keys(extensions).sort());
  const records = before.project.targets[0].blocks;
  const roots = new Map(Object.entries(records).filter(([, b]) => b.topLevel).map(([id, b]) => [b.opcode, {id, b}]));
  assert.equal(roots.size, 98 + 39);

  for (const [extension, {blocks}] of Object.entries(extensions)) {
    for (const [method, , ...args] of blocks) {
      const opcode = extension + '_' + method;
      assert.equal(typeof bindings[extension][method], 'function', method);
      const {id, b} = roots.get(opcode);
      const fields = {}, inputs = [];
      for (const arg of args) {
        const [slot, kind] = arg;
        const choice = String(arg.at(-1));
        if (kind === 'field') {
          fields[slot] = [choice, null];
          continue;
        }
        inputs.push(slot);
        if (kind === 'menu') {
          const [mode, ref] = b.inputs[slot];
          assert.equal(mode, 1, opcode + '.' + slot);
          const shadow = records[ref];
          assert.deepEqual([shadow.opcode, shadow.parent, shadow.shadow, shadow.fields],
            [arg[2], id, true, {[arg[3]]: [choice, null]}], opcode + '.' + slot);
        } else {
          assert.deepEqual(b.inputs[slot], [1, [kind, choice]], opcode + '.' + slot);
        }
      }
      assert.deepEqual(Object.keys(b.inputs).sort(), inputs.sort(), opcode);
      assert.deepEqual(b.fields, fields, opcode);
    }
  }
  for (const [opcode, slot, choice] of standalone) assert.deepEqual(roots.get(opcode).b.fields, {[slot]:[choice,null]});

  // Numeric dropdowns can be serialized as actual numbers by existing editors.
  roots.get('note').b.fields.NOTE[0] = 62;
  records[roots.get('music_playNoteForBeats').b.inputs.NOTE[1]].fields.NOTE[0] = 65;
  writeArchive(sb3, before.project, before.assets);

  const extracted = path.join(dir, 'extracted');
  assert.deepEqual(extractProject(sb3, extracted), []);
  const js = readFileSync(path.join(extracted,'project.js'), 'utf8');
  assert.doesNotMatch(js, /\.block\(/);
  for (const [extension, {blocks}] of Object.entries(extensions)) {
    for (const [method] of blocks) assert.ok(js.includes(extension + '.' + method + '('), method);
  }
  const rebuilt = path.join(dir, 'rebuilt.sb3');
  buildProject(path.join(extracted, 'project.js'), rebuilt);
  assert.deepEqual(readArchive(rebuilt), before);
});

test('editing independent covered menus and detached notes retains the active reporter references', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'scratch-covered-menus-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const js = path.join(dir, 'music.js'), sb3 = path.join(dir, 'music.sb3');
  writeFileSync(js, `
    import {Stage, data, music, microbit, videoSensing, workspace} from 'scratch-js-sb3-converter/blocks';
    const stage = Stage({variables:{value: 42}});
    const note = stage.reporter(() => workspace.menu('note', '61'), {shadow:true});
    stage.when(microbit.whenButtonPressed(data.get('value'), 'B'), () => {
      music.playNoteForBeats(data.get('value'), 1, note);
    });
    stage.reporter(() => videoSensing.videoOn(data.get('value'), data.get('value'),
      {ATTRIBUTE:'direction', SUBJECT:'Stage'}));
  `);
  buildProject(js, sb3);
  const dest = path.join(dir, 'editable');
  assert.deepEqual(extractProject(sb3, dest), []);
  const edited = path.join(dest, 'project.js');
  const source = readFileSync(edited, 'utf8');
  const update = source.replace('workspace.menu("note", "61")', 'workspace.menu("note", "67")')
    .replace('"ATTRIBUTE": "direction"', '"ATTRIBUTE": "motion"');
  assert.doesNotMatch(update, /\.block\(|"ATTRIBUTE": "direction"|workspace\.menu\("note", "61"\)/);
  const original = readArchive(sb3);
  writeFileSync(edited, update);
  buildProject(edited, sb3);
  const blocks = original.project.targets[0].blocks;
  const all = Object.values(blocks);
  const video = all.find(b => b.opcode === 'videoSensing_videoOn');
  const playedNote = all.find(b => b.opcode === 'music_playNoteForBeats');
  const button = all.find(b => b.opcode === 'microbit_whenButtonPressed');
  assert.deepEqual(blocks[button.inputs.BTN[2]].fields, {buttons: ['B', null]});
  assert.deepEqual(blocks[video.inputs.SUBJECT[2]].fields, {SUBJECT:['Stage',null]});
  const note = blocks[playedNote.inputs.NOTE[2]];
  assert.equal(note.topLevel, true);
  assert.deepEqual(note.fields.NOTE, ['61',null]);
  note.fields.NOTE[0] = '67';
  const attribute = blocks[video.inputs.ATTRIBUTE[2]];
  assert.deepEqual(attribute.fields.ATTRIBUTE, ['direction',null]);
  attribute.fields.ATTRIBUTE[0] = 'motion';
  assert.deepEqual(readArchive(sb3), original);
});
