import { isDeepStrictEqual } from 'node:util';

// Ignore the in-memory prototype of JSON dictionaries.
export function equalJson(a, b) {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  return isDeepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
}

export function blockEdges(block) {
  const result = new Map();
  if (typeof block.next === 'string') result.set('next', block.next);
  for (const [name, input] of Object.entries(block.inputs ?? {})) {
    if (!Array.isArray(input)) continue;
    for (let i = 1; i < input.length; i++) {
      if (typeof input[i] === 'string') result.set(JSON.stringify([name, i]), input[i]);
    }
  }
  return result;
}

// Scratch serializes standalone variables and lists as tuples, with optional
// workspace coordinates after the binding ID. They have no graph edges.
function kindOf(block) {
  return Array.isArray(block) ? block[0] : block.opcode;
}

function rebind(block, ids, external) {
  const node = structuredClone(block);
  if (Array.isArray(node)) return node;
  const link = id => id == null ? id : ids.get(id) ?? external?.get(id);
  node.parent = link(node.parent);
  node.next = link(node.next);
  for (const input of Object.values(node.inputs)) {
    for (let i = 1; i < input.length; i++) if (typeof input[i] === 'string') input[i] = link(input[i]);
  }
  return node;
}

// Align by named sockets and sequential links, independent of serialized ID/order.
export function captureIdentity(stack, original, root) {
  const ids = new Map();
  const external = new Map();
  const visited = new Set();
  const pending = [[stack.root, root]];
  while (pending.length) {
    const [id, old] = pending.pop();
    const current = stack.blocks[id], source = original[old];
    if (ids.has(id) || visited.has(old) || !source || kindOf(current) !== kindOf(source)) throw new Error('Incompatible block shape');
    ids.set(id, old);
    visited.add(old);
    const sourceEdges = blockEdges(source), currentEdges = blockEdges(current);
    if (sourceEdges.size !== currentEdges.size) throw new Error('Different socket count');
    for (const [slot, child] of currentEdges) {
      if (!sourceEdges.has(slot)) throw new Error('Different connections at ' + slot);
      const originalChild = sourceEdges.get(slot);
      if (stack.references?.has(child)) {
        if (stack.references.get(child).key !== originalChild) throw new Error('Different cross-group reference at ' + slot);
        external.set(child, originalChild);
      } else pending.push([child, originalChild]);
    }
  }
  const nodes = [];
  for (const [id, old] of ids) {
    const current = rebind(stack.blocks[id], ids, external), source = original[old];
    const entry = { id, original: old, opcode: kindOf(current) };
    if (Array.isArray(current)) {
      if (!equalJson(current, source)) throw new Error('Standalone variable or list binding does not match');
      nodes.push(entry);
      continue;
    }
    // Layout belongs to the original workspace, including when the author
    // reorders event declarations in source.
    if (id === stack.root) {
      for (const axis of ['x', 'y']) {
        if (Object.hasOwn(source, axis)) current[axis] = source[axis];
        else delete current[axis];
      }
    }
    for (const prop of new Set([...Object.keys(current), ...Object.keys(source)])) {
      if (!equalJson(current[prop], source[prop])) {
        (entry.patches ??= []).push([prop, Object.hasOwn(current, prop), current[prop] ?? null,
          Object.hasOwn(source, prop), source[prop] ?? null]);
      }
    }
    nodes.push(entry);
  }
  const position = Object.fromEntries(['x', 'y'].filter(axis => Object.hasOwn(original[root], axis))
    .map(axis => [axis, original[root][axis]]));
  return { nodes, position };
}

// A JS edit to one input must not discard another socket's original shadow.
// Treat each field tuple as one unit so its displayed name and ID stay paired.
function restoreSlots(current, before, after, inputs) {
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const had = Object.hasOwn(before, name);
    if (Object.hasOwn(current, name) === had && equalJson(current[name], before[name])) {
      if (Object.hasOwn(after, name)) Object.defineProperty(current, name,
        {value:structuredClone(after[name]), writable:true, enumerable:true, configurable:true});
      else delete current[name];
    } else if (inputs && current[name]?.[0] === 3 && before[name]?.[0] === 3 && after[name]?.[0] === 3
        && Array.isArray(after[name][2]) && equalJson(current[name][2], before[name][2])) {
      current[name][2] = structuredClone(after[name][2]);
    }
  }
}

