import {COMMANDS, MENUS, KEYS} from './block-spec.js';

const byOpcode = specs => new Map(Object.entries(specs).map(([name, spec]) => [spec.opcode, {name, ...spec}]));
const commands = byOpcode(COMMANDS);
const menus = byOpcode(MENUS);
const reserved = new Set((
  'await break case catch class const continue debugger default delete do else enum export extends false ' +
  'finally for function if implements import in instanceof interface let new null package private protected ' +
  'public return static super switch this throw true try typeof var void while with yield arguments eval ' +
  'undefined NaN Infinity Project Stage Sprite motion looks sound control data'
).split(' '));
const commonProperties = ['opcode', 'next', 'parent', 'inputs', 'fields', 'shadow', 'topLevel'];
const argOpcodes = new Map([['argument_reporter_string_number', false], ['argument_reporter_boolean', true]]);
const own = (object, key) => Object.hasOwn(object, key);
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const quote = x => JSON.stringify(x).replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
const indent = (level, code) => '  '.repeat(level) + code;

function requireShape(ok, message) {
  if (!ok) throw new Error(message);
}

function fieldsMatch(obj, required, optional = []) {
  return record(obj) && required.every(k => own(obj, k))
    && Object.keys(obj).every(k => required.includes(k) || optional.includes(k));
}

function fresh(label, fallback, used) {
  let base = label.replace(/[^\p{ID_Continue}$]+/gu, '_').replace(/^_+|_+$/g, '');
  if (!/^[$_\p{ID_Start}][$_\p{ID_Continue}]*$/u.test(base) || reserved.has(base)) base = fallback;
  let name = base;
  for (let i = 2; used.has(name) || reserved.has(name); i++) name = base + i;
  used.add(name);
  return name;
}

function components(blocks) {
  const roots = new Map();
  for (const id of Object.keys(blocks)) {
    let key = id;
    const path = new Set();
    while (!roots.has(key)) {
      requireShape(own(blocks, key) && !path.has(key), 'missing or cyclic parent link');
      path.add(key);
      const b = blocks[key];
      if (Array.isArray(b) || (record(b) && b.topLevel === true)) {
        roots.set(key, key);
        break;
      }
      requireShape(record(b) && typeof b.parent === 'string', 'detached block without a script');
      key = b.parent;
    }
    for (const item of path) roots.set(item, roots.get(key));
  }
  const groups = new Map(Object.keys(blocks).filter(id => roots.get(id) === id).map(id => [id, []]));
  for (const id of Object.keys(blocks)) groups.get(roots.get(id)).push(id);
  return groups;
}

function arrayOption(m, key) {
  const values = JSON.parse(m[key]);
  requireShape(Array.isArray(values), 'invalid procedure ' + key);
  return values;
}

function mutation(b, prototype = false) {
  const m = b.mutation;
  const keys = ['proccode', 'argumentids', 'warp'];
  if (prototype) keys.push('argumentnames', 'argumentdefaults');
  requireShape(fieldsMatch(m, keys, ['children', 'tagName']) && typeof m.proccode === 'string'
    && (m.tagName === undefined || m.tagName === 'mutation')
    && (m.children === undefined || (Array.isArray(m.children) && !m.children.length)), 'unsupported mutation');
  requireShape([true, false, 'true', 'false'].includes(m.warp), 'invalid warp value');
  return m;
}

function plainField(b, name) {
  const tuple = b.fields[name];
  requireShape(Array.isArray(tuple) && (tuple.length === 1 || (tuple.length === 2 && tuple[1] === null))
    && typeof tuple[0] === 'string', 'invalid dropdown ' + name);
  return tuple[0];
}

function socket(b, name, mode) {
  const row = b.inputs[name];
  requireShape(Array.isArray(row) && row.length === (mode === 3 ? 3 : 2) && row[0] === mode,
    'unsupported socket ' + name);
  return row[1];
}

function shape(b, inputs = [], fields = [], optional = []) {
  requireShape(fieldsMatch(b.inputs, inputs, optional) && fieldsMatch(b.fields, fields), 'unexpected inputs or fields');
}

class ScriptReader {
  constructor(target, stage, alias, used) {
    this.target = target;
    this.stage = stage;
    this.alias = alias;
    this.blocks = target.blocks;
    this.used = used;
    this.used.add(alias);
    this.names = new Map();
    this.owners = new Map();
    for (const owner of [stage, target]) {
      for (const [id, declaration] of Object.entries(owner.variables ?? {})) {
        this.names.set(declaration[0], id);
        this.owners.set(id, declaration[0]);
      }
    }
    this.procedures = new Map();
  }

