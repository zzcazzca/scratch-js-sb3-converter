import { COMMANDS, KEYS, MENUS } from './block-spec.js';

function fail(node, message) {
  const loc = node?.loc?.start;
  throw new Error(loc ? `第 ${loc.line} 行，第 ${loc.column + 1} 列：${message}` : message);
}

function count(node, args, n) {
  if (args.length !== n) fail(node, `需要 ${n} 个参数，收到 ${args.length} 个`);
}

function stringLiteral(node) {
  if (node?.type !== 'Literal' || typeof node.value !== 'string') fail(node, '需要字符串字面量');
  return node.value;
}

function callback(node, expectedParameters) {
  if (node?.type !== 'ArrowFunctionExpression' || node.async || node.body.type !== 'BlockStatement') {
    fail(node, '脚本需要使用具有花括号函数体的同步箭头函数');
  }
  if (expectedParameters !== undefined) count(node, node.params, expectedParameters);
  return node.body.body;
}

function idNamespace(...parts) {
  return Buffer.from(JSON.stringify(parts)).toString('base64url');
}

function procedureSpec(script, alias) {
  const node = script.body;
  callback(node);
  count(node, script.args, 1);
  const code = stringLiteral(script.args[0]);
  if (!code.trim()) fail(node, '自定义积木的名称不能为空');
  const slots = [...code.matchAll(/(?<!\\)%([snb])/g)].map(match => match[1]);
  count(node, node.params, slots.length);
  const names = node.params.map(param => {
    if (param.type !== 'Identifier') fail(param, '自定义积木形参需要简单标识符');
    return param.name;
  });
  if (new Set(names).size !== names.length) fail(node, '形参重名');
  const options = script.options ?? {};
  for (const key of Object.keys(options)) {
    if (!['warp', 'compact', 'labels', 'ids', 'defaults'].includes(key)) fail(node, `未知的过程选项 ${key}`);
  }
  for (const key of ['warp', 'compact']) {
    if (Object.hasOwn(options, key) && typeof options[key] !== 'boolean') fail(node, `${key} 需要布尔值`);
  }
  const defaultValue = { s: '', n: 1, b: 'false' };
  const ids = options.ids ?? names.map((_, i) => `p_${idNamespace(alias, script.name)}_${i}`);
  const labels = options.labels ?? names;
  const defaults = options.defaults ?? slots.map(slot => defaultValue[slot]);
  for (const [key, values] of Object.entries({ labels, ids, defaults })) {
    if (!Array.isArray(values) || values.length !== slots.length) fail(node, `${key} 数量与参数槽不符`);
  }
  for (const values of [ids, labels]) {
    if (values.some(s => typeof s !== 'string' || !s) || new Set(values).size !== values.length) {
      fail(node, '参数 ID 和显示名必须分别唯一且非空');
    }
  }
  if (!defaults.every(v => typeof v === 'string' || typeof v === 'boolean' || Number.isFinite(v))) {
    fail(node, '形参默认值需要文本、数值或布尔值');
  }
  const parameters = names.map((name, i) => ({ name, id: ids[i], label: labels[i], slot: slots[i], default: defaults[i] }));
  return { code, parameters, warp: options.warp ?? false, compact: options.compact ?? false };
}

function mutation(proc, prototype = false) {
  const parameters = proc.parameters;
  const result = {
    tagName: 'mutation', children: [], proccode: proc.code,
    argumentids: JSON.stringify(parameters.map(p => p.id)), warp: String(proc.warp),
  };
  if (prototype) {
    result.argumentnames = JSON.stringify(parameters.map(p => p.label));
    result.argumentdefaults = JSON.stringify(parameters.map(p => p.default));
  }
  return result;
}

