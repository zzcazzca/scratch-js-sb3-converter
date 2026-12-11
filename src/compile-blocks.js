import {BLOCK_METHODS, COMMANDS, EXPRESSION_OPERATORS, KEYS, branchControls, cloneMenu,
  findBroadcastId, isScratchKey, stopOptions, touchingEventMenu} from './block-spec.js';
import {EXTENSION_HATS} from './extension-spec.js';
import { readLiteral } from './author.js';
import {validateReferences} from './workspace-links.js';
import { procedureSlots, validParameterIds } from './procedure-shape.js';
import { workspaceMenuKinds, shadowTags } from './workspace-spec.js';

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

function primitiveShadow(kind, value) {
  const name = stringLiteral(kind);
  if (!Object.hasOwn(shadowTags, name)) fail(kind, '未知的原始输入类型 ' + name);
  const literal = readLiteral(value);
  if (typeof literal !== 'string' && !Number.isFinite(literal)) fail(value, '输入影子需要文本或数值');
  return [shadowTags[name], literal];
}

function menuChoice(node, extension) {
  if (extension && node?.type === 'Literal' && Number.isFinite(node.value)) return String(node.value);
  return stringLiteral(node);
}

function menuOverrides(node, slots) {
  if (!node) return new Map();
  if (node.type !== 'ObjectExpression') fail(node, '多个下拉菜单的默认值需要按输入槽名填写');
  const result = new Map();
  for (const prop of node.properties) {
    const slot = prop.key?.name ?? prop.key?.value;
    if (prop.type !== 'Property' || prop.computed || prop.method || prop.kind !== 'init' ||
        !slots.includes(slot) || result.has(slot)) fail(prop, '无效或重复的下拉菜单槽名');
    result.set(slot, prop.value);
  }
  return result;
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
  const slots = procedureSlots(code);
  count(node, node.params, slots.length);
  const names = node.params.map(param => {
    if (param.type !== 'Identifier') fail(param, '自定义积木形参需要简单标识符');
    return param.name;
  });
  if (new Set(names).size !== names.length) fail(node, '形参重名');
  const options = script.options ?? {};
  for (const key of Object.keys(options)) {
    if (!['warp', 'compact', 'labels', 'ids', 'defaults', 'detachedInputs', 'omittedInputs'].includes(key)) fail(node, `未知的过程选项 ${key}`);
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
  if (!validParameterIds(ids, slots.length) || labels.some(label => typeof label !== 'string')) {
    fail(node, '参数 ID 必须唯一且非空，显示名必须是字符串');
  }
  if (!defaults.every(v => typeof v === 'string' || typeof v === 'boolean' || Number.isFinite(v))) {
    fail(node, '形参默认值需要文本、数值或布尔值');
  }
  const omitted = options.omittedInputs ?? [];
  if (!Array.isArray(omitted) || !validParameterIds(omitted, omitted.length) || omitted.some(id => !ids.includes(id))) {
    fail(node, 'omittedInputs 必须是已声明参数 ID 的无重复列表');
  }
  const parameters = names.map((name, i) => ({ name, id: ids[i], label: labels[i], slot: slots[i], default: defaults[i] }));
  return { code, parameters, warp: options.warp ?? false, compact: options.compact ?? false,
    omittedInputs: new Set(omitted), detachedInputs: options.detachedInputs ?? {} };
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
    this.reporters = context.reporters;
    this.references = new Map();
  }

  // Temporary edge names are local to this stack. Resolve them against the
  // named declaration only after every workspace root has received its SB3 ID.
  reference(name, expected) {
    const target = this.reporters.get(name);
    if (!target) fail(this.script.body, `Unknown workspace reporter ${name}`);
    const token = 'ref_' + this.references.size;
    this.references.set(token, {key: target.key, expected});
    return token;
  }

  namedReporter(node) {
    return node?.type === 'Identifier' && !this.params.has(node.name) && this.reporters.get(node.name);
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

  variable(node, explicitId, table = 'variables') {
    const name = stringLiteral(node);
    // An explicit Scratch ID can refer to a deleted or out-of-scope variable
    // in an imported project. Keep that binding instead of selecting a namesake.
    if (explicitId !== undefined) return [name, stringLiteral(explicitId)];
    for (const target of [this.target, this.stage]) {
      for (const [id, spec] of Object.entries(target[table] ?? {})) {
        if (spec[0] === name) return [name, id];
      }
    }
    fail(node, table === 'lists' ? `找不到列表 ${name}` : `找不到变量 ${name}`);
  }

  menuInput(parent, spec, expr, shadowChoice, extension) {
    if (shadowChoice?.type === 'Identifier') {
      if (!this.namedReporter(shadowChoice)) fail(shadowChoice, 'Unknown workspace menu: ' + shadowChoice.name);
      this.input(parent, [spec.slot, 10, ''], expr);
      const inputs = this.blocks[parent].inputs;
      inputs[spec.slot] = [3, inputs[spec.slot][1], this.reference(shadowChoice.name, spec.menu)];
      return;
    }
    if (!shadowChoice && this.namedReporter(expr)?.menu) {
      this.blocks[parent].inputs[spec.slot] = [1, this.reference(expr.name, spec.menu)];
      return;
    }
    const resources = spec.resource === 'backdrops' ? this.stage.costumes : this.target[spec.resource];
    // Explicit null keeps a literal menu with no covered shadow, including a
    // stale resource name left in the Scratch editor after an asset was removed.
    const unresolved = spec.resource && shadowChoice?.type === 'Literal' && shadowChoice.value === null;
    if (unresolved) stringLiteral(expr);
    const isStatic = expr.type === 'Literal' && (typeof expr.value === 'string' ||
      (extension && Number.isFinite(expr.value))) && (!shadowChoice || unresolved);
    const choice = isStatic ? String(expr.value) : shadowChoice ? menuChoice(shadowChoice, extension) :
      (resources?.[0]?.name ?? spec.fallback ?? '');
    if (isStatic && !unresolved && spec.resource && !resources?.some(asset => asset.name === choice)) {
      fail(expr, `未声明的资源 ${choice}`);
    }
    const menu = this.block(spec.menu, parent, true);
    this.blocks[menu].fields[spec.menuField ?? spec.slot] = [String(choice), null];
    const inputs = this.blocks[parent].inputs;
    if (isStatic) {
      inputs[spec.slot] = [1, menu];
    } else {
      this.input(parent, [spec.slot, 10, ''], expr);
      inputs[spec.slot] = [3, inputs[spec.slot][1], menu];
    }
  }

  methodBlock(method, spec, args, node, parent) {
    if (spec.spriteOnly && this.target.isStage) fail(node, `${method} 只能用于角色`);
    if (spec.primitive) {
      if (args.length !== 1 && args.length !== 2) fail(node, `${method} 需要名称和可选的 ID`);
      return [spec.primitive, ...this.variable(args[0], args[1], spec.table)];
    }
    const extra = spec.args.some(arg => ['binding', 'menu'].includes(arg.kind));
    if (args.length !== spec.args.length && !(extra && args.length === spec.args.length + 1)) {
      fail(node, `${method} 的参数数量不正确`);
    }
    const key = this.block(spec.opcode, parent);
    const block = this.blocks[key];
    const optional = args[spec.args.length];
    const menus = spec.args.filter(arg => arg.kind === 'menu');
    const overrides = menus.length > 1 ? menuOverrides(optional, menus.map(arg => arg.slot)) : null;
    spec.args.forEach((arg, i) => {
      const expr = args[i];
      switch (arg.kind) {
        case 'field': block.fields[arg.slot] = [menuChoice(expr, spec.extension), null]; break;
        case 'binding': block.fields[arg.slot] = this.variable(expr, optional, arg.table); break;
        case 'menu': this.menuInput(key, arg, expr, overrides ? overrides.get(arg.slot) : optional, spec.extension); break;
        case 'value': this.input(key, [arg.slot, arg.type, arg.fallback], expr); break;
        case 'boolean': {
          const child = this.condition(expr, key);
          if (child !== null) block.inputs[arg.slot] = [2, child];
          break;
        }
      }
    });
    return key;
  }

  methodReporter(node, parent, booleanOnly = false) {
    let method, args;
    if (node.type === 'CallExpression') {
      method = this.moduleCall(node);
      args = node.arguments;
    } else if (node.type === 'BinaryExpression' || node.type === 'LogicalExpression') {
      method = EXPRESSION_OPERATORS.get(node.operator);
      args = [node.left, node.right];
    } else if (node.type === 'UnaryExpression' && node.operator === '!') {
      method = 'operator.not';
      args = [node.argument];
    }
    if (method === 'workspace.parameter') {
      count(node, args, 2);
      const label = stringLiteral(args[0]);
      const type = stringLiteral(args[1]);
      if (!['string/number', 'boolean'].includes(type) || (booleanOnly && type !== 'boolean')) {
        fail(node, '游离形参需要有效的参数类型');
      }
      return this.parameter({label, slot: type === 'boolean' ? 'b' : 's'}, parent);
    }
    const spec = BLOCK_METHODS[method];
    if (!spec || spec.result === 'statement' || (booleanOnly && spec.result !== 'boolean')) return undefined;
    return this.methodBlock(method, spec, args, node, parent);
  }

  parameter(param, parent, shadow = false) {
    const opcode = param.slot === 'b' ? 'argument_reporter_boolean' : 'argument_reporter_string_number';
    const key = this.block(opcode, parent, shadow);
    this.blocks[key].fields.VALUE = [param.label, null];
    return key;
  }

  condition(node, parent) {
    if (this.namedReporter(node)) return this.reference(node.name, 'boolean');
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
    const reporter = this.methodReporter(node, parent, true);
    if (reporter !== undefined) return reporter;
    fail(node, '条件需要布尔积木、布尔形参或布尔字面量');
  }

  falseReporter(parent) {
    const id = this.block('operator_gt', parent);
    this.blocks[id].inputs = { OPERAND1: [1, [10, '0']], OPERAND2: [1, [10, '1']] };
    return id;
  }

  input(parent, [slot, primitive, fallback], expr) {
    const inputs = this.blocks[parent].inputs;
    const method = expr.type === 'CallExpression' && expr.callee.type === 'MemberExpression' && this.moduleCall(expr);
    if (method === 'workspace.noShadow') {
      count(expr, expr.arguments, 1);
      inputs[slot] = [2, this.inputValue(parent, primitive, expr.arguments[0])];
      return;
    }
    if (method === 'workspace.shadow') {
      const [kind, value, active] = expr.arguments;
      if (!value || expr.arguments.length > 3) fail(expr, 'shadow 需要类型、字面量和可选的覆盖值');
      const shadow = primitiveShadow(kind, value);
      inputs[slot] = active ? [3, this.inputValue(parent, primitive, active), shadow] : [1, shadow];
      return;
    }
    if (method === 'workspace.menu') {
      const [kind, value, shadow] = expr.arguments;
      if (!value || expr.arguments.length > 3) fail(expr, '菜单需要类型、值和可选的下拉框默认值');
      const name = stringLiteral(kind);
      if (!Object.hasOwn(workspaceMenuKinds, name)) fail(kind, '未知的工作区菜单 ' + name);
      const menu = workspaceMenuKinds[name];
      this.menuInput(parent, {slot, menu: menu.opcode, menuField: menu.slot, fallback: menu.fallback}, value, shadow, true);
      return;
    }
    const value = this.inputValue(parent, primitive, expr);
    if (value === null) fail(expr, '空输入请显式使用 workspace.noShadow(null)');
    inputs[slot] = Array.isArray(value) && value.length === 2 ? [1, value] : [3, value, [primitive, fallback]];
  }

  inputValue(parent, primitive, expr) {
    if (this.namedReporter(expr)) return this.reference(expr.name, 'value');
    if (expr.type === 'Literal' && expr.value === null) return null;
    if (expr.type === 'Literal' && (typeof expr.value === 'string' || Number.isFinite(expr.value)) ||
        expr.type === 'UnaryExpression' && ['-', '+'].includes(expr.operator) && Number.isFinite(expr.argument.value)) {
      return [primitive, String(readLiteral(expr))];
    }
    if (expr.type === 'CallExpression' && expr.callee.type === 'MemberExpression' && this.moduleCall(expr) === 'workspace.shadow') {
      count(expr, expr.arguments, 2);
      return primitiveShadow(...expr.arguments);
    }
    return this.valueReporter(expr, parent);
  }

  valueReporter(expr, parent) {
    let reporter = this.methodReporter(expr, parent);
    if (reporter !== undefined) return reporter;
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
    return reporter;
  }

  callProcedure(expr, proc, parent, values = expr.arguments) {
    count(expr, values, proc.parameters.length);
    const key = this.block('procedures_call', parent);
    const call = this.blocks[key];
    call.mutation = mutation(proc);
    proc.parameters.forEach((param, i) => {
      const arg = values[i];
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

  callBySignature(expr, parent) {
    const args = expr.arguments;
    count(expr, args, 3);
    const code = stringLiteral(args[0]);
    const slots = procedureSlots(code);
    const options = readLiteral(args[2]);
    if (!code.trim() || !options || (options.warp !== undefined && typeof options.warp !== 'boolean')
        || !validParameterIds(options.ids, slots.length)
        || Object.keys(options).some(k => !['ids', 'warp'].includes(k))) {
      fail(expr, 'control.callProcedure 需要原始积木签名、参数 ID 和 warp 布尔值');
    }
    if (args[1].type !== 'ArrayExpression' || args[1].elements.some(item => !item)) {
      fail(args[1], '请按积木参数的顺序传入数组');
    }
    const parameters = slots.map((slot, i) => ({slot, id: options.ids[i], default: slot === 'b' ? 'false' : ''}));
    return this.callProcedure(expr, {code, warp: options.warp ?? false, parameters}, parent, args[1].elements);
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
    if (method === 'control.callProcedure') return this.callBySignature(expr, parent);
    const extended = BLOCK_METHODS[method];
    if (extended?.result === 'statement') return this.methodBlock(method, extended, args, expr, parent);
    const spec = COMMANDS[method];
    if (spec?.spriteOnly && this.target.isStage) fail(expr, `${method} 只能用于角色`);
    if (Object.hasOwn(COMMANDS, method)) {
      count(expr, args, spec.inputs.length);
      const key = this.block(spec.opcode, parent);
      spec.inputs.forEach((slot, index) => this.input(key, slot, args[index]));
      return key;
    }
    if (method === 'events.broadcast' || method === 'events.broadcastAndWait') {
      if (args.length !== 1 && args.length !== 2) fail(expr, '广播需要消息名或取值表达式，以及可选的菜单默认值');
      const key = this.block(method === 'events.broadcast' ? 'event_broadcast' : 'event_broadcastandwait', parent);
      const inputs = this.blocks[key].inputs;
      const selection = args[0].type === 'ObjectExpression' || (args[0].type === 'Literal' && typeof args[0].value === 'string');
      if (args.length === 1 && selection) {
        inputs.BROADCAST_INPUT = [1, [11, ...this.broadcast(readLiteral(args[0]), args[0])]];
      } else {
        const fallback = args[1] ? readLiteral(args[1]) : (Object.values(this.stage.broadcasts ?? {})[0] ?? 'message1');
        this.input(key, ['BROADCAST_INPUT', 10, ''], args[0]);
        inputs.BROADCAST_INPUT = [3, inputs.BROADCAST_INPUT[1], [11, ...this.broadcast(fallback, args[1] ?? args[0])]];
      }
      return key;
    }
    if (method === 'control.createCloneOf') {
      if (args.length !== 1 && args.length !== 2) fail(expr, 'control.createCloneOf 接收克隆目标和可选的菜单默认值');
      const key = this.block('control_create_clone_of', parent);
      this.menuInput(key, cloneMenu, args[0], args[1]);
      return key;
    }
    if (method === 'control.deleteThisClone') {
      if (this.target.isStage) fail(expr, '舞台不能删除克隆体');
      count(expr, args, 0);
      return this.block('control_delete_this_clone', parent);
    }
    if (method === 'control.stop') {
      count(expr, args, 1);
      const option = stringLiteral(args[0]);
      if (!stopOptions.has(option)) fail(args[0], '未知的停止选项 ' + option);
      const key = this.block('control_stop', parent);
      this.blocks[key].fields.STOP_OPTION = [option, null];
      this.blocks[key].mutation = {tagName: 'mutation', children: [], hasnext: String(option === 'other scripts in sprite')};
      return key;
    }
    const branch = branchControls[method];
    if (branch) {
      count(expr, args, Number(!!branch.condition) + Number(!!branch.body));
      const key = this.block(branch.opcode, parent);
      if (branch.condition) {
        const condition = this.condition(args[0], key);
        if (condition !== null) this.blocks[key].inputs.CONDITION = [2, condition];
      }
      if (branch.body) this.substack(key, 'SUBSTACK', callback(args.at(-1), 0));
      return key;
    }
    if (method === 'control.forEach') {
      if (args.length !== 3 && args.length !== 4) fail(expr, 'control.forEach 需要变量名、循环上限、回调和可选的变量 ID');
      const key = this.block('control_for_each', parent);
      this.blocks[key].fields.VARIABLE = this.variable(args[0], args[3]);
      this.input(key, ['VALUE', 10, '10'], args[1]);
      this.substack(key, 'SUBSTACK', callback(args[2], 0));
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
      if (!proc.compact && !proc.omittedInputs.has(param.id)) {
        this.blocks[proto].inputs[param.id] = [1, this.parameter(param, proto, true)];
      }
    }
    for (const [slot, name] of Object.entries(proc.detachedInputs)) {
      if (proc.parameters.some(param => param.id === slot)) fail(this.script.body, 'Detached socket is an active procedure input');
      this.blocks[proto].inputs[slot] = [3, null, this.reference(name, 'parameterShadow')];
    }
    return root;
  }

  broadcast(name, node) {
    if (name && typeof name === 'object' && Object.keys(name).length === 2 &&
        typeof name.name === 'string' && typeof name.id === 'string') return [name.name, name.id];
    if (typeof name !== 'string' || !name) fail(node, '广播需要非空消息名或 {name, id}');
    const registry = this.stage.broadcasts ??= {};
    const existing = findBroadcastId(registry, name);
    if (existing !== undefined) return [name, existing];
    let id = 'broadcast_' + idNamespace(name);
    while (Object.hasOwn(registry, id)) id += '~';
    registry[id] = name;
    return [name, id];
  }

  event() {
    const { args, body, kind } = this.script;
    callback(body, 0);
    if (kind === 'whenGreaterThan') {
      count(body, args, 2);
      const root = this.block('event_whengreaterthan', null);
      this.blocks[root].fields.WHENGREATERTHANMENU = [stringLiteral(args[0]), null];
      this.input(root, ['VALUE', 4, '10'], args[1]);
      return root;
    }
    if (kind === 'whenTouching') {
      const root = this.block('event_whentouchingobject', null);
      this.menuInput(root, touchingEventMenu, args[0], args[1]);
      return root;
    }
    if (kind === 'when') {
      const trigger = args[0];
      const method = this.moduleCall(trigger);
      const spec = EXTENSION_HATS[method];
      if (!spec) fail(trigger, '需要扩展事件积木');
      return this.methodBlock(method, spec, trigger.arguments, trigger, null);
    }
    if (kind === 'whenFlagClicked' || kind === 'whenClicked') {
      count(body, args, 0);
      if (kind === 'whenFlagClicked') return this.block('event_whenflagclicked', null);
      return this.block(this.target.isStage ? 'event_whenstageclicked' : 'event_whenthisspriteclicked', null);
    }
    if (kind === 'whenBroadcastReceived') {
      count(body, args, 1);
      const root = this.block('event_whenbroadcastreceived', null);
      this.blocks[root].fields.BROADCAST_OPTION = this.broadcast(readLiteral(args[0]), args[0]);
      return root;
    }
    if (kind === 'whenCloneStarts') {
      count(body, args, 0);
      if (this.target.isStage) fail(body, '舞台不能接收克隆启动事件');
      return this.block('control_start_as_clone', null);
    }
    if (kind === 'whenKeyPressed') {
      count(body, args, 1);
      const name = stringLiteral(args[0]);
      if (!isScratchKey(name)) fail(args[0], `无效的按键 ${name}`);
      const key = KEYS.has(name.toLowerCase()) ? name.toLowerCase() : name;
      const root = this.block('event_whenkeypressed', null);
      this.blocks[root].fields.KEY_OPTION = [key, null];
      return root;
    }
    if (kind === 'whenBackdropSwitches') {
      count(body, args, 1);
      const name = stringLiteral(args[0]);
      const root = this.block('event_whenbackdropswitchesto', null);
      this.blocks[root].fields.BACKDROP = [name, null];
      return root;
    }
    fail(body, `未支持的事件 ${kind}`);
  }

  workspaceRoot() {
    const {body, kind, options} = this.script;
    let root;
    if (kind === 'stack') {
      root = this.sequence(callback(body, 0), null);
      if (root === null) fail(body, '游离积木串至少需要一个积木');
    } else {
      const expr = body.body;
      if (expr.type === 'CallExpression' && this.moduleCall(expr) === 'workspace.menu') {
        count(expr, expr.arguments, 2);
        const menuKind = stringLiteral(expr.arguments[0]);
        if (!Object.hasOwn(workspaceMenuKinds, menuKind)) fail(expr, '未知的工作区菜单 ' + menuKind);
        const {opcode, slot} = workspaceMenuKinds[menuKind];
        root = this.block(opcode, null, true);
        this.blocks[root].fields[slot] = [stringLiteral(expr.arguments[1]), null];
      } else {
        const reporter = this.valueReporter(expr, null);
        if (Array.isArray(reporter)) {
          if (options.shadow) fail(body, '独立变量或列表没有 shadow 字段');
          root = this.prefix + ++this.serial;
          this.blocks[root] = options.x === undefined ? reporter : [...reporter, options.x, options.y];
          return root;
        }
        root = reporter;
      }
      if (options.shadow !== undefined) this.blocks[root].shadow = options.shadow;
    }
    Object.assign(this.blocks[root], {x: options.x ?? 48 + this.index * 360, y: options.y ?? 48});
    return root;
  }

  build() {
    if (this.script.kind === 'stack' || this.script.kind === 'reporter') {
      return { root: this.workspaceRoot(), blocks: this.blocks, workspace: true };
    }
    const root = this.script.kind === 'procedure'
      ? this.definition(this.procedures.get(this.script.name))
      : this.event();
    Object.assign(this.blocks[root], { x: 48 + this.index * 360, y: 48 });
    this.blocks[root].next = this.sequence(this.script.body.body.body, root);
    return { root, blocks: this.blocks };
  }
}

export function compileBlocks(scripts, context, onScriptError) {
  function report(script, error) {
    if (!onScriptError) throw error;
    onScriptError(script.key, error);
  }
  const procedures = new Map();
  const signatures = new Set();
  const invalid = new Set();
  for (const script of scripts) {
    if (script.kind !== 'procedure') continue;
    try {
      const spec = procedureSpec(script, context.alias);
      if (procedures.has(script.name) || signatures.has(spec.code)) fail(script.body, '同一角色中的自定义积木重名');
      procedures.set(script.name, spec);
      signatures.add(spec.code);
    } catch (error) {
      report(script, error);
      invalid.add(script.key);
    }
  }
  const stacks = new Map();
  const reporters = new Map();
  for (const script of scripts) {
    if (script.kind !== 'reporter' || !script.name) continue;
    const callee = script.body.body.callee;
    const menu = callee?.type === 'MemberExpression' && !callee.computed &&
      context.imports.get(callee.object.name) === 'workspace' && callee.property.name === 'menu';
    reporters.set(script.name, {key: script.key, menu});
  }
  scripts.forEach((script, index) => {
    if (invalid.has(script.key)) return;
    try {
      if (stacks.has(script.key)) fail(script.body, '脚本标识重复');
      const builder = new StackBuilder(script, {...context, reporters}, procedures, index);
      stacks.set(script.key, {...builder.build(), references: builder.references});
    } catch (error) {
      report(script, error);
    }
  });
  validateReferences(stacks, (key, message) => {
    if (!onScriptError) throw new Error(message);
    onScriptError(key, new Error(message));
  });
  return { stacks };
}