  take(id, parent, {shadow = false, stack = false} = {}) {
    requireShape(typeof id === 'string' && own(this.blocks, id) && !this.seen.has(id), 'invalid or shared block reference');
    const b = this.blocks[id];
    requireShape(record(b) && typeof b.opcode === 'string' && b.parent === parent && b.shadow === shadow
      && b.topLevel === (parent === null), 'invalid block ownership or detached reporter');
    const optional = [];
    if (parent === null) {
      requireShape(Number.isFinite(b.x) && Number.isFinite(b.y), 'script has no numeric workspace position');
      optional.push('x', 'y');
    }
    if (b.opcode === 'procedures_prototype' || b.opcode === 'procedures_call') optional.push('mutation');
    requireShape(fieldsMatch(b, commonProperties, optional) && (stack || b.next === null)
      && record(b.inputs) && record(b.fields), 'unsupported block attributes');
    this.seen.add(id);
    return b;
  }

  variable(pair) {
    requireShape(Array.isArray(pair) && pair.length === 2 && typeof pair[0] === 'string'
      && typeof pair[1] === 'string' && this.owners.get(pair[1]) === pair[0], 'unresolved variable');
    const [name, id] = pair;
    return {name: quote(name), id: this.names.get(name) === id ? '' : ', ' + quote(id)};
  }

  value(id, slot, type, numericText = false) {
    const b = this.blocks[id];
    if (b.inputs[slot]?.[0] === 1) {
      const literal = socket(b, slot, 1);
      requireShape(Array.isArray(literal) && literal.length === 2 && literal[0] === type
        && ['number', 'string'].includes(typeof literal[1]), 'unsupported literal ' + slot);
      const text = String(literal[1]);
      const number = Number(text);
      // Scratch preserves the spelling of a shadow. Keep non-canonical
      // numeric text (e.g. "010" or "2.0") as a string in editable JS.
      if ((type !== 10 || numericText) && Number.isFinite(number) && String(number) === text) return text;
      return quote(text);
    }
    const value = socket(b, slot, 3);
    const shadow = b.inputs[slot][2];
    requireShape(Array.isArray(shadow) && shadow.length === 2 && shadow[0] === type
      && ['number', 'string'].includes(typeof shadow[1]), 'unsupported covered shadow ' + slot);
    if (Array.isArray(value) && value[0] === 12) {
      const variable = this.variable(value.slice(1));
      return 'data.get(' + variable.name + variable.id + ')';
    }
    return this.reporter(value, id);
  }

  reporter(id, parent, boolean = false) {
    const b = this.take(id, parent);
    if (argOpcodes.has(b.opcode)) {
      shape(b, [], ['VALUE']);
      const i = this.active?.labels.indexOf(plainField(b, 'VALUE')) ?? -1;
      requireShape(i >= 0 && argOpcodes.get(b.opcode) === (this.active.slots[i] === 'b')
        && (!boolean || this.active.slots[i] === 'b'), 'unresolved procedure parameter');
      return this.active.args[i];
    }
    if (b.opcode === 'operator_not' && !Object.keys(b.inputs).length) {
      shape(b);
      return 'true';
    }
    if (b.opcode === 'operator_gt') {
      shape(b, ['OPERAND1', 'OPERAND2']);
      return '(' + this.value(id, 'OPERAND1', 10, true) + ' > ' + this.value(id, 'OPERAND2', 10, true) + ')';
    }
    if (!boolean && b.opcode === 'motion_xposition' && !this.target.isStage) {
      shape(b);
      return 'motion.xPosition()';
    }
    if (!boolean && b.opcode === 'operator_add') {
      shape(b, ['NUM1', 'NUM2']);
      return '(' + this.value(id, 'NUM1', 4) + ' + ' + this.value(id, 'NUM2', 4) + ')';
    }
    throw new Error('unsupported reporter ' + b.opcode);
  }

  menuChoice(b, id, spec) {
    const {slot, menu} = spec;
    shape(b, [slot]);
    const dropdown = this.take(socket(b, slot, 1), id, {shadow: true});
    shape(dropdown, [], [slot]);
    requireShape(dropdown.opcode === menu, 'unrecognized menu ' + slot);
    const choice = plainField(dropdown, slot);
    const entries = slot === 'SOUND_MENU' ? this.target.sounds
      : slot === 'BACKDROP' ? this.stage.costumes : this.target.costumes;
    requireShape(entries.some(a => a.name === choice), 'unavailable menu choice ' + choice);
    return quote(choice);
  }