class StackBuilder {
  constructor(script, context, procedures, index) {
    this.script = script;
    this.target = context.target;
    this.stage = context.stage;
    this.imports = context.imports;
    this.procedures = procedures;
    this.index = index;
    this.prefix = `b_${idNamespace(context.alias, script.key)}_`;
    this.serial = 0;
    this.blocks = Object.create(null);
    this.params = new Map();
  }

  block(opcode, parent, shadow = false) {
    const id = this.prefix + ++this.serial;
    this.blocks[id] = {
      opcode, next: null, parent, inputs: Object.create(null), fields: Object.create(null),
      shadow, topLevel: parent === null,
    };
    return id;
  }

  moduleCall(node) {
    const method = node?.callee;
    if (node?.type !== 'CallExpression' || node.optional || method?.type !== 'MemberExpression' ||
        method.computed || method.optional || method.object.type !== 'Identifier' ||
        method.property.type !== 'Identifier' || this.params.has(method.object.name)) {
      fail(node, '需要已导入的积木模块调用');
    }
    const module = this.imports.get(method.object.name);
    if (!module) fail(method.object, `未导入积木模块 ${method.object.name}`);
    return `${module}.${method.property.name}`;
  }

  variable(node, explicitId) {
    const name = stringLiteral(node);
    const id = explicitId === undefined ? undefined : stringLiteral(explicitId);
    for (const target of [this.target, this.stage]) {
      for (const [key, spec] of Object.entries(target.variables ?? {})) {
        if (spec[0] === name && (id === undefined || id === key)) return [name, key];
      }
    }
    fail(node, `找不到变量 ${name}`);
  }

  parameter(param, parent, shadow = false) {
    const opcode = param.slot === 'b' ? 'argument_reporter_boolean' : 'argument_reporter_string_number';
    const key = this.block(opcode, parent, shadow);
    this.blocks[key].fields.VALUE = [param.label, null];
    return key;
  }

  condition(node, parent) {
    if (node.type === 'Literal' && typeof node.value === 'boolean') {
      return node.value ? this.block('operator_not', parent) : null;
    }
    if (node.type === 'Identifier' && this.params.get(node.name)?.slot === 'b') {
      return this.parameter(this.params.get(node.name), parent);
    }
    if (node.type === 'BinaryExpression' && node.operator === '>') {
      const id = this.block('operator_gt', parent);
      this.input(id, ['OPERAND1', 10, ''], node.left);
      this.input(id, ['OPERAND2', 10, ''], node.right);
      return id;
    }
    fail(node, '条件需要 > 比较、布尔形参或布尔字面量');
  }

  falseReporter(parent) {
    const id = this.block('operator_gt', parent);
    this.blocks[id].inputs = { OPERAND1: [1, [10, '0']], OPERAND2: [1, [10, '1']] };
    return id;
  }

  input(parent, [slot, primitive, fallback], expr) {
    const inputs = this.blocks[parent].inputs;
    let literal;
    if (expr.type === 'Literal' && (typeof expr.value === 'string' || Number.isFinite(expr.value))) {
      literal = expr.value;
    } else if (expr.type === 'UnaryExpression' && expr.operator === '-' &&
               expr.argument.type === 'Literal' && Number.isFinite(expr.argument.value)) {
      literal = -expr.argument.value;
    }
    if (literal !== undefined) {
      inputs[slot] = [1, [primitive, String(literal)]];
      return;
    }
    let reporter;
    if ((expr.type === 'Literal' && typeof expr.value === 'boolean') ||
        (expr.type === 'BinaryExpression' && expr.operator === '>')) {
      reporter = this.condition(expr, parent) ?? this.falseReporter(parent);
    } else if (expr.type === 'Identifier' && this.params.has(expr.name)) {
      reporter = this.parameter(this.params.get(expr.name), parent);
    } else if (expr.type === 'BinaryExpression' && expr.operator === '+') {
      reporter = this.block('operator_add', parent);
      this.input(reporter, ['NUM1', 4, ''], expr.left);
      this.input(reporter, ['NUM2', 4, ''], expr.right);
    } else if (expr.type === 'CallExpression') {
      const method = this.moduleCall(expr);
      if (method === 'data.get') {
        if (![1, 2].includes(expr.arguments.length)) fail(expr, 'data.get 接收变量名和可选的变量 ID');
        reporter = [12, ...this.variable(...expr.arguments)];
      } else if (method === 'motion.xPosition' && !this.target.isStage) {
        count(expr, expr.arguments, 0);
        reporter = this.block('motion_xposition', parent);
      } else {
        fail(expr, `此参数槽不支持 ${method}`);
      }
    } else {
      fail(expr, '参数需要字面量、过程形参或已支持的取值表达式');
    }
    inputs[slot] = [3, reporter, [primitive, fallback]];
  }