// Retain disconnected native blocks while the blocks they refer to still exist.
function pruneDetached(result, plans, stacks) {
  const dependents = new Map(), missing = [];
  for (const [key, plan] of plans) {
    for (const id of plan.detached ?? []) {
      const block = result.get(id);
      if (!block) continue;
      const links = [block.parent, ...blockEdges(block).values()];
      if (!stacks.has(key) || links.some(link => !result.has(link))) missing.push(id);
      for (const link of links) {
        if (!dependents.has(link)) dependents.set(link, []);
        dependents.get(link).push(id);
      }
    }
  }
  while (missing.length) {
    const id = missing.pop();
    if (result.delete(id)) for (const child of dependents.get(id) ?? []) missing.push(child);
  }
}

export function restoreStacks(stacks, info = {}, blockRecords = new Map()) {
  const raw = info.raw ?? {};
  const originalPlans = new Map((info.scripts ?? []).map(p => [p.key, p.identity]));
  const result = new Map(Object.entries(raw));
  for (const [id, block] of blockRecords) {
    if (result.has(id)) throw new Error('Duplicate original block ID: ' + id);
    result.set(id, block);
  }
  const reserved = new Set(result.keys());
  for (const plan of originalPlans.values()) for (const item of plan.nodes) {
    if (reserved.has(item.original)) throw new Error('Duplicate original block ID');
    reserved.add(item.original);
  }
  const assignments = new Map();
  for (const [key, stack] of stacks) {
    const plan = originalPlans.get(key);
    const bindings = new Map(plan?.nodes.map(node => [node.id, node]));
    const ids = new Map();
    for (const [id, block] of Object.entries(stack.blocks)) {
      const node = bindings.get(id);
      let assigned = id;
      if (node?.opcode === kindOf(block)) {
        assigned = node.original;
      } else {
        while (reserved.has(assigned)) assigned += '~';
      }
      reserved.add(assigned);
      ids.set(id, assigned);
    }
    assignments.set(key, {ids, bindings, plan});
  }
  for (const [key, stack] of stacks) {
    const {ids, bindings, plan} = assignments.get(key);
    const external = new Map();
    for (const [token, reference] of stack.references ?? []) {
      const target = stacks.get(reference.key);
      if (!target) throw new Error('Missing workspace reporter: ' + reference.key);
      external.set(token, assignments.get(reference.key).ids.get(target.root));
    }
    for (const [id, block] of Object.entries(stack.blocks)) {
      const rebound = rebind(block, ids, external);
      if (id === stack.root && plan && !stack.workspace && !Array.isArray(rebound)) {
        for (const axis of ['x', 'y']) {
          if (Object.hasOwn(plan.position, axis)) rebound[axis] = plan.position[axis];
          else delete rebound[axis];
        }
      }
      const node = bindings.get(id);
      if (node?.opcode === kindOf(block)) {
        for (const [prop, hasBefore, before, hasAfter, after] of node.patches ?? []) {
          if ((prop === 'inputs' || prop === 'fields') && hasBefore && hasAfter && rebound[prop]) {
            restoreSlots(rebound[prop], before, after, prop === 'inputs');
            continue;
          }
          if (Object.hasOwn(rebound, prop) !== hasBefore || (hasBefore && !equalJson(rebound[prop], before))) continue;
          if (hasAfter) Object.defineProperty(rebound, prop, {value: after, writable: true, enumerable: true, configurable: true});
          else delete rebound[prop];
        }
      }
      result.set(ids.get(id), rebound);
    }
  }
  pruneDetached(result, originalPlans, stacks);
  const ordered = new Map();
  for (const id of info.order ?? []) if (result.has(id)) ordered.set(id, result.get(id));
  for (const [id, value] of result) ordered.set(id, value);
  return Object.fromEntries(ordered);
}
