import {BLOCK_METHODS, COMMANDS, EXPRESSION_OPERATORS, branchControls, cloneMenu,
  findBroadcastId, isScratchKey, stopOptions, touchingEventMenu} from './block-spec.js';
import {EXTENSION_HATS} from './extension-spec.js';
import {detachedParameter, procedureSlots, validParameterIds} from './procedure-shape.js';
import {blockEdges} from './identity.js';
import {workspaceMenuKinds, shadowTags} from './workspace-spec.js';

const byOpcode = specs => new Map(Object.entries(specs).map(([name, spec]) => [spec.opcode, {name, ...spec}]));
const commands = byOpcode(COMMANDS);
const controlBranches = byOpcode(branchControls);
const extensionHats = byOpcode(EXTENSION_HATS);
const methods = byOpcode(Object.fromEntries(Object.entries(BLOCK_METHODS).filter(([, spec]) => spec.opcode)));
const operators = new Map([...EXPRESSION_OPERATORS].map(([symbol, method]) => [method, symbol]));
const workspaceMenus = byOpcode(workspaceMenuKinds);
const shadowNames = new Map(Object.entries(shadowTags).map(([name, tag]) => [tag, name]));
const specialReporters = new Set(['motion_xposition', 'operator_add', 'operator_gt', 'operator_not']);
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

// Some SB3 writers omit the reverse parent link on procedure prototypes.
// Infer it only from an unambiguous definition socket. Identity capture and
// native fallbacks continue to use the archive's unmodified records.
function withPrototypeParents(blocks) {
  const owners = new Map();
  for (const [id, block] of Object.entries(blocks)) {
    if (block?.opcode !== 'procedures_definition') continue;
    const input = block.inputs?.custom_block;
    if (!Array.isArray(input) || input.length !== 2 || ![1, 2].includes(input[0])) continue;
    const protoId = input[1];
    if (typeof protoId !== 'string' || !own(blocks, protoId)) continue;
    const proto = blocks[protoId];
    if (proto?.opcode === 'procedures_prototype' && proto.topLevel === false && !own(proto, 'parent')) {
      owners.set(protoId, owners.has(protoId) ? null : id);
    }
  }
  if (!owners.size) return blocks;
  const result = {...blocks};
  for (const [id, parent] of owners) {
    if (parent !== null) result[id] = {...blocks[id], parent};
  }
  return result;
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
      // An orphan or shared prototype and its children stay in native form.
      if (b?.opcode === 'procedures_prototype' && b.parent == null) {
        roots.set(key, null);
        break;
      }
      requireShape(record(b) && typeof b.parent === 'string', 'detached block without a script');
      key = b.parent;
    }
    for (const item of path) roots.set(item, roots.get(key));
  }
  const groups = new Map(Object.keys(blocks).filter(id => roots.get(id) === id).map(id => [id, []]));
  const unowned = [];
  for (const id of Object.keys(blocks)) {
    const root = roots.get(id);
    if (root === null) unowned.push(id);
    else groups.get(root).push(id);
  }
  return {groups, unowned};
}

function arrayOption(m, key) {
  const values = JSON.parse(m[key]);
  requireShape(Array.isArray(values), 'invalid procedure ' + key);
  return values;
}

function mutation(b, prototype = false) {
  const m = b.mutation;
  const keys = ['proccode', 'argumentids'];
  if (prototype) keys.push('argumentnames', 'argumentdefaults', 'warp');
  requireShape(fieldsMatch(m, keys, ['children', 'tagName', 'warp']) && typeof m.proccode === 'string'
    && (m.tagName === undefined || m.tagName === 'mutation')
    && (m.children === undefined || (Array.isArray(m.children) && !m.children.length)), 'unsupported mutation');
  requireShape(m.warp === undefined || [true, false, 'true', 'false'].includes(m.warp), 'invalid warp value');
  return m;
}

