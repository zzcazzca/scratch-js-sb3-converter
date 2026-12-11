import assert from 'node:assert/strict';
import test from 'node:test';
import {readAuthor} from '../src/author.js';
import {compileBlocks} from '../src/compile-blocks.js';

const stage = {
  isStage: true, variables: {points: ['score', 0]}, lists: {ranking: ['rank', []]},
  costumes: [{name: 'one'}], sounds: [],
};

function compile(body) {
  const {imports, targets} = readAuthor(`
    import {Stage, data, workspace, operator} from 'scratch-js-sb3-converter/blocks';
    const stage = Stage();
    ${body}
  `);
  const {stacks} = compileBlocks(targets.get('stage').scripts, {alias: 'stage', stage, target: stage, imports});
  return [...stacks.values()];
}

test('loose commands and compound reporters create real workspace roots at authored positions', () => {
  const [statements, expression, parameter, menu] = compile(`
    stage.stack(() => {
      data.set('score', workspace.parameter('amount', 'string/number'));
      if (workspace.parameter('ready?', 'boolean')) { data.change('score', 1); }
    }, {x:-8,y:14});
    stage.reporter(() => operator.round(data.get('score') + 4), {x:61,y:-2});
    stage.reporter(() => workspace.parameter('amount', 'string/number'), {x:1,y:2,shadow:true});
    stage.reporter(() => workspace.menu('backdrop', 'one'), {x:0,y:0,shadow:true});
  `);
  const entry = statements.blocks[statements.root];
  assert.equal(entry.opcode, 'data_setvariableto');
  assert.deepEqual([entry.topLevel, entry.parent, entry.x, entry.y], [true,null,-8,14]);
  const looseParam = statements.blocks[entry.inputs.VALUE[1]];
  assert.equal(looseParam.opcode, 'argument_reporter_string_number');
  assert.equal(looseParam.parent, statements.root);
  const condition = statements.blocks[entry.next];
  assert.equal(condition.parent, statements.root);
  assert.equal(statements.blocks[condition.inputs.CONDITION[1]].opcode, 'argument_reporter_boolean');
  const read = expression.blocks[expression.root];
  assert.deepEqual([read.opcode,read.x,read.y], ['operator_round',61,-2]);
  assert.equal(expression.blocks[read.inputs.NUM[1]].parent, expression.root);
  const arg = parameter.blocks[parameter.root];
  assert.deepEqual([arg.shadow,arg.topLevel,arg.fields.VALUE], [true,true,['amount',null]]);
  assert.deepEqual(menu.blocks[menu.root].fields.BACKDROP, ['one',null]);
  assert.equal(menu.blocks[menu.root].shadow, true);
});

test('top-level variables and lists use compact Scratch tuples with optional layout', () => {
  const [variable, list] = compile(`
    stage.reporter(() => data.get('score'));
    stage.reporter(() => data.listContents('rank'), {x:0,y:-12});
  `);
  assert.deepEqual(variable.blocks[variable.root], [12,'score','points']);
  assert.deepEqual(list.blocks[list.root], [13,'rank','ranking',0,-12]);
});

test('workspace declarations reject malformed layout, empty stacks and command/reporter mismatches', () => {
  for (const source of [
    'stage.stack(() => {});',
    'stage.stack(() => { data.set("score", 1); }, {x:1});',
    'stage.stack((arg) => { data.set("score", arg); });',
    'stage.reporter(() => data.set("score", 1));',
    'stage.reporter(() => data.get("score"), {shadow:true});',
    'stage.reporter(() => workspace.menu("invalid", "one"));',
  ]) assert.throws(() => compile(source), Error, source);
});
