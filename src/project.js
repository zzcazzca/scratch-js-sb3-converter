import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeTarget, readLocalFile, wavInfo } from './assets.js';
import { readAuthor } from './author.js';
import { compileBlocks } from './compile-blocks.js';
import { restoreStacks } from './identity.js';
import {EXTENSION_IDS} from './extension-spec.js';
import { writeArchive } from './archive.js';

export const digest = (bytes, algorithm = 'sha256') => createHash(algorithm).update(bytes).digest('hex');

function addAsset(map, name, bytes) {
  if (map.has(name) && !map.get(name).equals(bytes)) throw new Error('Conflicting asset bytes: ' + name);
  map.set(name, bytes);
}

function readMetadata(base, config) {
  if (!config) return { header: {meta:{semver:'3.0.0',agent:'scratch-js-sb3-converter'}, monitors:[], extensions:[]}, assets:[], targets:{} };
  const meta = JSON.parse(readLocalFile(base, config.source));
  if (meta.version !== 1 || !meta.header || !Array.isArray(meta.assets) || !meta.targets) throw new Error('Invalid project metadata');
  return meta;
}

function importedAssets(base, metadata, nativeTargets) {
  const assets = new Map(), changed = new Map();
  for (const asset of metadata.assets) {
    const bytes = readLocalFile(base, asset.file);
    let name = asset.name;
    if (digest(bytes) !== asset.sha256) {
      const extension = path.extname(name).toLowerCase();
      const id = digest(bytes, 'md5');
      name = id + extension;
      changed.set(asset.name, {name, id});
    }
    addAsset(assets, name, bytes);
  }
  for (const target of nativeTargets) for (const field of ['costumes', 'sounds']) {
    for (const entry of target[field]) {
      const old = entry.md5ext ?? (entry.assetId + '.' + entry.dataFormat);
      const replacement = changed.get(old);
      if (replacement) {
        entry.assetId = replacement.id;
        if ('md5ext' in entry) entry.md5ext = replacement.name;
        if ('md5' in entry) entry.md5 = replacement.name;
        if (field === 'sounds' && replacement.name.endsWith('.wav')) Object.assign(entry, wavInfo(assets.get(replacement.name)));
      }
      if (changed.has(entry.textLayerMD5)) entry.textLayerMD5 = changed.get(entry.textLayerMD5).name;
    }
  }
  return assets;
}

const extensionIds = new Set(EXTENSION_IDS);

export function usedExtensions(targets) {
  const result = new Set();
  for (const target of targets) for (const block of Object.values(target.blocks)) {
    if (typeof block?.opcode !== 'string') continue;
    const id = block.opcode.split('_', 1)[0];
    if (extensionIds.has(id)) result.add(id);
  }
  return result;
}

// Older extracted sources predate implicitExtensions. Recover the original
// use of extensions from their identity plans and original explicit block IDs.
function legacyImplicitExtensions(meta, objects) {
  const original = [];
  for (const [alias, target] of objects) {
    const info = meta.targets[alias];
    if (!info) continue;
    const records = {...info.raw};
    for (const id of info.order ?? []) if (target.blocks[id]) records[id] = target.blocks[id];
    for (const plan of info.scripts ?? []) {
      for (const node of plan.identity.nodes) records[node.original] = node;
    }
    original.push({blocks: records});
  }
  return usedExtensions(original);
}

export function assemble(source) {
  const base = path.dirname(path.resolve(source));
  const {targets, imports, project} = readAuthor(readFileSync(source, 'utf8'));
  const meta = readMetadata(base, project);
  const authoredAssets = new Map(), native = [], objects = new Map();
  let stage, nextLayer = 1;
  for (const [alias, desc] of targets) {
    const target = makeTarget(desc.kind, desc.config, base, desc.kind === 'Stage' ? 0 : nextLayer++, authoredAssets, alias);
    if (desc.kind === 'Stage') stage = target;
    if (Object.hasOwn(desc.config, 'native')) native.push(target);
    objects.set(alias, target);
  }
  for (const [alias, target] of objects) {
    const authored = targets.get(alias);
    const {stacks} = compileBlocks(authored.scripts, {target, stage, imports, alias});
    target.blocks = restoreStacks(stacks, Object.hasOwn(meta.targets, alias) ? meta.targets[alias] : undefined, authored.blocks);
  }
  const assets = importedAssets(base, meta, native);
  for (const [name, bytes] of authoredAssets) addAsset(assets, name, bytes);
  const list = [stage, ...[...objects.values()].filter(t => t !== stage)];
  const header = {...meta.header};
  const original = new Set(meta.implicitExtensions ?? (project ? legacyImplicitExtensions(meta, objects) : []));
  for (const id of usedExtensions(list)) {
    if (!original.has(id) && !header.extensions?.includes(id)) (header.extensions ??= []).push(id);
  }
  return {project:{...header, targets:list}, assets};
}

export function buildProject(source, output) {
  if (path.extname(output).toLowerCase() !== '.sb3' || path.resolve(source) === path.resolve(output)) throw new Error('Choose a separate .sb3 output file');
  const {project, assets} = assemble(source);
  writeArchive(output, project, assets);
}
