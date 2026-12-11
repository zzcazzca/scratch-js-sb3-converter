export function procedureSlots(code) {
  return [...code.matchAll(/(?<!\\)%([snb])/g)].map(match => match[1]);
}

export function validParameterIds(ids, count) {
  return Array.isArray(ids) && ids.length === count && new Set(ids).size === count
    && ids.every(id => typeof id === 'string' && id.length > 0);
}

// Some Scratch projects still link to a parameter dragged out of a prototype.
// The shadow is now a separate workspace block, outside the procedure body.
export function detachedParameter(row, blocks) {
  if (!Array.isArray(row) || row.length !== 3 || row[0] !== 3 || row[1] !== null) return false;
  const old = typeof row[2] === 'string' && blocks[row[2]];
  return old?.topLevel === true && old.parent === null && old.shadow === true
    && ['argument_reporter_boolean', 'argument_reporter_string_number'].includes(old.opcode);
}
