import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';

const whiteBackdrop = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360">' +
  '<rect width="480" height="360" fill="white"/></svg>'
);

function record(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
  return value;
}

function onlyKeys(object, allowed, label) {
  record(object, label);
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) throw new Error(`Unknown ${label} option: ${key}`);
  }
}

function nonempty(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} must be a nonempty string`);
  return value;
}

function finite(value, label, min = -Infinity, max = Infinity) {
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(`Invalid ${label}: ${value}`);
  return value;
}

export function readLocalFile(baseDir, relative) {
  nonempty(relative, 'Asset path');
  if (path.isAbsolute(relative) || path.win32.isAbsolute(relative) || /[\x00-\x1f\\:]/u.test(relative)) {
    throw new Error(`Expected a relative project file: ${relative}`);
  }
  const base = realpathSync(baseDir);
  const file = realpathSync(path.resolve(base, relative));
  const fromBase = path.relative(base, file);
  if (fromBase === '..' || fromBase.startsWith('..' + path.sep) ||
      path.isAbsolute(fromBase) || !statSync(file).isFile()) {
    throw new Error(`Not a file inside the project directory: ${relative}`);
  }
  return readFileSync(file);
}

function addAsset(assets, name, extension, data) {
  const assetId = createHash('md5').update(data).digest('hex');
  const md5ext = assetId + '.' + extension;
  if (assets.has(md5ext) && !assets.get(md5ext).equals(data)) throw new Error(`Asset collision: ${md5ext}`);
  assets.set(md5ext, data);
  return { name, assetId, md5ext, dataFormat: extension };
}

export function wavInfo(bytes) {
  const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const tag = start => data.toString('ascii', start, start + 4);
  if (data.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Expected a RIFF/WAVE sound');
  const riffEnd = 8 + data.readUInt32LE(4);
  if (riffEnd > data.length) throw new Error('Truncated RIFF/WAVE sound');
  let rate, blockAlign, sampleBytes;
  for (let offset = 12; offset + 8 <= riffEnd;) {
    const length = data.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + length > riffEnd) throw new Error('Truncated WAV chunk');
    if (tag(offset) === 'fmt ') {
      if (length < 16 || data.readUInt16LE(start) !== 1) throw new Error('Use uncompressed PCM WAV');
      const channels = data.readUInt16LE(start + 2);
      rate = data.readUInt32LE(start + 4);
      blockAlign = data.readUInt16LE(start + 12);
      const bits = data.readUInt16LE(start + 14);
      if (!rate || !channels || !bits || blockAlign !== channels * Math.ceil(bits / 8)) {
        throw new Error('Invalid PCM WAV format');
      }
    } else if (tag(offset) === 'data') {
      sampleBytes = length;
    }
    offset = start + length + length % 2;
  }
  if (!blockAlign || !sampleBytes || sampleBytes % blockAlign) throw new Error('Missing or incomplete PCM WAV samples');
  return { format: '', rate, sampleCount: sampleBytes / blockAlign };
}

function checkPng(data, file) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (data.length < 33 || !data.subarray(0, 8).equals(signature) ||
      data.readUInt32BE(8) !== 13 || data.toString('ascii', 12, 16) !== 'IHDR' ||
      !data.readUInt32BE(16) || !data.readUInt32BE(20)) {
    throw new Error(`Invalid PNG header: ${file}`);
  }
  let hasImageData = false;
  for (let offset = 8; offset + 12 <= data.length;) {
    const length = data.readUInt32BE(offset);
    const tag = data.toString('ascii', offset + 4, offset + 8);
    offset += length + 12;
    if (offset > data.length) break;
    if (tag === 'IDAT' && length) hasImageData = true;
    if (tag === 'IEND' && !length && hasImageData && offset === data.length) return;
  }
  throw new Error(`Incomplete PNG: ${file}`);
}

function costume(spec, baseDir, assets) {
  onlyKeys(spec, ['name', 'file', 'center', 'bitmapResolution'], 'costume');
  const name = nonempty(spec.name, 'Costume name');
  const file = nonempty(spec.file, 'Costume file');
  if (!Array.isArray(spec.center) || spec.center.length !== 2) throw new Error(`${name} needs center: [x, y]`);
  const [rotationCenterX, rotationCenterY] = spec.center.map(v => finite(v, 'rotation center'));
  const format = path.extname(file).slice(1).toLowerCase();
  const data = readLocalFile(baseDir, file);
  const bitmapResolution = spec.bitmapResolution ?? 1;
  if (format === 'svg') {
    if (bitmapResolution !== 1) throw new Error('SVG bitmapResolution must be 1');
    if (!/<svg(?:\s|\/?>)/u.test(data.toString('utf8'))) throw new Error(`Expected SVG data: ${file}`);
  } else if (format === 'png') {
    checkPng(data, file);
    if (bitmapResolution !== 1 && bitmapResolution !== 2) throw new Error('PNG bitmapResolution must be 1 or 2');
  } else {
    throw new Error(`Costumes support SVG and PNG: ${file}`);
  }
  return { ...addAsset(assets, name, format, data), rotationCenterX, rotationCenterY, bitmapResolution };
}

function sound(spec, baseDir, assets) {
  onlyKeys(spec, ['name', 'file'], 'sound');
  const name = nonempty(spec.name, 'Sound name');
  const file = nonempty(spec.file, 'Sound file');
  if (path.extname(file).toLowerCase() !== '.wav') throw new Error(`Sounds support PCM WAV: ${file}`);
  const data = readLocalFile(baseDir, file);
  const info = wavInfo(data);
  return { ...addAsset(assets, name, 'wav', data), ...info };
}

function uniqueMedia(specs, convert, label) {
  if (!Array.isArray(specs)) throw new Error(`${label} must be an array`);
  const entries = specs.map(convert);
  if (new Set(entries.map(item => item.name)).size !== entries.length) throw new Error(`${label} names must be unique`);
  return entries;
}

function variables(spec, alias) {
  return Object.fromEntries(Object.entries(record(spec, 'variables')).map(([name, value]) => {
    nonempty(name, 'Variable name');
    if (typeof value !== 'string' && !Number.isFinite(value)) throw new Error(`Invalid variable value: ${name}`);
    return [`${alias}:v:${name}`, [name, value]];
  }));
}

function lists(spec, alias) {
  return Object.fromEntries(Object.entries(record(spec, 'lists')).map(([name, items]) => {
    nonempty(name, 'List name');
    if (!Array.isArray(items) || items.some(value =>
      typeof value !== 'string' && typeof value !== 'boolean' && !Number.isFinite(value))) {
      throw new Error(`Invalid list contents: ${name}`);
    }
    return [`${alias}:l:${name}`, [name, [...items]]];
  }));
}

export function makeTarget(kind, config, baseDir, layer, assets, alias) {
  if (kind !== 'Stage' && kind !== 'Sprite') throw new Error(`Unknown target type: ${kind}`);
  const stage = kind === 'Stage';
  record(config, kind);
  if (Object.hasOwn(config, 'native')) {
    onlyKeys(config, ['native'], kind);
    const native = record(config.native, 'native');
    if (native.isStage !== stage || Object.hasOwn(native, 'blocks')) {
      throw new Error('Native target must match the target type and declare its scripts separately');
    }
    nonempty(native.name, 'Target name');
    return { ...structuredClone(native), blocks: {} };
  }
  const common = ['name', 'variables', 'lists', 'current', 'volume', 'sounds'];
  const specific = stage ? ['backdrops'] : ['costumes', 'x', 'y', 'size', 'direction', 'visible', 'draggable', 'rotationStyle'];
  onlyKeys(config, [...common, ...specific], kind);
  if (!Number.isInteger(layer) || (stage ? layer !== 0 : layer < 1)) throw new Error(`Invalid ${kind} layer: ${layer}`);
  const name = nonempty(config.name ?? (stage ? 'Stage' : null), kind + ' name');
  if (stage ? name !== 'Stage' : ['Stage', '_stage_'].includes(name)) throw new Error(`Invalid ${kind} name: ${name}`);
  const collected = new Map();
  const costumes = stage && !Object.hasOwn(config, 'backdrops')
    ? [{ ...addAsset(collected, 'Backdrop', 'svg', whiteBackdrop), rotationCenterX: 240, rotationCenterY: 180, bitmapResolution: 1 }]
    : uniqueMedia(stage ? config.backdrops : config.costumes, item => costume(item, baseDir, collected), 'Costumes');
  if (!costumes.length) throw new Error(`${name} needs at least one costume or backdrop`);
  const current = config.current ?? costumes[0].name;
  const currentCostume = costumes.findIndex(c => c.name === current);
  if (currentCostume === -1) throw new Error(`Unknown current costume: ${current}`);
  const target = {
    isStage: stage, name, layerOrder: layer, variables: variables(config.variables ?? {}, alias ?? name),
    lists: lists(config.lists ?? {}, alias ?? name), broadcasts: {}, blocks: {}, comments: {}, currentCostume, costumes,
    sounds: uniqueMedia(config.sounds ?? [], item => sound(item, baseDir, collected), 'Sounds'),
    volume: finite(config.volume ?? 100, 'volume', 0, 100)
  };
  if (stage) {
    Object.assign(target, {tempo: 60, videoState: 'on', videoTransparency: 50, textToSpeechLanguage: null});
  } else {
    const {visible = true, draggable = false, rotationStyle = 'all around'} = config;
    if (typeof visible !== 'boolean' || typeof draggable !== 'boolean') throw new Error('visible and draggable must be booleans');
    if (!['all around', 'left-right', "don't rotate"].includes(rotationStyle)) throw new Error(`Invalid rotation style: ${rotationStyle}`);
    Object.assign(target, { visible, draggable, rotationStyle, x: finite(config.x ?? 0, 'x'),
      y: finite(config.y ?? 0, 'y'), size: finite(config.size ?? 100, 'size', 0),
      direction: finite(config.direction ?? 90, 'direction', -180, 180) });
  }
  for (const [key, data] of collected) {
    if (assets.has(key) && !assets.get(key).equals(data)) throw new Error(`Asset collision: ${key}`);
  }
  for (const [key, data] of collected) assets.set(key, data);
  return target;
}
