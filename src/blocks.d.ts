export type Scalar = string | number | boolean;
interface Costume { name: string; file: string; center: [number, number]; bitmapResolution?: 1 | 2 }
interface Sound { name: string; file: string }
interface Common { name?: string; current?: string; sounds?: Sound[]; variables?: Record<string, string | number>; volume?: number }
interface Native { native: Record<string, unknown> }
interface Target {
  whenFlagClicked(body: () => void): void;
  whenClicked(body: () => void): void;
  whenKeyPressed(key: string, body: () => void): void;
  whenBackdropSwitches(name: string, body: () => void): void;
  procedure<T extends any[]>(label: string, body: (...args: T) => void, options?: {warp?: boolean; labels?: string[]; ids?: string[]; defaults?: Scalar[]; compact?: boolean}): (...args: T) => void;
}
export function Project(config: {source: string}): void;
export function Stage(config?: (Common & {backdrops?: Costume[]}) | Native): Target;
export function Sprite(config: (Common & {name: string; costumes: Costume[]; x?: number; y?: number; size?: number; direction?: number; rotationStyle?: string; visible?: boolean; draggable?: boolean}) | Native): Target;
export const motion: {
  move(steps: Scalar): void; goTo(x: Scalar, y: Scalar): void; turnRight(degrees: Scalar): void;
  turnLeft(degrees: Scalar): void; changeX(delta: Scalar): void; changeY(delta: Scalar): void; xPosition(): number;
};
export const looks: {
  say(message: Scalar): void; show(): void; hide(): void; nextCostume(): void;
  switchCostume(name: string): void; switchBackdrop(name: string): void;
};
export const control: {wait(seconds: Scalar): void; repeat(count: Scalar, body: () => void): void};
export const sound: {play(name: string): void; playUntilDone(name: string): void};
export const data: {get(name: string, id?: string): Scalar; set(name: string, value: Scalar, id?: string): void};
