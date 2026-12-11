import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {readArchive, writeArchive} from '../src/archive.js';
import {buildProject, extractProject} from '../src/index.js';

test('editing existing projects registers new extensions and preserves historically implicit ones', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'scratch-extension-header-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const author = path.join(dir, 'author.js');
  const archive = path.join(dir, 'input.sb3');
  const extracted = path.join(dir, 'source');
  const built = path.join(dir, 'built.sb3');
  writeFileSync(author, `import {Stage, pen} from 'scratch-js-sb3-converter/blocks';
    const stage = Stage();
    stage.whenFlagClicked(() => {pen.clear();});`);
  buildProject(author, archive);
  const {project, assets} = readArchive(archive);
  assert.deepEqual(project.extensions, ['pen']);
  project.extensions = ['vendorOne', 'vendorTwo'];
  writeArchive(archive, project, assets);
  extractProject(archive, extracted);
  const sourceFile = path.join(extracted, 'project.js');
  const source = readFileSync(sourceFile, 'utf8');
  buildProject(sourceFile, built);
  assert.deepEqual(readArchive(built).project, project);
  writeFileSync(sourceFile, source.replace('pen.clear();', 'pen.clear(); music.restForBeats(1); music.restForBeats(2);'));
  buildProject(sourceFile, built);
  assert.deepEqual(readArchive(built).project.extensions, ['vendorOne', 'vendorTwo', 'music']);

  // Projects extracted before the header snapshot also retain their original registry.
  const metaPath = path.join(extracted, 'project-data.json');
  const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
  delete meta.implicitExtensions;
  writeFileSync(metaPath, JSON.stringify(meta));
  buildProject(sourceFile, built);
  assert.deepEqual(readArchive(built).project.extensions, ['vendorOne', 'vendorTwo', 'music']);
});
