import type {Scalar} from './blocks.js';

export interface MotionMethods {
  glideTo(seconds: Scalar, x: Scalar, y: Scalar): void;
  glideToTarget(seconds: Scalar, target: Scalar, shadowChoice?: string): void;
  bounceOnEdge(): void;
  scrollRight(distance: Scalar): void;
  scrollUp(distance: Scalar): void;
  alignScene(alignment: string): void;
  xScroll(): Scalar;
  yScroll(): Scalar;
  setX(x: Scalar): void;
  setY(y: Scalar): void;
  goToTarget(target: Scalar, shadowChoice?: string): void;
  pointTowards(target: Scalar, shadowChoice?: string): void;
  pointInDirection(degrees: Scalar): void;
  setRotationStyle(style: string): void;
  yPosition(): number;
  direction(): number;
}

export interface LooksMethods {
  sayFor(message: Scalar, seconds: Scalar): void;
  thinkFor(message: Scalar, seconds: Scalar): void;
  nextBackdrop(): void;
  switchBackdropAndWait(backdrop: Scalar, shadowChoice?: string | null): void;
  backdrop(numberOrName: string): Scalar;
  hideAllSprites(): void;
  changeStretch(delta: Scalar): void;
  setStretch(stretch: Scalar): void;
  think(message: Scalar): void;
  switchCostume(costume: Scalar, shadowChoice?: string | null): void;
  switchBackdrop(backdrop: Scalar, shadowChoice?: string | null): void;
  setEffect(effect: string, amount: Scalar): void;
  changeEffect(effect: string, delta: Scalar): void;
  clearEffects(): void;
  setSize(size: Scalar): void;
  changeSize(delta: Scalar): void;
  goToLayer(layer: string): void;
  moveLayers(direction: string, count: Scalar): void;
  costume(numberOrName: string): Scalar;
  size(): number;
}

export interface SoundMethods {
  setEffect(effect: string, value: Scalar): void;
  changeEffect(effect: string, delta: Scalar): void;
  clearEffects(): void;
  beatsMenu(beats: string): Scalar;
  effectsMenu(effect: string): string;
  play(sound: Scalar, shadowChoice?: string | null): void;
  playUntilDone(sound: Scalar, shadowChoice?: string | null): void;
  stopAll(): void;
  changeVolume(delta: Scalar): void;
  setVolume(volume: Scalar): void;
  volume(): number;
}

export interface DataMethods {
  showVariable(variable: string, id?: string): void;
  hideVariable(variable: string, id?: string): void;
  change(variable: string, delta: Scalar, id?: string): void;
  listContents(list: string, id?: string): string;
  addToList(list: string, item: Scalar, id?: string): void;
  insertAtList(list: string, index: Scalar, item: Scalar, id?: string): void;
  replaceItemOfList(list: string, index: Scalar, item: Scalar, id?: string): void;
  deleteOfList(list: string, index: Scalar, id?: string): void;
  deleteAllOfList(list: string, id?: string): void;
  showList(list: string, id?: string): void;
  hideList(list: string, id?: string): void;
  itemOfList(list: string, index: Scalar, id?: string): Scalar;
  itemNumberOfList(list: string, item: Scalar, id?: string): number;
  lengthOfList(list: string, id?: string): number;
  listContains(list: string, item: Scalar, id?: string): boolean;
}

export interface OperatorMethods {
  subtract(a: Scalar, b: Scalar): number;
  multiply(a: Scalar, b: Scalar): number;
  divide(a: Scalar, b: Scalar): number;
  mod(a: Scalar, b: Scalar): number;
  equals(a: Scalar, b: Scalar): boolean;
  lessThan(a: Scalar, b: Scalar): boolean;
  and(a: boolean, b: boolean): boolean;
  or(a: boolean, b: boolean): boolean;
  not(value: boolean): boolean;
  random(from: Scalar, to: Scalar): number;
  round(value: Scalar): number;
  math(operation: string, value: Scalar): number;
  join(a: Scalar, b: Scalar): string;
  contains(text: Scalar, part: Scalar): boolean;
  length(text: Scalar): number;
  letterOf(index: Scalar, text: Scalar): string;
}

export interface SensingMethods {
  touchingColor(color: Scalar): boolean;
  colorTouchingColor(color: Scalar, otherColor: Scalar): boolean;
  distanceTo(target: Scalar, shadowChoice?: string): number;
  setDragMode(mode: string): void;
  resetTimer(): void;
  current(unit: string): number;
  daysSince2000(): number;
  loudness(): number;
  isLoud(): boolean;
  online(): boolean;
  userId(): Scalar;
  keyPressed(key: Scalar, shadowChoice?: string): boolean;
  touching(target: Scalar, shadowChoice?: string): boolean;
  propertyOf(property: string, target: Scalar, shadowChoice?: string): Scalar;
  mouseDown(): boolean;
  mouseX(): number;
  mouseY(): number;
  askAndWait(question: Scalar): void;
  answer(): string;
  timer(): number;
  username(): string;
}
