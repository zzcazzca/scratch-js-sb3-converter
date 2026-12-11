import type {ScratchHat} from './extension-methods.js';
export * from './extension-methods.js';
import type {MotionMethods, LooksMethods, SoundMethods, DataMethods, OperatorMethods, SensingMethods} from './block-methods.js';

export type Scalar = string | number | boolean;
declare const workspaceBlock: unique symbol;
export type WorkspaceReporter<T extends Scalar = Scalar> = T & {readonly [workspaceBlock]: true};
type BroadcastRef = {name: string; id: string};
type Position = {x: number; y: number} | {x?: never; y?: never};
type WorkspaceMenu = 'costume' | 'backdrop' | 'sound' | 'key' | 'target' | 'glideTarget' | 'distanceTarget' | 'directionTarget' | 'touching' | 'object' | 'clone'
  | 'listIndexAll' | 'listIndexRandom' | 'eventTouching' | 'beats' | 'soundEffect' | 'note' | 'matrix'
  | `boost_menu_${'MOTOR_ID' | 'MOTOR_REPORTER_ID' | 'MOTOR_DIRECTION' | 'TILT_DIRECTION' | 'TILT_DIRECTION_ANY' | 'COLOR'}`
  | `ev3_menu_${'motorPorts' | 'sensorPorts'}` | `faceSensing_menu_${'PART' | 'TILT'}`
  | `gdxfor_menu_${'pushPullOptions' | 'gestureOptions' | 'axisOptions' | 'tiltOptions' | 'tiltAnyOptions'}`
  | `makeymakey_menu_${'KEY' | 'SEQUENCE'}`
  | `microbit_menu_${'buttons' | 'gestures' | 'pinState' | 'tiltDirection' | 'tiltDirectionAny' | 'touchPins'}`
  | `music_menu_${'DRUM' | 'INSTRUMENT'}` | 'pen_menu_colorParam' | `text2speech_menu_${'voices' | 'languages'}`
  | 'translate_menu_languages' | `videoSensing_menu_${'ATTRIBUTE' | 'SUBJECT' | 'VIDEO_STATE'}`
  | `wedo2_menu_${'MOTOR_ID' | 'MOTOR_DIRECTION' | 'TILT_DIRECTION' | 'TILT_DIRECTION_ANY' | 'OP'}`;
interface Costume { name: string; file: string; center: [number, number]; bitmapResolution?: 1 | 2 }
interface Sound { name: string; file: string }
interface Common { name?: string; current?: string; sounds?: Sound[]; variables?: Record<string, string | number>; lists?: Record<string, Scalar[]>; volume?: number }
interface Native { native: Record<string, unknown> }
interface Target {
  block(id: string, opcode: string, properties: Record<string, unknown>): void;
  block(id: string, primitive: unknown[]): void;
  stack(body: () => void, position?: Position): void;
  reporter<T extends Scalar>(read: () => T, options?: Position & {shadow?: boolean}): WorkspaceReporter<T>;
  when(trigger: ScratchHat, body: () => void): void;
  whenFlagClicked(body: () => void): void;
  whenClicked(body: () => void): void;
  whenGreaterThan(sensor: string, threshold: Scalar, body: () => void): void;
  whenTouching(target: Scalar, body: () => void): void;
  whenTouching(target: Scalar, coveredMenu: string, body: () => void): void;
  whenKeyPressed(key: string, body: () => void): void;
  whenBroadcastReceived(message: string | BroadcastRef, body: () => void): void;
  whenCloneStarts(body: () => void): void;
  whenBackdropSwitches(name: string, body: () => void): void;
  procedure<T extends any[]>(label: string, body: (...args: T) => void, options?: {warp?: boolean; labels?: string[]; ids?: string[]; defaults?: Scalar[]; compact?: boolean; omittedInputs?: string[]; detachedInputs?: Record<string, WorkspaceReporter>}): (...args: T) => void;
}
export function Project(config: {source: string}): void;
export function Stage(config?: (Common & {backdrops?: Costume[]}) | Native): Target;
export function Sprite(config: (Common & {name: string; costumes: Costume[]; x?: number; y?: number; size?: number; direction?: number; rotationStyle?: string; visible?: boolean; draggable?: boolean}) | Native): Target;
export const motion: MotionMethods & {
  move(steps: Scalar): void; goTo(x: Scalar, y: Scalar): void; turnRight(degrees: Scalar): void;
  turnLeft(degrees: Scalar): void; changeX(delta: Scalar): void; changeY(delta: Scalar): void; xPosition(): number;
};
export const looks: LooksMethods & {
  say(message: Scalar): void; show(): void; hide(): void; nextCostume(): void;
};
export const control: {
  wait(seconds: Scalar): void;
  repeat(count: Scalar, body: () => void): void;
  while(condition: boolean, body: () => void): void;
  forEach(variable: string, limit: Scalar, body: () => void, id?: string): void;
  allAtOnce(body: () => void): void;
  getCounter(): number;
  incrementCounter(): void;
  clearCounter(): void;
  forever(body: () => void): void;
  repeatUntil(condition: boolean, body: () => void): void;
  waitUntil(condition: boolean): void;
  stop(option: 'all' | 'this script' | 'other scripts in sprite'): void;
  createCloneOf(name: Scalar, coveredMenu?: string): void;
  deleteThisClone(): void;
  callProcedure(label: string, args: (Scalar | null)[], options: {ids: string[]; warp?: boolean}): void;
};
export const events: {
  broadcast(message: Scalar | BroadcastRef, coveredMenu?: string | BroadcastRef): void;
  broadcastAndWait(message: Scalar | BroadcastRef, coveredMenu?: string | BroadcastRef): void;
};
export const sound: SoundMethods;
export const data: DataMethods & {get(name: string, id?: string): Scalar; set(name: string, value: Scalar, id?: string): void};
export const operator: OperatorMethods;
export const sensing: SensingMethods;
export const workspace: {
  shadow(kind: 'number' | 'positiveNumber' | 'wholeNumber' | 'integer' | 'angle' | 'color' | 'text', literal: string | number, active?: Scalar | null): Scalar;
  noShadow(value: Scalar | null): Scalar;
  menu(kind: WorkspaceMenu, value: Scalar, coveredChoice?: string): string;
  parameter(label: string, type: 'string/number'): string | number;
  parameter(label: string, type: 'boolean'): boolean;
};
