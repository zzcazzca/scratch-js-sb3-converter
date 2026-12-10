// These bindings describe Scratch source to editors. The CLI parses the source
// statically, and Scratch runs the resulting project.
function compileOnly() {
  throw new Error('Compile this source with scratch-js-sb3-converter build, then open the .sb3 in Scratch.');
}
export const Project = compileOnly;
export const Stage = compileOnly;
export const Sprite = compileOnly;
function category(names) {
  return Object.freeze(Object.fromEntries(names.map(name => [name, compileOnly])));
}
export const motion = category(['move', 'goTo', 'turnRight', 'turnLeft', 'changeX', 'changeY', 'xPosition']);
export const looks = category(['say', 'show', 'hide', 'switchCostume', 'nextCostume', 'switchBackdrop']);
export const sound = category(['play', 'playUntilDone']);
export const control = category(['wait', 'repeat']);
export const data = category(['get', 'set']);
