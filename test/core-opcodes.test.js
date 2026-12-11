import assert from 'node:assert/strict';
import test from 'node:test';
import {readAuthor} from '../src/author.js';
import {compileBlocks} from '../src/compile-blocks.js';
import {decompileBlocks} from '../src/decompile-blocks.js';

const stage = {name: 'Stage', isStage: true, costumes: [{name: 'sky'}], variables: {}, lists: {}};
const cat = {name: 'Cat', isStage: false, costumes: [], sounds: [], variables: {}, lists: {items: ['items', []]}};

function compile(body) {
  const {imports, targets} = readAuthor(`
    import {Stage, Sprite, motion, looks, sensing, sound, data, workspace} from 'scratch-js-sb3-converter/blocks';
    const stage = Stage(); const cat = Sprite({name: "Cat"});
    ${body}
  `);
  const {stacks} = compileBlocks(targets.get('cat').scripts, {alias: 'cat', target: cat, stage, imports});
  return Object.assign({}, ...[...stacks.values()].map(s => s.blocks));
}

test('motion, looks, sound and sensing build, extract and recompile through named editable calls', () => {
  const body = `cat.whenFlagClicked(() => {
    motion.glideTo(1, 20, -30);
    motion.glideToTarget(2, "_mouse_");
    motion.glideToTarget(2, sensing.username(), "_random_");
    motion.bounceOnEdge();
    motion.scrollRight(5);
    motion.scrollUp(-5);
    motion.alignScene("middle");
    looks.sayFor(motion.xScroll(), 3);
    looks.thinkFor(motion.yScroll(), 3);
    looks.hideAllSprites();
    looks.switchBackdropAndWait("sky");
    looks.nextBackdrop();
    looks.changeStretch(5);
    looks.setStretch(100);
    looks.say(looks.backdrop("name"));
    sound.setEffect("PITCH", 20);
    sound.changeEffect("PAN", -10);
    sound.clearEffects();
    looks.say(sound.beatsMenu("1"));
    looks.say(sound.effectsMenu("PITCH"));
    if (sensing.touchingColor("#123abc")) { looks.show(); }
    if (sensing.colorTouchingColor("#ff22dd", sensing.answer())) { looks.hide(); }
    looks.say(sensing.distanceTo("_mouse_"));
    looks.say(sensing.distanceTo(sensing.answer(), "Cat"));
    sensing.setDragMode("draggable");
    sensing.resetTimer();
    looks.say(sensing.current("DAYOFWEEK"));
    looks.say(sensing.daysSince2000());
    looks.say(sensing.loudness());
    if (sensing.isLoud()) { looks.say("loud"); }
    if (sensing.online()) { looks.say(sensing.userId()); }
  });`;
  const blocks = compile(body);
  const matches = (opcode, source = blocks) => Object.values(source).filter(b => b.opcode === opcode);
  assert.deepEqual({...matches('motion_glidesecstoxy')[0].inputs},
    {SECS: [1, [4, '1']], X: [1, [4, '20']], Y: [1, [4, '-30']]});
  const glide = matches('motion_glideto')[1].inputs.TO;
  assert.equal(glide[0], 3);
  assert.equal(blocks[glide[1]].opcode, 'sensing_username');
  assert.equal(blocks[glide[2]].opcode, 'motion_glideto_menu');
  assert.deepEqual({...blocks[glide[2]].fields}, {TO: ['_random_', null]});
  const distance = matches('sensing_distanceto')[1].inputs.DISTANCETOMENU;
  assert.equal(distance[0], 3);
  assert.equal(blocks[distance[2]].opcode, 'sensing_distancetomenu');
  assert.deepEqual({...blocks[distance[2]].fields}, {DISTANCETOMENU: ['Cat', null]});
  const color = matches('sensing_coloristouchingcolor')[0].inputs;
  assert.deepEqual(color.COLOR, [1, [9, '#ff22dd']]);
  assert.equal(blocks[color.COLOR2[1]].opcode, 'sensing_answer');
  assert.equal(color.COLOR2[2][0], 9);
  assert.deepEqual(matches('sound_changeeffectby')[0].inputs.VALUE, [1, [4, '-10']]);
  assert.deepEqual(matches('sound_changeeffectby')[0].fields.EFFECT, ['PAN', null]);
  const {scripts, warnings} = decompileBlocks({...cat, blocks}, stage, 'cat');
  assert.deepEqual(warnings, []);
  assert.equal(scripts.length, 1);
  const js = scripts[0].source;
  assert.deepEqual(compile(js), blocks);
  for (const [method] of body.matchAll(/(?:motion|looks|sensing|sound)\.\w+(?=\()/g)) {
    assert.ok(js.includes(method + '('), method);
  }
  const edited = compile(js.replaceAll('#123abc', '#5689ff').replace('sensing.answer(), "Cat"', '"_mouse_"'));
  assert.deepEqual(matches('sensing_touchingcolor', edited)[0].inputs.COLOR, [1, [9, '#5689ff']]);
  assert.equal(matches('sensing_distanceto', edited)[1].inputs.DISTANCETOMENU[0], 1);
});

test('detached glide and distance dropdowns keep their workspace positions and choices', () => {
  const body = `cat.reporter(() => workspace.menu('glideTarget', '_random_'), {x:0, y:12, shadow:true});
    cat.reporter(() => workspace.menu('distanceTarget', 'Cat'), {x:20, y:20, shadow:true});`;
  const blocks = compile(body);
  const {warnings, scripts} = decompileBlocks({...cat, blocks}, stage, 'cat');
  assert.deepEqual(warnings, []);
  assert.deepEqual(compile(scripts.map(s => s.source).join('\n')), blocks);
});

test('legacy Scratch editor list index shadows retain the menu opcode under both socket modes', () => {
  const body = `cat.stack(() => {
    data.deleteOfList('items', workspace.menu('listIndexAll', 'all'));
    looks.say(data.itemOfList('items', workspace.menu('listIndexRandom', sensing.answer(), 'random')));
  });`;
  const blocks = compile(body);
  const find = opcode => Object.values(blocks).find(b => b.opcode === opcode);
  const unobscured = find('data_deleteoflist').inputs.INDEX;
  assert.equal(unobscured[0], 1);
  assert.equal(blocks[unobscured[1]].opcode, 'data_listindexall');
  assert.deepEqual(blocks[unobscured[1]].fields.INDEX, ['all', null]);
  const covered = find('data_itemoflist').inputs.INDEX;
  assert.equal(covered[0], 3);
  assert.equal(blocks[covered[1]].opcode, 'sensing_answer');
  assert.equal(blocks[covered[2]].opcode, 'data_listindexrandom');
  assert.deepEqual(blocks[covered[2]].fields.INDEX, ['random', null]);
  const {warnings, scripts} = decompileBlocks({...cat, blocks}, stage, 'cat');
  assert.deepEqual(warnings, []);
  assert.match(scripts[0].source, /workspace\.menu\("listIndexRandom", sensing\.answer\(\), "random"\)/);
  assert.deepEqual(compile(scripts[0].source), blocks);
});

test('non-default primitive shadows and shadowless inputs remain editable through legacy socket forms', () => {
  const blocks = compile(`cat.whenFlagClicked(() => {
    motion.goTo(0, sensing.mouseX());
    looks.say(sensing.answer());
    looks.say("unused");
    looks.say("unused");
    looks.say("unused");
  });`);
  const goto = Object.values(blocks).find(b => b.opcode === 'motion_gotoxy');
  const say = Object.values(blocks).filter(b => b.opcode === 'looks_say');
  const answer = say[0].inputs.MESSAGE[1];
  goto.inputs.X = [1, [10, '010']];
  goto.inputs.Y[2] = [4, '5'];
  say[0].inputs.MESSAGE = [2, answer];
  say[1].inputs.MESSAGE = [3, [8, -45], [9, '#123abc']];
  say[2].inputs.MESSAGE = [2, [7, 1]];
  say[3].inputs.MESSAGE = [2, null];

  const {warnings, scripts} = decompileBlocks({...cat, blocks}, stage, 'cat');
  assert.deepEqual(warnings, []);
  const js = scripts[0].source;
  assert.match(js, /workspace\.shadow\("text", "010"\)/);
  assert.match(js, /workspace\.shadow\("number", "5", sensing\.mouseX\(\)\)/);
  assert.match(js, /workspace\.noShadow\(sensing\.answer\(\)\)/);
  assert.match(js, /workspace\.shadow\("color", "#123abc", workspace\.shadow\("angle", -45\)\)/);
  assert.match(js, /workspace\.noShadow\(workspace\.shadow\("integer", 1\)\)/);
  assert.match(js, /workspace\.noShadow\(null\)/);
  assert.deepEqual(compile(js), blocks);

  const edited = compile(js.replace('"text", "010"', '"positiveNumber", "20"')
    .replace('"number", "5", sensing.mouseX()', '"wholeNumber", 11, sensing.mouseY()')
    .replace('workspace.noShadow(sensing.answer())', 'workspace.noShadow(sensing.loudness())'));
  const move = Object.values(edited).find(b => b.opcode === 'motion_gotoxy');
  assert.deepEqual(move.inputs.X, [1, [5, '20']]);
  assert.deepEqual(move.inputs.Y[2], [6, 11]);
  assert.equal(edited[move.inputs.Y[1]].opcode, 'sensing_mousey');
  const message = Object.values(edited).find(b => b.opcode === 'looks_say').inputs.MESSAGE;
  assert.equal(message[0], 2);
  assert.equal(edited[message[1]].opcode, 'sensing_loudness');
});
