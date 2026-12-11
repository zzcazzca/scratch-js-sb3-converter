import type {Scalar} from './blocks.js';

declare const hat: unique symbol;
export interface ScratchHat { readonly [hat]: true }

export const boost: {
  motorOnFor(motorId: Scalar, duration: Scalar, coveredMenu?: string | number): void;
  motorOnForRotation(motorId: Scalar, rotation: Scalar, coveredMenu?: string | number): void;
  motorOn(motorId: Scalar, coveredMenu?: string | number): void;
  motorOff(motorId: Scalar, coveredMenu?: string | number): void;
  setMotorPower(motorId: Scalar, power: Scalar, coveredMenu?: string | number): void;
  setMotorDirection(motorId: Scalar, motorDirection: Scalar, coveredMenus?: {MOTOR_ID?: string | number; MOTOR_DIRECTION?: string | number}): void;
  getMotorPosition(motorReporterId: Scalar, coveredMenu?: string | number): Scalar;
  whenColor(color: Scalar, coveredMenu?: string | number): ScratchHat;
  seeingColor(color: Scalar, coveredMenu?: string | number): boolean;
  whenTilted(tiltDirectionAny: Scalar, coveredMenu?: string | number): ScratchHat;
  getTiltAngle(tiltDirection: Scalar, coveredMenu?: string | number): Scalar;
  setLightHue(hue: Scalar): void;
};

export const ev3: {
  motorTurnClockwise(port: Scalar, time: Scalar, coveredMenu?: string | number): void;
  motorTurnCounterClockwise(port: Scalar, time: Scalar, coveredMenu?: string | number): void;
  motorSetPower(port: Scalar, power: Scalar, coveredMenu?: string | number): void;
  getMotorPosition(port: Scalar, coveredMenu?: string | number): Scalar;
  whenButtonPressed(port: Scalar, coveredMenu?: string | number): ScratchHat;
  whenDistanceLessThan(distance: Scalar): ScratchHat;
  whenBrightnessLessThan(distance: Scalar): ScratchHat;
  buttonPressed(port: Scalar, coveredMenu?: string | number): boolean;
  getDistance(): Scalar;
  getBrightness(): Scalar;
  beep(note: Scalar, time: Scalar, coveredMenu?: string | number): void;
};

export const faceSensing: {
  goToPart(part: string | number): void;
  pointInFaceTiltDirection(): void;
  setSizeToFaceSize(): void;
  whenTilted(direction: string | number): ScratchHat;
  whenSpriteTouchesPart(part: string | number): ScratchHat;
  whenFaceDetected(): ScratchHat;
  faceIsDetected(): boolean;
  faceTilt(): Scalar;
  faceSize(): Scalar;
};

export const gdxfor: {
  whenGesture(gesture: Scalar, coveredMenu?: string | number): ScratchHat;
  whenForcePushedOrPulled(pushPull: Scalar, coveredMenu?: string | number): ScratchHat;
  getForce(): Scalar;
  whenTilted(tilt: Scalar, coveredMenu?: string | number): ScratchHat;
  isTilted(tilt: Scalar, coveredMenu?: string | number): boolean;
  getTilt(tilt: Scalar, coveredMenu?: string | number): Scalar;
  isFreeFalling(): boolean;
  getSpinSpeed(direction: Scalar, coveredMenu?: string | number): Scalar;
  getAcceleration(direction: Scalar, coveredMenu?: string | number): Scalar;
};

export const makeymakey: {
  whenMakeyKeyPressed(key: Scalar, coveredMenu?: string | number): ScratchHat;
  whenCodePressed(sequence: Scalar, coveredMenu?: string | number): ScratchHat;
};