  statement(id, b, depth) {
    const spec = commands.get(b.opcode) ?? menus.get(b.opcode);
    if (spec) {
      requireShape(!spec.spriteOnly || !this.target.isStage, 'sprite action on stage');
      let args;
      if (spec.menu) args = [this.menuChoice(b, id, spec)];
      else {
        shape(b, spec.inputs.map(([slot]) => slot));
        args = spec.inputs.map(([slot, type]) => this.value(id, slot, type));
      }
      return [indent(depth, spec.name + '(' + args.join(', ') + ');')];
    }
    if (b.opcode === 'data_setvariableto') {
      shape(b, ['VALUE'], ['VARIABLE']);
      const v = this.variable(b.fields.VARIABLE);
      return [indent(depth, 'data.set(' + v.name + ', ' + this.value(id, 'VALUE', 10) + v.id + ');')];
    }
    if (b.opcode === 'control_repeat') {
      shape(b, ['TIMES'], [], ['SUBSTACK']);
      return [indent(depth, 'control.repeat(' + this.value(id, 'TIMES', 6) + ', () => {'),
        ...this.branch(id, 'SUBSTACK', depth + 1), indent(depth, '});')];
    }
    if (b.opcode === 'control_if' || b.opcode === 'control_if_else') {
      const hasElse = b.opcode === 'control_if_else';
      shape(b, [], [], hasElse ? ['CONDITION', 'SUBSTACK', 'SUBSTACK2'] : ['CONDITION', 'SUBSTACK']);
      const condition = own(b.inputs, 'CONDITION') ? this.reporter(socket(b, 'CONDITION', 2), id, true) : 'false';
      const lines = [indent(depth, 'if (' + condition + ') {'), ...this.branch(id, 'SUBSTACK', depth + 1)];
      if (hasElse) lines.push(indent(depth, '} else {'), ...this.branch(id, 'SUBSTACK2', depth + 1));
      lines.push(indent(depth, '}'));
      return lines;
    }
    if (b.opcode === 'procedures_call') {
      const m = mutation(b);
      const proc = this.procedures.get(m.proccode);
      const ids = arrayOption(m, 'argumentids');
      requireShape(proc && proc.ids.length === ids.length && proc.ids.every((v, i) => v === ids[i])
        && proc.warp === (String(m.warp) === 'true'), 'unresolved procedure ' + m.proccode);
      shape(b, [], [], ids);
      this.called.add(proc.root);
      const args = ids.map((argId, i) => {
        if (!own(b.inputs, argId)) return 'null';
        if (proc.slots[i] === 'b') return this.reporter(socket(b, argId, 2), id, true);
        return this.value(id, argId, proc.slots[i] === 'n' ? 4 : 10, true);
      });
      return [indent(depth, proc.name + '(' + args.join(', ') + ');')];
    }
    throw new Error('unsupported opcode ' + b.opcode);
  }

  branch(id, slot, depth) {
    const b = this.blocks[id];
    return own(b.inputs, slot) ? this.sequence(socket(b, slot, 2), id, depth) : [];
  }

  sequence(first, parent, depth) {
    const lines = [];
    for (let id = first; id !== null;) {
      const b = this.take(id, parent, {stack: true});
      lines.push(...this.statement(id, b, depth));
      parent = id;
      id = b.next;
    }
    return lines;
  }

  definition(root) {
    this.seen = new Set();
    const b = this.blocks[root];
    shape(b, ['custom_block']);
    const compact = b.inputs.custom_block?.[0] === 2;
    const protoId = socket(b, 'custom_block', compact ? 2 : 1);
    const proto = this.take(protoId, root, {shadow: !compact});
    requireShape(proto.opcode === 'procedures_prototype', 'missing prototype');
    const m = mutation(proto, true);
    const code = m.proccode;
    const slots = [...code.matchAll(/(?<!\\)%([snb])/g)].map(match => match[1]);
    const ids = arrayOption(m, 'argumentids');
    const labels = arrayOption(m, 'argumentnames');
    const defaults = arrayOption(m, 'argumentdefaults');
    requireShape(code.trim() && [ids, labels, defaults].every(a => a.length === slots.length)
      && [ids, labels].every(a => new Set(a).size === a.length && a.every(v => typeof v === 'string' && v))
      && defaults.every(v => ['string', 'number', 'boolean'].includes(typeof v)), 'invalid procedure signature');
    shape(proto, compact ? [] : ids);
    if (!compact) {
      ids.forEach((id, i) => {
        const arg = this.take(socket(proto, id, 1), protoId, {shadow: true});
        shape(arg, [], ['VALUE']);
        requireShape(argOpcodes.has(arg.opcode) && argOpcodes.get(arg.opcode) === (slots[i] === 'b')
          && plainField(arg, 'VALUE') === labels[i], 'invalid prototype parameter');
      });
    }
    let hint = code.replace(/(?<!\\)%[snb]/g, ' ');
    const prefix = this.alias + ':p:';
    if (ids.length && ids[0].startsWith(prefix) && ids[0].endsWith(':0')) {
      const original = ids[0].slice(prefix.length, -2);
      if (ids.every((id, i) => id === prefix + original + ':' + i)) hint = original;
    }
    const match = /^p_([a-zA-Z0-9_-]+)_0$/.exec(ids[0] ?? '');
    if (match && ids.every((id, i) => id === 'p_' + match[1] + '_' + i)) {
      try {
        const identity = JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8'));
        if (Array.isArray(identity) && identity.length === 2 && typeof identity[1] === 'string') hint = identity[1];
      } catch {
        // Other producers may use a similar ID pattern for an unrelated name.
      }
    }
    const name = fresh(hint, 'procedure', this.used);
    return {root, name, code, slots, ids, labels, defaults, compact, warp: String(m.warp) === 'true',
      members: new Set(this.seen)};
  }