  callProcedure(expr, proc, parent) {
    count(expr, expr.arguments, proc.parameters.length);
    const key = this.block('procedures_call', parent);
    const call = this.blocks[key];
    call.mutation = mutation(proc);
    proc.parameters.forEach((param, i) => {
      const arg = expr.arguments[i];
      if (arg.type === 'Literal' && arg.value === null) return;
      if (param.slot !== 'b') {
        this.input(key, [param.id, param.slot === 'n' ? 4 : 10, param.slot === 'n' ? '1' : ''], arg);
        return;
      }
      let value = this.condition(arg, key);
      if (value === null && !['', 'false', '0'].includes(String(param.default).toLowerCase())) {
        value = this.falseReporter(key);
      }
      if (value !== null) call.inputs[param.id] = [2, value];
    });
    return key;
  }

  command(expr, parent) {
    if (expr.type !== 'CallExpression' || expr.optional) fail(expr, '此处需要一条积木调用');
    if (expr.callee.type === 'Identifier') {
      const name = expr.callee.name;
      if (!this.procedures.has(name) || this.params.has(name)) fail(expr, `未声明的过程 ${name}`);
      return this.callProcedure(expr, this.procedures.get(name), parent);
    }
    const method = this.moduleCall(expr);
    const args = expr.arguments;
    const spec = COMMANDS[method] ?? MENUS[method];
    if (spec?.spriteOnly && this.target.isStage) fail(expr, `${method} 只能用于角色`);
    if (Object.hasOwn(COMMANDS, method)) {
      count(expr, args, spec.inputs.length);
      const key = this.block(spec.opcode, parent);
      spec.inputs.forEach((slot, index) => this.input(key, slot, args[index]));
      return key;
    }
    if (Object.hasOwn(MENUS, method)) {
      count(expr, args, 1);
      const name = stringLiteral(args[0]);
      const resources = spec.resource === 'backdrops' ? this.stage.costumes : this.target[spec.resource];
      if (!resources?.some(asset => asset.name === name)) fail(args[0], `未声明的资源 ${name}`);
      const key = this.block(spec.opcode, parent);
      const menu = this.block(spec.menu, key, true);
      this.blocks[menu].fields[spec.slot] = [name, null];
      this.blocks[key].inputs[spec.slot] = [1, menu];
      return key;
    }
    if (method === 'control.repeat') {
      count(expr, args, 2);
      const key = this.block('control_repeat', parent);
      this.input(key, ['TIMES', 6, '10'], args[0]);
      this.substack(key, 'SUBSTACK', callback(args[1], 0));
      return key;
    }
    if (method === 'data.set') {
      if (![2, 3].includes(args.length)) fail(expr, 'data.set 接收变量名、值和可选的变量 ID');
      const key = this.block('data_setvariableto', parent);
      this.blocks[key].fields.VARIABLE = this.variable(args[0], args[2]);
      this.input(key, ['VALUE', 10, ''], args[1]);
      return key;
    }
    fail(expr, `未支持的积木调用 ${method}`);
  }

  substack(parent, slot, body) {
    const first = this.sequence(body, parent);
    if (first !== null) this.blocks[parent].inputs[slot] = [2, first];
  }