export const microbit: {
  whenButtonPressed(btn: Scalar, coveredMenu?: string | number): ScratchHat;
  isButtonPressed(btn: Scalar, coveredMenu?: string | number): boolean;
  whenGesture(gesture: Scalar, coveredMenu?: string | number): ScratchHat;
  displaySymbol(matrix: Scalar, coveredMenu?: string | number): void;
  displayText(text: Scalar): void;
  displayClear(): void;
  whenTilted(direction: Scalar, coveredMenu?: string | number): ScratchHat;
  isTilted(direction: Scalar, coveredMenu?: string | number): boolean;
  getTiltAngle(direction: Scalar, coveredMenu?: string | number): Scalar;
  whenPinConnected(pin: Scalar, coveredMenu?: string | number): ScratchHat;
};

export const music: {
  playDrumForBeats(drum: Scalar, beats: Scalar, coveredMenu?: string | number): void;
  midiPlayDrumForBeats(drum: Scalar, beats: Scalar, coveredMenu?: string | number): void;
  restForBeats(beats: Scalar): void;
  playNoteForBeats(note: Scalar, beats: Scalar, coveredMenu?: string | number): void;
  setInstrument(instrument: Scalar, coveredMenu?: string | number): void;
  midiSetInstrument(instrument: Scalar): void;
  setTempo(tempo: Scalar): void;
  changeTempo(tempo: Scalar): void;
  getTempo(): Scalar;
};

export const pen: {
  clear(): void;
  stamp(): void;
  penDown(): void;
  penUp(): void;
  setPenColorToColor(color: Scalar): void;
  changePenColorParamBy(colorParam: Scalar, value: Scalar, coveredMenu?: string | number): void;
  setPenColorParamTo(colorParam: Scalar, value: Scalar, coveredMenu?: string | number): void;
  changePenSizeBy(size: Scalar): void;
  setPenSizeTo(size: Scalar): void;
  setPenShadeToNumber(shade: Scalar): void;
  changePenShadeBy(shade: Scalar): void;
  setPenHueToNumber(hue: Scalar): void;
  changePenHueBy(hue: Scalar): void;
};

export const text2speech: {
  speakAndWait(words: Scalar): void;
  setVoice(voice: Scalar, coveredMenu?: string | number): void;
  setLanguage(language: Scalar, coveredMenu?: string | number): void;
};

export const translate: {
  getTranslate(words: Scalar, language: Scalar, coveredMenu?: string | number): Scalar;
  getViewerLanguage(): Scalar;
};

export const videoSensing: {
  whenMotionGreaterThan(reference: Scalar): ScratchHat;
  videoOn(attribute: Scalar, subject: Scalar, coveredMenus?: {ATTRIBUTE?: string | number; SUBJECT?: string | number}): Scalar;
  videoToggle(videoState: Scalar, coveredMenu?: string | number): void;
  setVideoTransparency(transparency: Scalar): void;
};

export const wedo2: {
  motorOnFor(motorId: Scalar, duration: Scalar, coveredMenu?: string | number): void;
  motorOn(motorId: Scalar, coveredMenu?: string | number): void;
  motorOff(motorId: Scalar, coveredMenu?: string | number): void;
  startMotorPower(motorId: Scalar, power: Scalar, coveredMenu?: string | number): void;
  setMotorDirection(motorId: Scalar, motorDirection: Scalar, coveredMenus?: {MOTOR_ID?: string | number; MOTOR_DIRECTION?: string | number}): void;
  setLightHue(hue: Scalar): void;
  playNoteFor(note: Scalar, duration: Scalar): void;
  whenDistance(op: Scalar, reference: Scalar, coveredMenu?: string | number): ScratchHat;
  whenTilted(tiltDirectionAny: Scalar, coveredMenu?: string | number): ScratchHat;
  getDistance(): Scalar;
  isTilted(tiltDirectionAny: Scalar, coveredMenu?: string | number): boolean;
  getTiltAngle(tiltDirection: Scalar, coveredMenu?: string | number): Scalar;
};

export const coreExample: {
  exampleOpcode(): Scalar;
  exampleWithInlineImage(): void;
};
