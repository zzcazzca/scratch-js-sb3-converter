import { parse } from 'acorn';
import * as bindings from './blocks.js';

const exported = new Set(Object.keys(bindings));
const eventArity = new Map([
  ['when', 1],
  ['whenFlagClicked', 0], ['whenClicked', 0], ['whenKeyPressed', 1], ['whenBackdropSwitches', 1],
  ['whenBroadcastReceived', 1], ['whenCloneStarts', 0],
  ['whenGreaterThan', 2], ['whenTouching', 1],
]);

function fail(node, message) {
  throw new Error(`Line ${node.loc.start.line}: ${message}`);
}

function objectEntries(node, readValue) {
  const entries = new Map();
  for (const item of node.properties) {
    if (item.type !== 'Property' || item.computed || item.kind !== 'init' || item.method || item.shorthand) fail(item, 'Expected a literal property');
    const key = item.key.type === 'Identifier' ? item.key.name : item.key.value;
    if (typeof key !== 'string' || entries.has(key)) fail(item, 'Invalid or duplicate property');
    entries.set(key, readValue(item.value, key));
  }
  return Object.fromEntries(entries);
}

function literal(node) {
  if (node?.type === 'Literal' && (node.value === null || ['boolean', 'string'].includes(typeof node.value) || Number.isFinite(node.value))) return node.value;
  if (node?.type === 'UnaryExpression' && ['-', '+'].includes(node.operator) && Number.isFinite(node.argument.value)) {
    return node.operator === '-' ? -node.argument.value : node.argument.value;
  }
  if (node?.type === 'ArrayExpression' && node.elements.every(Boolean)) return node.elements.map(literal);
  if (node?.type === 'ObjectExpression') return objectEntries(node, literal);
  fail(node, 'Configuration must contain literal values');
}

export { literal as readLiteral };

function procedureOptions(node) {
  if (node.type !== 'ObjectExpression') fail(node, 'Procedure options must be an object');
  return objectEntries(node, (value, key) => {
    if (key !== 'detachedInputs') return literal(value);
    if (value.type !== 'ObjectExpression') fail(value, 'detachedInputs must map socket IDs to named reporters');
    return objectEntries(value, ref => {
      if (ref.type !== 'Identifier') fail(ref, 'Expected a named workspace reporter');
      return ref.name;
    });
  });
}

function workspaceOptions(node, reporter) {
  if (node.type !== 'ObjectExpression') fail(node, 'Workspace options must be an object');
  const options = literal(node);
  const allowed = reporter ? ['x', 'y', 'shadow'] : ['x', 'y'];
  if (Object.keys(options).some(key => !allowed.includes(key))) fail(node, 'Unknown workspace option');
  if ('x' in options || 'y' in options) {
    if (!Number.isFinite(options.x) || !Number.isFinite(options.y)) fail(node, 'Use finite x and y workspace coordinates together');
  }
  if ('shadow' in options && typeof options.shadow !== 'boolean') fail(node, 'shadow must be boolean');
  return options;
}

function readConfig(call) {
  if (call.arguments.length === 0) return {};
  if (call.arguments.length !== 1 || call.arguments[0].type !== 'ObjectExpression') fail(call, 'Expected a configuration object');
  return literal(call.arguments[0]);
}