  render(root, proc) {
    this.active = proc;
    this.called = new Set();
    this.seen = new Set(proc?.members);
    const b = this.take(root, null, {stack: true});
    let header;
    let footer = '});';
    if (proc) {
      const p = proc;
      const localNames = new Set(this.used);
      p.args = p.labels.map((label, i) => fresh(label, 'arg' + (i + 1), localNames));
      header = 'const ' + p.name + ' = ' + this.alias + '.procedure(' + quote(p.code) + ', (' + p.args.join(', ') + ') => {';
      const options = {ids: p.ids};
      if (p.labels.some((label, i) => label !== p.args[i])) options.labels = p.labels;
      options.defaults = p.defaults;
      if (p.warp) options.warp = true;
      if (p.compact) options.compact = true;
      footer = '}, ' + quote(options) + ');';
    } else {
      let event, args = '';
      if (b.opcode === 'event_whenkeypressed') {
        shape(b, [], ['KEY_OPTION']);
        const key = plainField(b, 'KEY_OPTION');
        requireShape(KEYS.has(key), 'unrecognized key ' + key);
        event = 'whenKeyPressed';
        args = quote(key) + ', ';
      } else if (b.opcode === 'event_whenbackdropswitchesto') {
        shape(b, [], ['BACKDROP']);
        const backdrop = plainField(b, 'BACKDROP');
        requireShape(this.stage.costumes.some(c => c.name === backdrop), 'unknown backdrop');
        event = 'whenBackdropSwitches';
        args = quote(backdrop) + ', ';
      } else {
        shape(b);
        if (b.opcode === 'event_whenflagclicked') event = 'whenFlagClicked';
        else if (b.opcode === (this.target.isStage ? 'event_whenstageclicked' : 'event_whenthisspriteclicked')) event = 'whenClicked';
        else throw new Error('unsupported hat ' + b.opcode);
      }
      header = this.alias + '.' + event + '(' + args + '() => {';
    }
    return [header, ...this.sequence(b.next, root, 1), footer].join('\n');
  }
}

/** Recover each complete, editable stack or retain its native nodes together. */
export function decompileBlocks(target, stage, alias, usedNames = new Set()) {
  const raw = Object.create(null);
  const warnings = [];
  const scripts = [];
  const blocks = target.blocks ?? {};
  let groups;
  try {
    groups = components(blocks);
  } catch (error) {
    return {scripts, raw: Object.fromEntries(Object.entries(blocks)), warnings: [target.name + ': ' + error.message]};
  }
  const reader = new ScriptReader(target, stage, alias, usedNames);
  const definitions = new Map(), errors = new Map(), output = new Map(), dependencies = new Map();
  for (const [root] of groups) {
    if (blocks[root]?.opcode !== 'procedures_definition') continue;
    try {
      const proc = reader.definition(root);
      const existing = reader.procedures.get(proc.code);
      if (existing) {
        errors.set(existing.root, 'duplicate procedure signature ' + proc.code);
        throw new Error('duplicate procedure signature ' + proc.code);
      }
      reader.procedures.set(proc.code, proc);
      definitions.set(root, proc);
    } catch (error) {
      errors.set(root, error.message);
    }
  }
  for (const [root, members] of groups) {
    if (errors.has(root)) continue;
    try {
      const source = reader.render(root, definitions.get(root));
      requireShape(members.length === reader.seen.size && members.every(id => reader.seen.has(id)), 'unread script nodes');
      output.set(root, {source, root, ids: members, key: root});
      dependencies.set(root, reader.called);
    } catch (error) {
      errors.set(root, error.message);
    }
  }
  // A readable call must still have a declaration, including across recursion.
  let changed = true;
  while (changed) {
    changed = false;
    for (const [root, called] of dependencies) {
      if (!errors.has(root) && [...called].some(id => errors.has(id))) {
        errors.set(root, 'calls a procedure retained in native form');
        changed = true;
      }
    }
  }
  for (const [root, members] of groups) {
    if (errors.has(root)) {
      for (const id of members) raw[id] = blocks[id];
      warnings.push(target.name + ' / ' + root + ': ' + errors.get(root));
    } else {
      scripts.push(output.get(root));
    }
  }
  return {scripts, raw, warnings};
}
