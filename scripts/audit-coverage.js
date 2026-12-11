// Compare this checkout with unpacked @scratch/scratch-vm and @scratch/scratch-blocks packages.
import {readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parse, tokenizer} from 'acorn';
import {BLOCK_METHODS, COMMANDS, branchControls} from '../src/block-spec.js';
import {EXTENSION_HATS, EXTENSION_IDS, EXTENSION_MENUS, EXTENSION_METHODS} from '../src/extension-spec.js';
import {workspaceMenuKinds} from '../src/workspace-spec.js';

const [vm, editor] = process.argv.slice(2);
if (!vm || !editor) throw new Error('Usage: node scripts/audit-coverage.js <scratch-vm package> <scratch-blocks package>');
const read = (root, file) => readFileSync(path.join(root, file), 'utf8');
const vmVersion = JSON.parse(read(vm, 'package.json')).version;
const editorVersion = JSON.parse(read(editor, 'package.json')).version;
const src = fileURLToPath(new URL('../src/', import.meta.url));

function *walk(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type) yield node;
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) for (const item of value) yield* walk(item);
    else if (value && typeof value === 'object') yield* walk(value);
  }
}
function nodes(source) {
  return [...walk(parse(source, {ecmaVersion: 'latest', sourceType: 'script'}))];
}
function objectKeys(node) {
  if (node?.type !== 'ObjectExpression') throw new Error('Upstream opcode registration format changed');
  return node.properties.map(prop => prop.key.name ?? prop.key.value);
}
const core = new Set();
for (const file of readdirSync(path.join(vm, 'src/blocks'))) {
  if (!file.endsWith('.js')) continue;
  for (const method of nodes(read(vm, 'src/blocks/' + file))) {
    if (method.type !== 'MethodDefinition' || !['getPrimitives', 'getHats'].includes(method.key.name)) continue;
    const returned = method.value.body.body.find(node => node.type === 'ReturnStatement');
    for (const op of objectKeys(returned?.argument)) core.add(op);
  }
}

const editorBlocks = new Set();
for (const file of readdirSync(path.join(editor, 'src/blocks'))) {
  if (!file.endsWith('.ts')) continue;
  for (const [, name] of read(editor, 'src/blocks/' + file).matchAll(/Blockly\.Blocks\.(\w+)\s*=/g)) editorBlocks.add(name);
}
// Scratch assembles these three flyout-only controls while editing a procedure signature.
const dialog = new Set(['procedures_declaration', 'argument_editor_boolean', 'argument_editor_string_number']);
const inline = new Set(['math_number', 'math_positive_number', 'math_whole_number', 'math_integer',
  'math_angle', 'colour_picker', 'text', 'event_broadcast_menu', 'data_variable', 'data_listcontents']);
const known = new Set([...Object.values(COMMANDS), ...Object.values(branchControls), ...Object.values(BLOCK_METHODS), ...Object.values(workspaceMenuKinds)]
  .map(spec => spec.opcode).filter(Boolean));
for (const op of inline) known.add(op);
// Branches, procedures and events have dedicated bidirectional handlers.
function stringsIn(file) {
  return new Set([...tokenizer(read(src, file), {ecmaVersion: 'latest'})]
    .filter(token => token.type.label === 'string').map(token => token.value));
}
const reverseStrings = stringsIn('decompile-blocks.js');
for (const op of stringsIn('compile-blocks.js')) if (reverseStrings.has(op)) known.add(op);

const manager = nodes(read(vm, 'src/extension-support/extension-manager.js'));
const registered = manager.find(node => node.type === 'VariableDeclarator' && node.id.name === 'builtinExtensions').init;
const ext = new Set(), menus = new Set();
for (const registration of registered.properties) {
  const id = registration.key.name;
  const required = registration.value.body.arguments[0].value;
  const filename = path.resolve(vm, 'src/extension-support', required);
  const filenameWithExtension = required.includes('/extensions/') ? path.join(filename, 'index.js') : filename + '.js';
  const info = nodes(readFileSync(filenameWithExtension, 'utf8')).find(n => n.type === 'MethodDefinition' && n.key.name === 'getInfo');
  if (!info) throw new Error('Missing getInfo on ' + id);
  for (const node of walk(info.value.body)) {
    if (node.type !== 'Property') continue;
    if (node.key.name === 'opcode') {
      if (typeof node.value.value !== 'string') throw new Error('Nonliteral extension opcode in ' + id);
      ext.add(id + '_' + node.value.value);
    }
    if (node.key.name === 'menus') {
      for (const key of objectKeys(node.value)) menus.add(id + '_menu_' + key);
    }
  }
}

function compare(upstream, local) {
  const missing = [...upstream].filter(op => !local.has(op)).sort();
  return {total: upstream.size, covered: upstream.size - missing.length, missing};
}
const result = {
  vmVersion, editorVersion,
  vmCore: compare(core, known),
  editorProjectBlocks: compare(new Set([...editorBlocks].filter(op => !dialog.has(op))), known),
  editorDialogControls: [...editorBlocks].filter(op => dialog.has(op)).sort(),
  registeredExtensions: compare(new Set(objectKeys(registered)), new Set(EXTENSION_IDS)),
  extensionBlocks: compare(ext, new Set([...Object.values(EXTENSION_METHODS), ...Object.values(EXTENSION_HATS)].map(s => s.opcode))),
  extensionMenus: compare(menus, new Set(Object.keys(EXTENSION_MENUS))),
};
console.log(JSON.stringify(result, null, 2));
if (Object.values(result).some(row => row?.missing?.length || row?.total === 0)) process.exitCode = 1;
