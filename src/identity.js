import { isDeepStrictEqual } from 'node:util';

// Ignore the in-memory prototype of JSON dictionaries.
export function equalJson(a, b) {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  return isDeepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
}

function edges(block) {
  const result = new Map();
  if (typeof block.next === 'string') result.set('next', block.next);
  for (const [name, input] of Object.entries(block.inputs ?? {})) {
    for (let i = 1; i < input.length; i++) {
      if (typeof input[i] === 'string') result.set(JSON.stringify([name, i]), input[i]);
    }
  }
  return result;
}

function rebind(block, ids) {
  const node = structuredClone(block);
  const link = id => id == null ? id : ids.get(id);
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
  const visited = new Set();
  const pending = [[stack.root, root]];
  while (pending.length) {
    const [id, old] = pending.pop();
    const current = stack.blocks[id], source = original[old];
    if (ids.has(id) || visited.has(old) || !source || current.opcode !== source.opcode) throw new Error('Incompatible block shape');
    ids.set(id, old);
    visited.add(old);
    const sourceEdges = edges(source), currentEdges = edges(current);
    if (sourceEdges.size !== currentEdges.size) throw new Error('Different socket count');
    for (const [slot, child] of currentEdges) {
      if (!sourceEdges.has(slot)) throw new Error('Different connections at ' + slot);
      pending.push([child, sourceEdges.get(slot)]);
    }
  }
  const nodes = [];
  for (const [id, old] of ids) {
    const current = rebind(stack.blocks[id], ids), source = original[old];
    const entry = { id, original: old, opcode: current.opcode };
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

export function restoreStacks(stacks, info = {}) {
  const raw = info.raw ?? {};
  const originalPlans = new Map((info.scripts ?? []).map(p => [p.key, p.identity]));
  const reserved = new Set(Object.keys(raw));
  for (const plan of originalPlans.values()) for (const item of plan.nodes) {
    if (reserved.has(item.original)) throw new Error('Duplicate original block ID');
    reserved.add(item.original);
  }
  const result = new Map(Object.entries(raw));
  for (const [key, stack] of stacks) {
    const plan = originalPlans.get(key);
    const bindings = new Map(plan?.nodes.map(node => [node.id, node]));
    const ids = new Map();
    for (const [id, block] of Object.entries(stack.blocks)) {
      const node = bindings.get(id);
      let assigned = id;
      if (node?.opcode === block.opcode) {
        assigned = node.original;
      } else {
        while (reserved.has(assigned)) assigned += '~';
      }
      reserved.add(assigned);
      ids.set(id, assigned);
    }
    for (const [id, block] of Object.entries(stack.blocks)) {
      const rebound = rebind(block, ids);
      if (id === stack.root && plan) {
        for (const axis of ['x', 'y']) {
          if (Object.hasOwn(plan.position, axis)) rebound[axis] = plan.position[axis];
          else delete rebound[axis];
        }
      }
      const node = bindings.get(id);
      if (node?.opcode === block.opcode) {
        for (const [prop, hasBefore, before, hasAfter, after] of node.patches ?? []) {
          if (Object.hasOwn(rebound, prop) !== hasBefore || (hasBefore && !equalJson(rebound[prop], before))) continue;
          if (hasAfter) Object.defineProperty(rebound, prop, {value: after, writable: true, enumerable: true, configurable: true});
          else delete rebound[prop];
        }
      }
      result.set(ids.get(id), rebound);
    }
  }
  const ordered = new Map();
  for (const id of info.order ?? []) if (result.has(id)) ordered.set(id, result.get(id));
  for (const [id, value] of result) ordered.set(id, value);
  return Object.fromEntries(ordered);
}
