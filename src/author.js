import { parse } from 'acorn';

const exported = new Set(['Project', 'Stage', 'Sprite', 'motion', 'looks', 'sound', 'control', 'data']);
const eventArity = new Map([['whenFlagClicked', 0], ['whenClicked', 0], ['whenKeyPressed', 1], ['whenBackdropSwitches', 1]]);

function fail(node, message) {
  throw new Error(`Line ${node.loc.start.line}: ${message}`);
}

function literal(node) {
  if (node?.type === 'Literal' && (node.value === null || ['boolean', 'string'].includes(typeof node.value) || Number.isFinite(node.value))) return node.value;
  if (node?.type === 'UnaryExpression' && ['-', '+'].includes(node.operator) && Number.isFinite(node.argument.value)) {
    return node.operator === '-' ? -node.argument.value : node.argument.value;
  }
  if (node?.type === 'ArrayExpression' && node.elements.every(Boolean)) return node.elements.map(literal);
  if (node?.type === 'ObjectExpression') {
    const entries = new Map();
    for (const item of node.properties) {
      if (item.type !== 'Property' || item.computed || item.kind !== 'init' || item.method || item.shorthand) fail(item, 'Expected a literal property');
      const key = item.key.type === 'Identifier' ? item.key.name : item.key.value;
      if (typeof key !== 'string' || entries.has(key)) fail(item, 'Invalid or duplicate property');
      entries.set(key, literal(item.value));
    }
    return Object.fromEntries(entries);
  }
  fail(node, 'Configuration must contain literal values');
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
        targets.set(name, {alias: name, kind, config: readConfig(call), scripts: []});
      }
      continue;
    }
    if (fn.type !== 'MemberExpression' || fn.computed || fn.object.type !== 'Identifier') fail(call, 'Expected a target method');
    const kind = fn.property.name;
    const args = [...call.arguments];
    let body, options = {};
    if (kind === 'procedure') {
      if (!name || args.length < 2 || args.length > 3) fail(call, 'Use const name = target.procedure(label, callback, options?)');
      if (args.length === 3) {
        const last = args.pop();
        if (last.type !== 'ObjectExpression') fail(last, 'Procedure options must be an object');
        options = literal(last);
      }
      body = args.pop();
    } else {
      if (name || !eventArity.has(kind) || args.length !== eventArity.get(kind) + 1) fail(call, 'Invalid event or event arguments');
      body = args.pop();
    }
    if (body.type !== 'ArrowFunctionExpression' || body.async || body.body.type !== 'BlockStatement') fail(body, 'Use a synchronous arrow function with a block body');
    pending.push({owner: fn.object.name, kind, args, body, options, name: name ?? null, key: identity});
  }
  for (const script of pending) {
    const target = targets.get(script.owner);
    if (!target) fail(script.body, 'Unknown target ' + script.owner);
    script.key ??= script.name ? 'procedure:' + script.name : script.kind + ':' + target.scripts.length;
    if (target.scripts.some(s => s.key === script.key)) fail(script.body, 'Duplicate script ID');
    target.scripts.push(script);
  }
  if (requireStage && [...targets.values()].filter(t => t.kind === 'Stage').length !== 1) throw new Error('Declare exactly one stage');
  return { targets, imports, project };
}