function plainField(b, name, numeric = false) {
  const tuple = b.fields[name];
  requireShape(Array.isArray(tuple) && (tuple.length === 1 || (tuple.length === 2 && tuple[1] === null))
    && (typeof tuple[0] === 'string' || (numeric && Number.isFinite(tuple[0]))), 'invalid dropdown ' + name);
  return String(tuple[0]);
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
    this.names = {variables: new Map(), lists: new Map()};
    for (const owner of [target, stage]) {
      for (const [table, names] of Object.entries(this.names)) {
        for (const [id, [name]] of Object.entries(owner[table] ?? {})) {
          if (!names.has(name)) names.set(name, id);
        }
      }
    }
    this.procedures = new Map();
    this.rootNames = new Map();
    for (const block of Object.values(this.blocks)) {
      for (const child of blockEdges(block).values()) {
        if (this.rootNames.has(child)) continue;
        const root = this.blocks[child];
        if (!root || !(Array.isArray(root) || (root.parent === null && root.topLevel))) continue;
        const label = Array.isArray(root) ? root[1] : Object.values(root.fields ?? {})[0]?.[0];
        this.rootNames.set(child, fresh(String(label ?? root.opcode), 'workspaceValue', this.used));
      }
    }
  }

  reference(id) {
    this.called.add(id);
    return this.rootNames.get(id);
  }

  take(id, parent, {shadow = false, stack = false} = {}) {
    requireShape(typeof id === 'string' && own(this.blocks, id) && !this.seen.has(id), 'invalid or shared block reference');
    const b = this.blocks[id];
    requireShape(record(b) && typeof b.opcode === 'string' && b.parent === parent && b.shadow === shadow
      && b.topLevel === (parent === null), 'invalid block ownership or detached reporter');
    const optional = ['comment'];
    if (parent === null) {
      requireShape(Number.isFinite(b.x) && Number.isFinite(b.y), 'script has no numeric workspace position');
      optional.push('x', 'y');
    }
    if (b.opcode === 'procedures_prototype' || b.opcode === 'procedures_call' || b.opcode === 'control_stop') optional.push('mutation');
    requireShape(fieldsMatch(b, commonProperties, optional) && (stack || b.next === null)
      && record(b.inputs) && record(b.fields), 'unsupported block attributes');
    this.seen.add(id);
    return b;
  }

  variable(pair, table = 'variables') {
    requireShape(Array.isArray(pair) && pair.length === 2 && typeof pair[0] === 'string'
      && typeof pair[1] === 'string', 'invalid variable or list reference');
    const [name, id] = pair;
    return {name: quote(name), id: this.names[table].get(name) === id ? '' : ', ' + quote(id)};
  }

  activeValue(value, parent) {
    if (!Array.isArray(value)) return this.reporter(value, parent);
    if (value[0] === 12 || value[0] === 13) {
      const list = value[0] === 13;
      const item = this.variable(value.slice(1), list ? 'lists' : 'variables');
      return (list ? 'data.listContents(' : 'data.get(') + item.name + item.id + ')';
    }
    requireShape(value.length === 2 && value[0] >= 4 && value[0] <= 10 &&
      ['number', 'string'].includes(typeof value[1]), 'unsupported inline reporter');
    return quote(String(value[1]));
  }

  shadowSource(shadow, active) {
    requireShape(Array.isArray(shadow) && shadow.length === 2 && shadowNames.has(shadow[0]) &&
      (typeof shadow[1] === 'string' || Number.isFinite(shadow[1])), 'unsupported primitive shadow');
    const args = [quote(shadowNames.get(shadow[0])), quote(shadow[1])];
    if (active !== undefined) args.push(active);
    return 'workspace.shadow(' + args.join(', ') + ')';
  }

  explicitInputSource(value, parent) {
    if (value === null) return 'null';
    if (Array.isArray(value) && shadowNames.has(value[0])) return this.shadowSource(value);
    return this.activeValue(value, parent);
  }

  value(id, slot, type, fallback = '', numericText = false) {
    const b = this.blocks[id];
    const row = b.inputs[slot];
    if (row?.[0] === 2) return 'workspace.noShadow(' + this.explicitInputSource(socket(b, slot, 2), id) + ')';
    const covered = row?.[0] === 3;
    const active = socket(b, slot, covered ? 3 : 1);
    const shadow = covered ? row[2] : active;
    const menu = typeof shadow === 'string' && workspaceMenus.get(this.blocks[shadow]?.opcode);
    if (menu) {
      const spec = {slot, menu: menu.opcode, menuField: menu.slot};
      return 'workspace.menu(' + quote(menu.name) + ', ' + this.menuArgument(id, spec) + ')';
    }
    requireShape(Array.isArray(shadow) && shadow.length === 2 && shadowNames.has(shadow[0]) &&
      (typeof shadow[1] === 'string' || Number.isFinite(shadow[1])), 'unsupported primitive input ' + slot);
    if (covered) {
      const expression = this.explicitInputSource(active, id);
      // A literal occupying the active side needs both halves to retain mode 3.
      const inline = Array.isArray(active) && shadowNames.has(active[0]);
      if (shadow[0] !== type || String(shadow[1]) !== String(fallback) || inline || active === null) {
        return this.shadowSource(shadow, expression);
      }
      return expression;
    }
    if (shadow[0] !== type) return this.shadowSource(shadow);
    const text = String(shadow[1]);
    const number = Number(text);
    // Preserve non-canonical numeric text such as "010" and "2.0".
    if ((type !== 10 || numericText) && Number.isFinite(number) && String(number) === text) return text;
    return quote(text);
  }

  reporter(id, parent, boolean = false) {
    if (parent !== null && this.rootNames.has(id)) return this.reference(id);
    const b = this.take(id, parent, {shadow: parent === null && this.blocks[id]?.shadow === true});
    if (argOpcodes.has(b.opcode)) {
      shape(b, [], ['VALUE']);
      const label = plainField(b, 'VALUE');
      const isBoolean = argOpcodes.get(b.opcode);
      requireShape(!boolean || isBoolean, 'expected a boolean parameter');
      // The VM resolves reporters by display name, with the last duplicate
      // taking precedence. Copied reporters can also have no local binding.
      const i = this.active?.labels.lastIndexOf(label) ?? -1;
      if (i >= 0 && isBoolean === (this.active.slots[i] === 'b')) return this.active.args[i];
      return 'workspace.parameter(' + quote(label) + ', ' + quote(isBoolean ? 'boolean' : 'string/number') + ')';
    }
    if (b.opcode === 'operator_not' && !Object.keys(b.inputs).length) {
      shape(b);
      return 'true';
    }
    if (b.opcode === 'operator_gt') {
      shape(b, ['OPERAND1', 'OPERAND2']);
      return '(' + this.value(id, 'OPERAND1', 10, '', true) + ' > ' + this.value(id, 'OPERAND2', 10, '', true) + ')';
    }
    if (!boolean && b.opcode === 'motion_xposition' && !this.target.isStage) {
      shape(b);
      return 'motion.xPosition()';
    }
    if (!boolean && b.opcode === 'operator_add') {
      shape(b, ['NUM1', 'NUM2']);
      return '(' + this.value(id, 'NUM1', 4) + ' + ' + this.value(id, 'NUM2', 4) + ')';
    }
    const spec = methods.get(b.opcode);
    if (spec && spec.result !== 'statement' && (!boolean || spec.result === 'boolean')) {
      return this.methodSource(id, b, spec);
    }
    throw new Error('unsupported reporter ' + b.opcode);
  }

  menuArgument(id, spec, withShadow = (value, shadow) => value + ', ' + shadow) {
    const b = this.blocks[id], row = b.inputs[spec.slot];
    const covered = row?.[0] === 3;
    const active = socket(b, spec.slot, covered ? 3 : 1);
    const menuId = covered ? row[2] : active;
    if (this.rootNames.has(menuId)) {
      requireShape(this.blocks[menuId].opcode === spec.menu, 'unexpected workspace menu type');
      const reference = this.reference(menuId);
      return covered ? withShadow(this.activeValue(active, id), reference) : reference;
    }
    const dropdown = this.take(menuId, id, {shadow: true});
    const field = spec.menuField ?? spec.slot;
    shape(dropdown, [], [field]);
    requireShape(dropdown.opcode === spec.menu, 'unrecognized menu ' + spec.slot);
    const choice = plainField(dropdown, field, true);
    if (covered) return withShadow(this.activeValue(active, id), quote(choice));
    const entries = spec.resource === 'backdrops' ? this.stage.costumes : this.target[spec.resource];
    if (spec.resource && !entries.some(a => a.name === choice)) return withShadow(quote(choice), 'null');
    return quote(choice);
  }

  methodSource(id, b, spec) {
    requireShape(!spec.spriteOnly || !this.target.isStage, 'sprite action on stage');
    const inputs = [], fields = [], optional = [];
    for (const arg of spec.args) {
      if (arg.kind === 'field' || arg.kind === 'binding') fields.push(arg.slot);
      else if (arg.kind === 'boolean') optional.push(arg.slot);
      else inputs.push(arg.slot);
    }
    shape(b, inputs, fields, optional);
    let bindingId = '';
    const overrides = [];
    const args = spec.args.map(arg => {
      if (arg.kind === 'field') return quote(plainField(b, arg.slot, Boolean(spec.extension)));
      if (arg.kind === 'binding') {
        const item = this.variable(b.fields[arg.slot], arg.table);
        bindingId = item.id;
        return item.name;
      }
      if (arg.kind === 'menu') return this.menuArgument(id, arg, (value, shadow) => {
        overrides.push([arg.slot, shadow]);
        return value;
      });
      if (arg.kind === 'boolean') {
        return this.controlCondition(id, arg.slot);
      }
      return this.value(id, arg.slot, arg.type, arg.fallback);
    });
    if (overrides.length) {
      const multiple = spec.args.filter(arg => arg.kind === 'menu').length > 1;
      args.push(multiple ? '{' + overrides.map(([slot, value]) => quote(slot) + ': ' + value).join(', ') + '}' : overrides[0][1]);
    }
    const symbol = operators.get(spec.name);
    if (symbol === '!') return '(!' + args[0] + ')';
    if (symbol) return '(' + args.join(' ' + symbol + ' ') + ')';
    return spec.name + '(' + args.join(', ') + bindingId + ')';
  }

  statement(id, b, depth) {
    const method = methods.get(b.opcode);
    if (method?.result === 'statement') {
      return [indent(depth, this.methodSource(id, b, method) + ';')];
    }
    const spec = commands.get(b.opcode);
    if (spec) {
      requireShape(!spec.spriteOnly || !this.target.isStage, 'sprite action on stage');
      shape(b, spec.inputs.map(([slot]) => slot));
      const args = spec.inputs.map(([slot, type, fallback]) => this.value(id, slot, type, fallback));
      return [indent(depth, spec.name + '(' + args.join(', ') + ');')];
    }
    if (b.opcode === 'data_setvariableto') {
      shape(b, ['VALUE'], ['VARIABLE']);
      const v = this.variable(b.fields.VARIABLE);
      return [indent(depth, 'data.set(' + v.name + ', ' + this.value(id, 'VALUE', 10) + v.id + ');')];
    }
    if (b.opcode === 'event_broadcast' || b.opcode === 'event_broadcastandwait') {
      shape(b, ['BROADCAST_INPUT']);
      const row = b.inputs.BROADCAST_INPUT;
      const covered = row?.[0] === 3;
      const active = socket(b, 'BROADCAST_INPUT', covered ? 3 : 1);
      const dropdown = covered ? row[2] : active;
      requireShape(Array.isArray(dropdown) && dropdown[0] === 11, 'unsupported broadcast input');
      const choice = this.broadcastName(dropdown.slice(1));
      const message = covered ? this.activeValue(active, id) + ', ' + choice : choice;
      const method = b.opcode === 'event_broadcast' ? 'broadcast' : 'broadcastAndWait';
      return [indent(depth, 'events.' + method + '(' + message + ');')];
    }
    if (b.opcode === 'control_create_clone_of') {
      shape(b, ['CLONE_OPTION']);
      return [indent(depth, 'control.createCloneOf(' + this.menuArgument(id, cloneMenu) + ');')];
    }
    if (b.opcode === 'control_delete_this_clone') {
      requireShape(!this.target.isStage, 'clone action on stage');
      shape(b);
      return [indent(depth, 'control.deleteThisClone();')];
    }
    if (b.opcode === 'control_stop') {
      shape(b, [], ['STOP_OPTION']);
      const option = plainField(b, 'STOP_OPTION');
      requireShape(stopOptions.has(option), 'unknown stop option');
      if (b.mutation) {
        const m = b.mutation;
        requireShape(fieldsMatch(m, ['hasnext'], ['tagName', 'children']) &&
          (m.tagName === undefined || m.tagName === 'mutation') &&
          (m.children === undefined || (Array.isArray(m.children) && m.children.length === 0)) &&
          ['true', 'false', true, false].includes(m.hasnext), 'unknown stop mutation');
      }
      return [indent(depth, 'control.stop(' + quote(option) + ');')];
    }
    const branch = controlBranches.get(b.opcode);
    if (branch) {
      const sockets = [];
      if (branch.condition) sockets.push('CONDITION');
      if (branch.body) sockets.push('SUBSTACK');
      shape(b, [], [], sockets);
      const condition = branch.condition ? this.controlCondition(id) : '';
      if (!branch.body) return [indent(depth, branch.name + '(' + condition + ');')];
      return [indent(depth, branch.name + '(' + (condition ? condition + ', ' : '') + '() => {'),
        ...this.branch(id, 'SUBSTACK', depth + 1), indent(depth, '});')];
    }
    if (b.opcode === 'control_for_each') {
      shape(b, ['VALUE'], ['VARIABLE'], ['SUBSTACK']);
      const variable = this.variable(b.fields.VARIABLE);
      return [indent(depth, 'control.forEach(' + variable.name + ', ' + this.value(id, 'VALUE', 10, '10') + ', () => {'),
        ...this.branch(id, 'SUBSTACK', depth + 1), indent(depth, '}' + variable.id + ');')];
    }
    if (b.opcode === 'control_repeat') {
      shape(b, ['TIMES'], [], ['SUBSTACK']);
      return [indent(depth, 'control.repeat(' + this.value(id, 'TIMES', 6, '10') + ', () => {'),
        ...this.branch(id, 'SUBSTACK', depth + 1), indent(depth, '});')];
    }
    if (b.opcode === 'control_if' || b.opcode === 'control_if_else') {
      const hasElse = b.opcode === 'control_if_else';
      shape(b, [], [], hasElse ? ['CONDITION', 'SUBSTACK', 'SUBSTACK2'] : ['CONDITION', 'SUBSTACK']);
      const condition = this.controlCondition(id);
      const lines = [indent(depth, 'if (' + condition + ') {'), ...this.branch(id, 'SUBSTACK', depth + 1)];
      if (hasElse) lines.push(indent(depth, '} else {'), ...this.branch(id, 'SUBSTACK2', depth + 1));
      lines.push(indent(depth, '}'));
      return lines;
    }
    if (b.opcode === 'procedures_call') {
      const m = mutation(b);
      const proc = this.procedures.get(m.proccode);
      const ids = arrayOption(m, 'argumentids');
      const slots = proc?.slots ?? procedureSlots(m.proccode);
      const warp = m.warp === undefined ? (proc?.warp ?? false) : String(m.warp) === 'true';
      requireShape(m.proccode.trim() && validParameterIds(ids, slots.length), 'invalid procedure call signature');
      const compatible = proc && proc.ids.every((v, i) => v === ids[i]) && proc.warp === warp;
      if (compatible) this.called.add(proc.root);
      shape(b, [], [], ids);
      const args = ids.map((argId, i) => {
        if (!own(b.inputs, argId)) return 'null';
        if (slots[i] === 'b') {
          const row = b.inputs[argId];
          if (Array.isArray(row) && row.length === 2 && row[0] === 1 && row[1] === null) return 'null';
          return this.reporter(socket(b, argId, 2), id, true);
        }
        return this.value(id, argId, slots[i] === 'n' ? 4 : 10, slots[i] === 'n' ? '1' : '', true);
      });
      // Deleted and stale calls retain their own socket IDs and warp flag.
      if (!compatible) return [indent(depth, 'control.callProcedure(' + quote(m.proccode) + ', [' +
        args.join(', ') + '], ' + quote({ids, warp}) + ');')];
      return [indent(depth, proc.name + '(' + args.join(', ') + ');')];
    }
    throw new Error('unsupported opcode ' + b.opcode);
  }

  broadcastName(pair) {
    requireShape(Array.isArray(pair) && pair.length === 2 && typeof pair[0] === 'string' &&
      typeof pair[1] === 'string', 'invalid broadcast selection');
    const [name, id] = pair;
    if (name && findBroadcastId(this.stage.broadcasts ?? {}, name) === id) return quote(name);
    return quote({name, id});
  }

  controlSocket(id, slot) {
    const b = this.blocks[id], input = b.inputs[slot];
    if (!own(b.inputs, slot) || (Array.isArray(input) && input.length === 2 && input[0] === 1 && input[1] === null)) return null;
    return socket(b, slot, 2);
  }

  controlCondition(id, slot = 'CONDITION') {
    const reporter = this.controlSocket(id, slot);
    return reporter === null ? 'false' : this.reporter(reporter, id, true);
  }

  branch(id, slot, depth) {
    return this.sequence(this.controlSocket(id, slot), id, depth);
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
    const slots = procedureSlots(code);
    const ids = arrayOption(m, 'argumentids');
    const labels = arrayOption(m, 'argumentnames');
    // Old GUI saves can retain trailing defaults from slots that have been
    // removed. Scratch uses only the active slots; identity keeps the surplus.
    const defaults = arrayOption(m, 'argumentdefaults').slice(0, slots.length);
    requireShape(code.trim() && validParameterIds(ids, slots.length)
      && labels.length === slots.length && labels.every(label => typeof label === 'string')
      && defaults.length === slots.length
      && defaults.every(v => ['string', 'number', 'boolean'].includes(typeof v)), 'invalid procedure signature');
    const detached = Object.entries(proto.inputs).filter(([key, row]) =>
      !ids.includes(key) && detachedParameter(row, this.blocks)).map(([key]) => key);
    // The signature is stored in mutation even when the editor omits some
    // parameter shadows. Preserve exactly which inputs were present.
    const omittedInputs = compact ? [] : ids.filter(id => !own(proto.inputs, id));
    shape(proto, [], [], compact ? detached : [...ids, ...detached]);
    if (!compact) {
      ids.forEach((id, i) => {
        if (!own(proto.inputs, id)) return;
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
    const detachedInputs = detached.map(key => [key, proto.inputs[key][2]]);
    return {root, name, code, slots, ids, labels, defaults, compact, omittedInputs, detachedInputs, warp: String(m.warp) === 'true',
      members: new Set(this.seen)};
  }

  workspaceRoot(root) {
    const b = this.blocks[root];
    const primitive = Array.isArray(b);
    const menu = !primitive && workspaceMenus.get(b.opcode);
    const options = [];
    let expression;
    if (primitive) {
      requireShape([12, 13].includes(b[0]) && (b.length === 3 ||
        (b.length === 5 && Number.isFinite(b[3]) && Number.isFinite(b[4]))), 'unsupported workspace primitive');
      expression = this.activeValue(b.slice(0, 3), null);
      this.seen.add(root);
      if (b.length === 5) options.push('x: ' + b[3], 'y: ' + b[4]);
    } else {
      options.push('x: ' + b.x, 'y: ' + b.y);
      if (b.shadow === true || menu) {
        requireShape(typeof b.shadow === 'boolean', 'invalid workspace shadow flag');
        options.push('shadow: ' + b.shadow);
      }
      const method = methods.get(b.opcode);
      if (menu) {
        this.take(root, null, {shadow: b.shadow});
        shape(b, [], [menu.slot]);
        expression = 'workspace.menu(' + quote(menu.name) + ', ' + quote(plainField(b, menu.slot, true)) + ')';
      } else if (argOpcodes.has(b.opcode) || specialReporters.has(b.opcode) || (method && method.result !== 'statement')) {
        expression = this.reporter(root, null);
      }
    }
    const tail = (options.length ? ', {' + options.join(', ') + '}' : '') + ');';
    if (expression !== undefined) {
      const name = this.rootNames.get(root);
      return (name ? 'const ' + name + ' = ' : '') + this.alias + '.reporter(() => ' + expression + tail;
    }
    return [this.alias + '.stack(() => {', ...this.sequence(root, null, 1), '}' + tail].join('\n');
  }

  render(root, proc) {
    this.active = proc;
    this.called = new Set();
    this.seen = new Set(proc?.members);
    const original = this.blocks[root];
    this.inWorkspace = !proc && (Array.isArray(original) ||
      (!original.opcode.startsWith('event_when') && original.opcode !== 'control_start_as_clone' && !extensionHats.has(original.opcode)));
    if (this.inWorkspace) return this.workspaceRoot(root);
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
      if (p.omittedInputs.length) options.omittedInputs = p.omittedInputs;
      let optionsSource = quote(options);
      if (p.detachedInputs.length) {
        const entries = p.detachedInputs.map(([slot, id]) => quote(slot) + ': ' + this.reference(id));
        optionsSource = optionsSource.slice(0, -1) + ', "detachedInputs": {' + entries.join(', ') + '}}';
      }
      footer = '}, ' + optionsSource + ');';
    } else if (extensionHats.has(b.opcode)) {
      header = this.alias + '.when(' + this.methodSource(root, b, extensionHats.get(b.opcode)) + ', () => {';
    } else {
      let event, args = '';
      if (b.opcode === 'event_whenkeypressed') {
        shape(b, [], ['KEY_OPTION']);
        const key = plainField(b, 'KEY_OPTION');
        requireShape(isScratchKey(key), 'unrecognized key ' + key);
        event = 'whenKeyPressed';
        args = quote(key) + ', ';
      } else if (b.opcode === 'event_whengreaterthan') {
        shape(b, ['VALUE'], ['WHENGREATERTHANMENU']);
        event = 'whenGreaterThan';
        args = quote(plainField(b, 'WHENGREATERTHANMENU')) + ', ' + this.value(root, 'VALUE', 4, '10') + ', ';
      } else if (b.opcode === 'event_whentouchingobject') {
        shape(b, [touchingEventMenu.slot]);
        event = 'whenTouching';
        args = this.menuArgument(root, touchingEventMenu) + ', ';
      } else if (b.opcode === 'event_whenbroadcastreceived') {
        shape(b, [], ['BROADCAST_OPTION']);
        event = 'whenBroadcastReceived';
        args = this.broadcastName(b.fields.BROADCAST_OPTION) + ', ';
      } else if (b.opcode === 'control_start_as_clone') {
        shape(b);
        requireShape(!this.target.isStage, 'clone event on stage');
        event = 'whenCloneStarts';
      } else if (b.opcode === 'event_whenbackdropswitchesto') {
        shape(b, [], ['BACKDROP']);
        const backdrop = plainField(b, 'BACKDROP');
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
export function decompileBlocks(target, stage, alias, usedNames = new Set(), verify) {
  const raw = Object.create(null);
  const warnings = [];
  const scripts = [];
  const blocks = target.blocks ?? {};
  const readableBlocks = withPrototypeParents(blocks);
  let groups;
  try {
    const partition = components(readableBlocks);
    groups = partition.groups;
    for (const id of partition.unowned) raw[id] = blocks[id];
  } catch (error) {
    return {scripts, raw: Object.fromEntries(Object.entries(blocks)), warnings: [target.name + ': ' + error.message]};
  }
  const reader = new ScriptReader({...target, blocks: readableBlocks}, stage, alias, usedNames);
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
      const detached = members.filter(id => !reader.seen.has(id));
      requireShape(reader.seen.size === members.length - detached.length, 'script references another stack');
      if (detached.length) {
        const skipped = new Set(detached);
        for (const id of reader.seen) {
          requireShape(![...blockEdges(blocks[id]).values()].some(child => skipped.has(child)), 'unread connected block');
        }
      }
      output.set(root, {source, root, detached, key: root});
      dependencies.set(root, reader.called);
    } catch (error) {
      errors.set(root, error.message);
    }
  }
  if (verify && output.size) verify([...output.values()], errors);
  // References to workspace reporters and calls to procedures need an editable
  // declaration, including when one dependency is rejected during verification.
  let changed = true;
  while (changed) {
    changed = false;
    for (const [root, called] of dependencies) {
      if (!errors.has(root) && [...called].some(id => errors.has(id))) {
        errors.set(root, 'depends on a declaration retained in native form');
        changed = true;
      }
    }
  }
  for (const [root, members] of groups) {
    if (errors.has(root)) {
      for (const id of members) raw[id] = blocks[id];
      warnings.push(target.name + ' / ' + root + ': ' + errors.get(root));
    } else {
      const script = output.get(root);
      for (const id of script.detached) raw[id] = blocks[id];
      scripts.push(script);
    }
  }
  return {scripts, raw, warnings};
}