export function readAuthor(text, {requireStage = true} = {}) {
  const comments = [];
  const tree = parse(text, { ecmaVersion: 2022, sourceType: 'module', locations: true, onComment: comments });
  const imports = new Map();
  const targets = new Map();
  const pending = [];
  let project = null;
  let previousEnd = 0;
  let commentIndex = 0;
  for (const statement of tree.body) {
    let identity;
    while (commentIndex < comments.length && comments[commentIndex].end <= statement.start) {
      const comment = comments[commentIndex++];
      if (comment.start < previousEnd) continue;
      const match = /^\s*@scratch-id ([A-Za-z0-9_-]+)\s*$/.exec(comment.value);
      if (match) identity = Buffer.from(match[1], 'base64url').toString('utf8');
    }
    previousEnd = statement.end;
    if (statement.type === 'ImportDeclaration') {
      if (statement.source.value !== 'scratch-js-sb3-converter/blocks' || !statement.specifiers.length) fail(statement, 'Import named declarations from scratch-js-sb3-converter/blocks');
      for (const spec of statement.specifiers) {
        if (spec.type !== 'ImportSpecifier' || !exported.has(spec.imported.name)) fail(spec, 'Unknown Scratch import');
        imports.set(spec.local.name, spec.imported.name);
      }
      continue;
    }

    let name, call;
    if (statement.type === 'VariableDeclaration' && statement.kind === 'const' && statement.declarations.length === 1) {
      const declaration = statement.declarations[0];
      if (declaration.id.type !== 'Identifier') fail(declaration, 'Use a name for this declaration');
      name = declaration.id.name;
      call = declaration.init;
    } else if (statement.type === 'ExpressionStatement') {
      call = statement.expression;
    }
    if (call?.type !== 'CallExpression') fail(statement, 'Expected a target, event or procedure declaration');
    const fn = call.callee;
    if (fn.type === 'Identifier') {
      const kind = imports.get(fn.name);
      if (kind === 'Project') {
        const config = readConfig(call);
        if (project !== null || Object.keys(config).length !== 1 || typeof config.source !== 'string') fail(call, 'Project requires one source metadata path');
        project = config;
      } else {
        if (!name || !['Stage', 'Sprite'].includes(kind)) fail(call, 'Declare a Stage or Sprite using const');
        targets.set(name, {alias: name, kind, config: readConfig(call), scripts: [], blocks: new Map()});
      }
      continue;
    }
    if (fn.type !== 'MemberExpression' || fn.computed || fn.object.type !== 'Identifier') fail(call, 'Expected a target method');
    const kind = fn.property.name;
    const args = [...call.arguments];
    if (kind === 'block') {
      const target = targets.get(fn.object.name);
      if (!target || name) fail(call, 'Declare the target before its block records');
      const [id, opcode, properties] = args.map(literal);
      if (typeof id !== 'string' || !id || target.blocks.has(id)) fail(call, 'Invalid or duplicate block ID');
      if (args.length === 2 && Array.isArray(opcode)) {
        target.blocks.set(id, opcode);
      } else {
        if (args.length !== 3 || typeof opcode !== 'string' || !properties || typeof properties !== 'object'
            || Array.isArray(properties) || Object.hasOwn(properties, 'opcode')) fail(call, 'Expected block(id, opcode, properties)');
        target.blocks.set(id, {opcode, ...properties});
      }
      continue;
    }
    let body, options = {};
    if (kind === 'procedure') {
      if (!name || args.length < 2 || args.length > 3) fail(call, 'Use const name = target.procedure(label, callback, options?)');
      if (args.length === 3) {
        options = procedureOptions(args.pop());
      }
      body = args.pop();
    } else if (kind === 'stack' || kind === 'reporter') {
      if ((kind === 'stack' && name) || args.length < 1 || args.length > 2) fail(call, 'Expected a workspace callback and optional layout');
      if (args.length === 2) options = workspaceOptions(args.pop(), kind === 'reporter');
      body = args.pop();
    } else {
      const expected = eventArity.get(kind);
      if (name || expected === undefined || (args.length !== expected + 1 && !(kind === 'whenTouching' && args.length === 3))) {
        fail(call, 'Invalid event or event arguments');
      }
      body = args.pop();
    }
    if (body.type !== 'ArrowFunctionExpression' || body.async) fail(body, 'Use a synchronous arrow function');
    if (kind === 'reporter') {
      if (body.params.length || body.body.type === 'BlockStatement') fail(body, 'A workspace reporter needs () => expression');
    } else if (body.body.type !== 'BlockStatement') fail(body, 'Use an arrow function with a block body');
    pending.push({owner: fn.object.name, kind, args, body, options, name: name ?? null, key: identity});
  }
  for (const script of pending) {
    const target = targets.get(script.owner);
    if (!target) fail(script.body, 'Unknown target ' + script.owner);
    script.key ??= script.name ? script.kind + ':' + script.name : script.kind + ':' + target.scripts.length;
    if (target.scripts.some(s => s.key === script.key)) fail(script.body, 'Duplicate script ID');
    target.scripts.push(script);
  }
  if (requireStage && [...targets.values()].filter(t => t.kind === 'Stage').length !== 1) throw new Error('Declare exactly one stage');
  return { targets, imports, project };
}
