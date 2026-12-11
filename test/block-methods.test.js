import assert from 'node:assert/strict';
import test from 'node:test';
import {readAuthor} from '../src/author.js';
import {compileBlocks} from '../src/compile-blocks.js';
import {decompileBlocks} from '../src/decompile-blocks.js';

const stage = {name: 'Stage', isStage: true, lists: {global: ['map', []]}, variables: {}, costumes: []};
const cat = {name: 'Cat', isStage: false, lists: {local: ['map', []]}, variables: {v: ['index', 1]},
  costumes: [{name: 'tile'}], sounds: []};

function build(script) {
  const source = "import {Stage, Sprite, looks, data, operator, sensing} from 'scratch-js-sb3-converter/blocks';\n" +
    "const stage = Stage(); const cat = Sprite({name:'Cat'});\n" + script;
  const {imports, targets} = readAuthor(source);
  const {stacks} = compileBlocks(targets.get('cat').scripts, {target:cat, stage, alias:'cat', imports});
  return [...stacks.values()][0].blocks;
}

test('list scope, dynamic menus and nested key conditions survive editable scripts', () => {
  const blocks = build(`cat.whenKeyPressed("x", () => {
    if (sensing.keyPressed(operator.join("a", ""), "space") && !sensing.mouseDown()) {
      data.replaceItemOfList("map", data.get("index") + 1, data.listContents("map", "global"));
      looks.switchCostume(data.itemOfList("map", 2, "global"), "tile");
    }
  });`);
  const {warnings, scripts} = decompileBlocks({...cat, blocks}, stage, 'cat');
  assert.deepEqual(warnings, []);
  const [script] = scripts;
  assert.match(script.source, /sensing\.keyPressed\(operator\.join\("a", ""\), "space"\)/);
  assert.match(script.source, /data\.listContents\("map", "global"\)/);
  assert.deepEqual(build(script.source), blocks);
  const updated = build(script.source.replace('data.itemOfList("map", 2, "global")', 'data.itemOfList("map", 3)'));
  const item = Object.values(updated).find(b => b.opcode === 'data_itemoflist');
  assert.deepEqual(item.fields.LIST, ['map','local']);
  assert.deepEqual(item.inputs.INDEX, [1,[7,'3']]);
  const costume = Object.values(updated).find(b => b.opcode === 'looks_costume');
  assert.deepEqual(costume.fields.COSTUME, ['tile',null]);
});

test('deleted resource choices and out-of-scope variable IDs can be preserved explicitly', () => {
  const blocks = build(`cat.whenKeyPressed("x", () => {
    looks.switchCostume("removed costume", null);
    data.change("missing", data.get("index", "old variable id"), "missing id");
  });`);
  const {warnings, scripts} = decompileBlocks({...cat, blocks}, stage, 'cat');
  assert.deepEqual(warnings, []);
  assert.match(scripts[0].source, /looks\.switchCostume\("removed costume", null\)/);
  assert.deepEqual(build(scripts[0].source), blocks);
  assert.throws(() => build(scripts[0].source.replace('"removed costume", null', '"typo"')), /未声明的资源/);
});

test('empty Boolean sockets, thought bubbles and variable monitors produce editable calls', () => {
  const blocks = build(`cat.whenFlagClicked(() => {
    if (!false) {
      data.showVariable("index");
      looks.think("Ready?");
      data.hideVariable("index");
    }
  });`);
  const not = Object.values(blocks).find(block => block.opcode === 'operator_not');
  not.inputs.OPERAND = [1, null];

  const {warnings, scripts} = decompileBlocks({...cat, blocks}, stage, 'cat');
  assert.deepEqual(warnings, []);
  const source = scripts[0].source;
  assert.match(source, /if \(\(!false\)\)/);
  assert.match(source, /data\.showVariable\("index"\)/);
  assert.match(source, /data\.hideVariable\("index"\)/);
  const updated = build(source.replace('looks.think("Ready?")', 'looks.think("Go!")'));
  const thought = Object.values(updated).find(block => block.opcode === 'looks_think');
  assert.deepEqual(thought.inputs.MESSAGE, [1, [10, 'Go!']]);
});