  sequence(body, parent) {
    let first = null, previous = null;
    for (const stmt of body) {
      if (stmt.type === 'EmptyStatement') continue;
      let key;
      if (stmt.type === 'ExpressionStatement') {
        key = this.command(stmt.expression, previous ?? parent);
      } else if (stmt.type === 'IfStatement') {
        key = this.block(stmt.alternate ? 'control_if_else' : 'control_if', previous ?? parent);
        const condition = this.condition(stmt.test, key);
        if (condition !== null) this.blocks[key].inputs.CONDITION = [2, condition];
        const statements = branch => branch.type === 'BlockStatement' ? branch.body : [branch];
        this.substack(key, 'SUBSTACK', statements(stmt.consequent));
        if (stmt.alternate) this.substack(key, 'SUBSTACK2', statements(stmt.alternate));
      } else {
        fail(stmt, `未支持的语句 ${stmt.type}`);
      }
      if (first === null) first = key;
      if (previous !== null) this.blocks[previous].next = key;
      previous = key;
    }
    return first;
  }

  definition(proc) {
    const root = this.block('procedures_definition', null);
    const proto = this.block('procedures_prototype', root, !proc.compact);
    this.blocks[root].inputs.custom_block = [proc.compact ? 2 : 1, proto];
    this.blocks[proto].mutation = mutation(proc, true);
    for (const param of proc.parameters) {
      this.params.set(param.name, param);
      if (!proc.compact) this.blocks[proto].inputs[param.id] = [1, this.parameter(param, proto, true)];
    }
    return root;
  }

  event() {
    const { args, body, kind } = this.script;
    callback(body, 0);
    if (kind === 'whenFlagClicked' || kind === 'whenClicked') {
      count(body, args, 0);
      if (kind === 'whenFlagClicked') return this.block('event_whenflagclicked', null);
      return this.block(this.target.isStage ? 'event_whenstageclicked' : 'event_whenthisspriteclicked', null);
    }
    if (kind === 'whenKeyPressed') {
      count(body, args, 1);
      const key = stringLiteral(args[0]).toLowerCase();
      if (!KEYS.has(key)) fail(args[0], `无效的按键 ${key}`);
      const root = this.block('event_whenkeypressed', null);
      this.blocks[root].fields.KEY_OPTION = [key, null];
      return root;
    }
    if (kind === 'whenBackdropSwitches') {
      count(body, args, 1);
      const name = stringLiteral(args[0]);
      if (!this.stage.costumes.some(asset => asset.name === name)) fail(args[0], `找不到背景 ${name}`);
      const root = this.block('event_whenbackdropswitchesto', null);
      this.blocks[root].fields.BACKDROP = [name, null];
      return root;
    }
    fail(body, `未支持的事件 ${kind}`);
  }

  build() {
    const root = this.script.kind === 'procedure'
      ? this.definition(this.procedures.get(this.script.name))
      : this.event();
    Object.assign(this.blocks[root], { x: 48 + this.index * 360, y: 48 });
    this.blocks[root].next = this.sequence(this.script.body.body.body, root);
    return { root, blocks: this.blocks };
  }
}

export function compileBlocks(scripts, context) {
  const procedures = new Map();
  const signatures = new Set();
  for (const script of scripts) {
    if (script.kind !== 'procedure') continue;
    const spec = procedureSpec(script, context.alias);
    if (procedures.has(script.name) || signatures.has(spec.code)) fail(script.body, '同一角色中的自定义积木重名');
    procedures.set(script.name, spec);
    signatures.add(spec.code);
  }
  const stacks = new Map();
  scripts.forEach((script, index) => {
    if (stacks.has(script.key)) fail(script.body, '脚本标识重复');
    stacks.set(script.key, new StackBuilder(script, context, procedures, index).build());
  });
  return { stacks };
}
