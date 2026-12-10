import { randomUUID } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { unzipSync, zipSync } from 'fflate';

const manifestName = 'project.json';
// This synchronous codec keeps the expanded project in memory during conversion.
const maxProjectBytes = 512 * 1024 * 1024;
const zipEpoch = new Date(1980, 0, 1);

function safeParts(name) {
  if (typeof name !== 'string' || /[\x00-\x1f\\:]/u.test(name)) throw new Error(`Invalid ZIP path: ${name}`);
  const parts = name.split('/');
  if (parts.some(part => !part || part === '.' || part === '..')) throw new Error(`Invalid ZIP path: ${name}`);
  return parts;
}

function safeAssetName(name) {
  if (safeParts(name).length !== 1 || name === manifestName) throw new Error(`Invalid asset name: ${name}`);
  return name;
}

function checkProject(project, assets) {
  const targets = project?.targets;
  if (!Array.isArray(targets) || targets[0]?.isStage !== true || targets.slice(1).some(t => t?.isStage !== false)) {
    throw new Error('The first target must be the only stage');
  }
  for (const target of targets) {
    for (const field of ['costumes', 'sounds']) {
      if (!Array.isArray(target[field])) throw new Error(`Missing ${field} in target ${target.name}`);
      for (const asset of target[field]) {
        const filename = asset.md5ext ?? `${asset.assetId}.${asset.dataFormat}`;
        const required = asset.textLayerMD5 ? [filename, asset.textLayerMD5] : [filename];
        for (const name of required) {
          safeAssetName(name);
          if (!assets.has(name)) throw new Error(`Missing asset in ${target.name}: ${name}`);
        }
      }
    }
  }
}

export function readArchive(inputPath) {
  if (statSync(inputPath).size > maxProjectBytes) throw new Error('SB3 exceeds the 512 MiB in-memory limit');
  let total = 0;
  const sizes = new Map();
  const contents = unzipSync(readFileSync(inputPath), {filter(entry) {
    const folder = entry.name.endsWith('/');
    const parts = safeParts(folder ? entry.name.slice(0, -1) : entry.name);
    if (folder || parts[0] === '__MACOSX' || parts.at(-1) === '.DS_Store') return false;
    const type = entry.attrs >>> 28;
    if (type && type !== 8) throw new Error(`Unsupported ZIP entry type: ${entry.name}`);
    if (sizes.has(entry.name)) throw new Error(`Duplicate ZIP entry: ${entry.name}`);
    sizes.set(entry.name, entry.originalSize);
    total += entry.originalSize;
    if (total > maxProjectBytes) throw new Error('Expanded SB3 exceeds the 512 MiB in-memory limit');
    return true;
  }});
  const names = Object.keys(contents);
  const manifests = names.filter(name => path.posix.basename(name) === manifestName);
  if (manifests.length !== 1) throw new Error('SB3 must contain one project.json');
  const manifest = manifests[0];
  const prefix = manifest.slice(0, -manifestName.length);
  const assets = new Map();
  for (const name of names) {
    if (contents[name].length !== sizes.get(name)) throw new Error(`Truncated ZIP entry: ${name}`);
    if (name === manifest || !name.startsWith(prefix)) continue;
    const leaf = name.slice(prefix.length);
    if (leaf.includes('/')) continue;
    assets.set(safeAssetName(leaf), Buffer.from(contents[name].buffer, contents[name].byteOffset, contents[name].byteLength));
  }
  const project = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(contents[manifest]));
  checkProject(project, assets);
  return { project, assets };
}

export function writeArchive(outputPath, project, assets) {
  checkProject(project, assets);
  const entries = Object.create(null);
  entries[manifestName] = Buffer.from(JSON.stringify(project));
  let total = entries[manifestName].byteLength;
  for (const name of [...assets.keys()].sort()) {
    const data = assets.get(name);
    if (!(data instanceof Uint8Array)) throw new Error(`Expected binary asset: ${name}`);
    entries[safeAssetName(name)] = data;
    total += data.byteLength;
  }
  if (total > maxProjectBytes) throw new Error('Project exceeds the 512 MiB in-memory limit');
  const archive = zipSync(entries, { level: 6, mtime: zipEpoch });
  const directory = path.dirname(outputPath);
  mkdirSync(directory, {recursive: true});
  const temporary = path.join(directory, '.sb3-' + randomUUID() + '.tmp');
  const handle = openSync(temporary, 'wx');
  try {
    try {
      writeFileSync(handle, archive);
    } finally {
      closeSync(handle);
    }
    renameSync(temporary, outputPath);
  } finally {
    try {
      unlinkSync(temporary);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}
