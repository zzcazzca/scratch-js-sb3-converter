import {BLOCK_METHODS} from './block-spec.js';

const booleanReporters = new Set(['argument_reporter_boolean', 'operator_gt',
  ...Object.values(BLOCK_METHODS).filter(spec => spec.result === 'boolean').map(spec => spec.opcode)]);

function accepts(block, expected) {
  if (expected === 'value') return true;
  if (expected === 'boolean') return booleanReporters.has(block.opcode);
  if (expected === 'parameterShadow') {
    return block.shadow && ['argument_reporter_boolean', 'argument_reporter_string_number'].includes(block.opcode);
  }
  return block.shadow && block.opcode === expected;
}

// Reporter declarations may come after their users. Validate their socket types
// and reject recursive value graphs before assembling the Scratch project.
export function validateReferences(stacks, fail) {
  const required = new Map(), users = new Map(), ready = [];
  for (const [key, stack] of stacks) {
    const dependencies = new Set();
    for (const {key: target, expected} of stack.references.values()) {
      const other = stacks.get(target);
      if (!other || !accepts(other.blocks[other.root], expected)) {
        fail(key, 'Missing or incompatible workspace reporter for ' + expected + ': ' + target);
        continue;
      }
      dependencies.add(target);
    }
    for (const target of dependencies) {
      if (!users.has(target)) users.set(target, []);
      users.get(target).push(key);
    }
    if (dependencies.size) required.set(key, dependencies.size);
    else ready.push(key);
  }
  while (ready.length) {
    for (const user of users.get(ready.pop()) ?? []) {
      const remaining = required.get(user) - 1;
      if (remaining) required.set(user, remaining);
      else { required.delete(user); ready.push(user); }
    }
  }
  for (const key of required.keys()) fail(key, 'Cyclic workspace reporter reference');
}
