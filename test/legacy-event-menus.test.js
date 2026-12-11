import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {readArchive, writeArchive} from '../src/archive.js';
import {buildProject, extractProject} from '../src/index.js';

test('mixed-case broadcasts and stale dropdown selections remain editable without adding registry entries', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'scratch-event-choices-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const author = path.join(dir, 'author.js'), archive = path.join(dir, 'original.sb3');
  const extracted = path.join(dir, 'extracted'), rebuilt = path.join(dir, 'rebuilt.sb3');
  writeFileSync(author, `import {Stage, data, events} from 'scratch-js-sb3-converter/blocks';
    const stage = Stage({variables:{message:'go'}});
    stage.whenBroadcastReceived('go', () => {
      events.broadcastAndWait('go');
      events.broadcast(data.get('message'), 'go');
    });
    stage.whenBackdropSwitches('Backdrop', () => {});`);
  buildProject(author, archive);
  const {project, assets} = readArchive(archive);
  const stage = project.targets[0];
  const [id] = Object.keys(stage.broadcasts);
  const block = opcode => Object.values(stage.blocks).find(b => b.opcode === opcode);
  const event = block('event_whenbroadcastreceived'), direct = block('event_broadcastandwait');
  const dynamic = block('event_broadcast'), backdrop = block('event_whenbackdropswitchesto');
  event.fields.BROADCAST_OPTION = ['Go', id];
  stage.broadcasts['duplicate-id'] = 'go';
  direct.inputs.BROADCAST_INPUT[1] = [11, 'GO', 'duplicate-id'];
  dynamic.inputs.BROADCAST_INPUT[2] = [11, 'Deleted', 'absent-id'];
  backdrop.fields.BACKDROP[0] = 'Deleted backdrop';
  writeArchive(archive, project, assets);
  assert.deepEqual(extractProject(archive, extracted), []);
  const sourcePath = path.join(extracted, 'project.js');
  const source = readFileSync(sourcePath, 'utf8');
  assert.match(source, /whenBroadcastReceived\("Go",/);
  assert.match(source, /broadcastAndWait\(\{"name":"GO","id":"duplicate-id"\}\)/);
  assert.match(source, /broadcast\(data\.get\("message"\), \{"name":"Deleted","id":"absent-id"\}\)/);
  assert.match(source, /whenBackdropSwitches\("Deleted backdrop",/);
  buildProject(sourcePath, rebuilt);
  assert.deepEqual(readArchive(rebuilt).project, project);

  writeFileSync(sourcePath, source.replace('whenBroadcastReceived("Go",', 'whenBroadcastReceived("GO",')
    .replace('"name":"GO","id":"duplicate-id"', '"name":"Changed","id":"absent-id"')
    .replace('whenBackdropSwitches("Deleted backdrop"', 'whenBackdropSwitches("Backdrop"'));
  buildProject(sourcePath, rebuilt);
  event.fields.BROADCAST_OPTION[0] = 'GO';
  direct.inputs.BROADCAST_INPUT[1] = [11, 'Changed', 'absent-id'];
  backdrop.fields.BACKDROP[0] = 'Backdrop';
  assert.deepEqual(readArchive(rebuilt).project, project);
});
