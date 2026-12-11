import {existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {parse} from 'acorn';
import {readArchive} from './archive.js';
import {makeTarget} from './assets.js';
import {readAuthor} from './author.js';
import {compileBlocks} from './compile-blocks.js';
import {decompileBlocks} from './decompile-blocks.js';
import {captureIdentity, equalJson} from './identity.js';
import {assemble, digest, usedExtensions} from './project.js';
import * as sourceBindings from './blocks.js';

const bindings = Object.keys(sourceBindings);
const imports = "import { " + bindings.join(', ') + " } from 'scratch-js-sb3-converter/blocks';";

function uniqueAlias(label, fallback, used) {
  let base = String(label).normalize('NFKC').replace(/[^\p{L}\p{N}_$]/gu, '_');
  try { parse('const ' + base + '=0;', {ecmaVersion:2022,sourceType:'module'}); }
  catch { base = fallback; }
  let name = base;
  for (let n = 2; used.has(name); n++) name = base + n;
  used.add(name);
  return name;
}

function configFor(target, alias, layer, assetFiles, directory) {
  const {blocks, ...native} = target;
  const kind = target.isStage ? 'Stage' : 'Sprite';
  try {
    const config = target.isStage ? {} : {name:target.name};
    config[target.isStage ? 'backdrops' : 'costumes'] = target.costumes.map(c => {
      const costume = {name:c.name, file:assetFiles.get(c.md5ext), center:[c.rotationCenterX,c.rotationCenterY]};
      if (c.bitmapResolution > 1) costume.bitmapResolution = c.bitmapResolution;
      return costume;
    });
    if (target.currentCostume) config.current = target.costumes[target.currentCostume].name;
    if (target.sounds.length) config.sounds = target.sounds.map(s => ({name:s.name, file:assetFiles.get(s.md5ext)}));
    if (Object.keys(target.variables).length) config.variables = Object.fromEntries(Object.values(target.variables).map(v => v.slice(0,2)));
    if (Object.keys(target.lists).length) config.lists = Object.fromEntries(Object.values(target.lists));
    const defaults = {volume:100};
    if (!target.isStage) Object.assign(defaults, {x:0,y:0,size:100,direction:90,visible:true,draggable:false,rotationStyle:'all around'});
    for (const [key,value] of Object.entries(defaults)) if (target[key] !== value) config[key] = target[key];
    const check = makeTarget(kind,config,directory,layer,new Map(),alias);
    delete check.blocks;
    if (equalJson(check,native)) return config;
  } catch {
    // Original target may use JPEG/MP3, externally assigned variable IDs, or
    // other valid Scratch data outside the high-level constructor vocabulary.
  }
  return {native};
}

function scriptSource(item) {
  const encoded = Buffer.from(item.key).toString('base64url');
  return '// @scratch-id ' + encoded + '\n' + item.source;
}

function describeTarget(target, stage, alias, used, declaration, warnings) {
  const nativeFallback = message => {
    warnings.push(target.name + ': using explicit block records (' + message + ')');
    return {scripts:[], raw:target.blocks, order:Object.keys(target.blocks), plans:[]};
  };
  try {
    const identities = new Map();
    const verify = (candidates, errors) => {
      const lines = [imports, declaration, ...candidates.map(scriptSource)];
      const parsed = readAuthor(lines.join('\n'), {requireStage:false});
      const context = {target, stage, alias, imports:parsed.imports};
      const {stacks} = compileBlocks(parsed.targets.get(alias).scripts, context,
        (key, error) => errors.set(key, error.message));
      for (const item of candidates) {
        if (!stacks.has(item.key)) continue;
        try {
          const identity = captureIdentity(stacks.get(item.key), target.blocks, item.root);
          if (item.detached.length) identity.detached = item.detached;
          identities.set(item.key, identity);
        } catch (error) {
          errors.set(item.key, error.message);
        }
      }
    };
    const {scripts,raw,warnings:messages} = decompileBlocks(target,stage,alias,used,verify);
    warnings.push(...messages);
    const plans = scripts.map(item => ({key:item.key, identity:identities.get(item.key)}));
    return {scripts, raw, order:Object.keys(target.blocks), plans};
  } catch (error) {
    return nativeFallback(error.message);
  }
}

function writeSources(input, directory) {
  const {project, assets} = readArchive(input);
  const {targets, ...header} = project;
  const metadata = {version:1, header, assets:[], targets:Object.create(null)};
  // Some older projects rely on the VM inferring an extension from its opcode.
  // Keep their header intact while allowing JS edits to register new extensions.
  metadata.implicitExtensions = [...usedExtensions(targets)].filter(id => !header.extensions?.includes(id));
  const files = new Map(), warnings = [];
  mkdirSync(path.join(directory, 'assets'));
  for (const [name,bytes] of assets) {
    const suffix = path.extname(name).toLowerCase().slice(1);
    const file = 'assets/' + (files.size + 1) + (/^[a-z0-9]{1,10}$/.test(suffix) ? '.' + suffix : '.bin');
    writeFileSync(path.join(directory,file),bytes);
    metadata.assets.push({name,file,sha256:digest(bytes)});
    files.set(name,file);
  }
  const used = new Set(bindings);
  const aliases = targets.map((t,i) => uniqueAlias(t.isStage ? 'stage' : t.name,'sprite'+i,used));
  const source = [imports, '', "Project({source: 'project-data.json'});"];
  const scriptLines = [];
  targets.forEach((target,i) => {
    const alias = aliases[i], config = configFor(target,alias,i,files,directory);
    const declaration = 'const ' + alias + ' = ' + (target.isStage ? 'Stage' : 'Sprite') + '(' + JSON.stringify(config,null,2) + ');';
    source.push('',declaration);
    const result = describeTarget(target,targets[0],alias,used,declaration,warnings);
    metadata.targets[alias] = {raw:{},order:result.order,scripts:result.plans};
    for (const [id, block] of Object.entries(result.raw)) {
      const args = [id];
      if (Array.isArray(block)) args.push(block);
      else {
        const {opcode, ...properties} = block;
        args.push(opcode, properties);
      }
      scriptLines.push(alias + '.block(' + args.map(value => JSON.stringify(value)).join(', ') + ');');
    }
    for (const item of result.scripts) scriptLines.push('',scriptSource(item));
  });
  const sourcePath = path.join(directory,'project.js');
  writeFileSync(sourcePath,[...source,...scriptLines,''].join('\n'));
  writeFileSync(path.join(directory,'project-data.json'),JSON.stringify(metadata,null,2)+'\n');
  const rebuilt = assemble(sourcePath);
  if (!equalJson(project,rebuilt.project) || !targets.every((t,i) => equalJson(Object.keys(t.blocks),Object.keys(rebuilt.project.targets[i].blocks)))) {
    throw new Error('Round-trip verification failed for project.json');
  }
  if (rebuilt.assets.size !== assets.size || [...assets].some(([name,data]) => !rebuilt.assets.get(name)?.equals(data))) {
    throw new Error('Round-trip verification failed for assets');
  }
  return warnings;
}

export function extractProject(input, output) {
  const destination = path.resolve(output), parent = path.dirname(destination);
  if (existsSync(destination)) throw new Error('Choose a new output directory: ' + destination);
  mkdirSync(parent,{recursive:true});
  const temporary = mkdtempSync(path.join(parent,'.scratch-extract-'));
  try {
    const warnings = writeSources(input,temporary);
    if (existsSync(destination)) throw new Error('Output directory already exists');
    renameSync(temporary,destination);
    return warnings;
  } finally {
    rmSync(temporary,{recursive:true,force:true});
  }
}
