// Based on the registered getInfo() descriptors in @scratch/scratch-vm 16.0.1.
// The VM uses the input name on the host and the menu name on its shadow.
// Defaults are serialized text. The editor chooses a random translate language
// and supplies a colour picker value; new source uses deterministic shadows.
const number = (slot, fallback) => ({kind: 'value', slot, type: 4, fallback});
const text = (slot, fallback) => ({kind: 'value', slot, type: 10, fallback});
const color = slot => ({kind: 'value', slot, type: 9, fallback: '#000000'});
const field = slot => ({kind: 'field', slot});
const menu = (slot, menuField, fallback) =>
  ({kind: 'menu', slot, menuField, fallback});
const note = slot => ({...menu(slot, 'NOTE', '60'), menu: 'note'});
const matrix = (slot, fallback) => ({...menu(slot, 'MATRIX', fallback), menu: 'matrix'});
const command = (...args) => ({result: 'statement', args});
const reporter = (...args) => ({result: 'scalar', args});
const predicate = (...args) => ({result: 'boolean', args});
const hat = (...args) => ({result: 'hat', args});

const categories = {
  boost: {
    motorOnFor: command(menu('MOTOR_ID', 'MOTOR_ID', 'A'), number('DURATION', '1')),
    motorOnForRotation: command(menu('MOTOR_ID', 'MOTOR_ID', 'A'), number('ROTATION', '1')),
    motorOn: command(menu('MOTOR_ID', 'MOTOR_ID', 'A')),
    motorOff: command(menu('MOTOR_ID', 'MOTOR_ID', 'A')),
    setMotorPower: command(menu('MOTOR_ID', 'MOTOR_ID', 'ABCD'), number('POWER', '100')),
    setMotorDirection: command(menu('MOTOR_ID', 'MOTOR_ID', 'A'), menu('MOTOR_DIRECTION', 'MOTOR_DIRECTION', 'this way')),
    getMotorPosition: reporter(menu('MOTOR_REPORTER_ID', 'MOTOR_REPORTER_ID', 'A')),
    whenColor: hat(menu('COLOR', 'COLOR', 'any')),
    seeingColor: predicate(menu('COLOR', 'COLOR', 'any')),
    whenTilted: hat(menu('TILT_DIRECTION_ANY', 'TILT_DIRECTION_ANY', 'any')),
    getTiltAngle: reporter(menu('TILT_DIRECTION', 'TILT_DIRECTION', 'up')),
    setLightHue: command(number('HUE', '50')),
  },
  ev3: {
    motorTurnClockwise: command(menu('PORT', 'motorPorts', '0'), number('TIME', '1')),
    motorTurnCounterClockwise: command(menu('PORT', 'motorPorts', '0'), number('TIME', '1')),
    motorSetPower: command(menu('PORT', 'motorPorts', '0'), number('POWER', '100')),
    getMotorPosition: reporter(menu('PORT', 'motorPorts', '0')),
    whenButtonPressed: hat(menu('PORT', 'sensorPorts', '0')),
    whenDistanceLessThan: hat(number('DISTANCE', '5')),
    whenBrightnessLessThan: hat(number('DISTANCE', '50')),
    buttonPressed: predicate(menu('PORT', 'sensorPorts', '0')),
    getDistance: reporter(),
    getBrightness: reporter(),
    beep: command(note('NOTE'), number('TIME', '0.5')),
  },
  faceSensing: {
    goToPart: command(field('PART')),
    pointInFaceTiltDirection: command(),
    setSizeToFaceSize: command(),
    whenTilted: hat(field('DIRECTION')),
    whenSpriteTouchesPart: hat(field('PART')),
    whenFaceDetected: hat(),
    faceIsDetected: predicate(),
    faceTilt: reporter(),
    faceSize: reporter(),
  },
  gdxfor: {
    whenGesture: hat(menu('GESTURE', 'gestureOptions', 'shaken')),
    whenForcePushedOrPulled: hat(menu('PUSH_PULL', 'pushPullOptions', 'pushed')),
    getForce: reporter(),
    whenTilted: hat(menu('TILT', 'tiltAnyOptions', 'any')),
    isTilted: predicate(menu('TILT', 'tiltAnyOptions', 'any')),
    getTilt: reporter(menu('TILT', 'tiltOptions', 'front')),
    isFreeFalling: predicate(),
    getSpinSpeed: reporter(menu('DIRECTION', 'axisOptions', 'z')),
    getAcceleration: reporter(menu('DIRECTION', 'axisOptions', 'x')),
  },
  makeymakey: {
    whenMakeyKeyPressed: hat(menu('KEY', 'KEY', 'SPACE')),
    whenCodePressed: hat(menu('SEQUENCE', 'SEQUENCE', 'LEFT UP RIGHT')),
  },
  microbit: {
    whenButtonPressed: hat(menu('BTN', 'buttons', 'A')),
    isButtonPressed: predicate(menu('BTN', 'buttons', 'A')),
    whenGesture: hat(menu('GESTURE', 'gestures', 'moved')),
    displaySymbol: command(matrix('MATRIX', '0101010101100010101000100')),
    displayText: command(text('TEXT', 'Hello!')),
    displayClear: command(),
    whenTilted: hat(menu('DIRECTION', 'tiltDirectionAny', 'any')),
    isTilted: predicate(menu('DIRECTION', 'tiltDirectionAny', 'any')),
    getTiltAngle: reporter(menu('DIRECTION', 'tiltDirection', 'front')),
    whenPinConnected: hat(menu('PIN', 'touchPins', '0')),
  },
  music: {
    playDrumForBeats: command(menu('DRUM', 'DRUM', '1'), number('BEATS', '0.25')),
    midiPlayDrumForBeats: command(menu('DRUM', 'DRUM', '1'), number('BEATS', '0.25')),
    restForBeats: command(number('BEATS', '0.25')),
    playNoteForBeats: command(note('NOTE'), number('BEATS', '0.25')),
    setInstrument: command(menu('INSTRUMENT', 'INSTRUMENT', '1')),
    midiSetInstrument: command(number('INSTRUMENT', '1')),
    setTempo: command(number('TEMPO', '60')),
    changeTempo: command(number('TEMPO', '20')),
    getTempo: reporter(),
  },
  pen: {
    clear: command(),
    stamp: command(),
    penDown: command(),
    penUp: command(),
    setPenColorToColor: command(color('COLOR')),
    changePenColorParamBy: command(menu('COLOR_PARAM', 'colorParam', 'color'), number('VALUE', '10')),
    setPenColorParamTo: command(menu('COLOR_PARAM', 'colorParam', 'color'), number('VALUE', '50')),
    changePenSizeBy: command(number('SIZE', '1')),
    setPenSizeTo: command(number('SIZE', '1')),
    setPenShadeToNumber: command(number('SHADE', '1')),
    changePenShadeBy: command(number('SHADE', '1')),
    setPenHueToNumber: command(number('HUE', '1')),
    changePenHueBy: command(number('HUE', '1')),
  },
  text2speech: {
    speakAndWait: command(text('WORDS', 'hello')),
    setVoice: command(menu('VOICE', 'voices', 'ALTO')),
    setLanguage: command(menu('LANGUAGE', 'languages', 'en')),
  },
  translate: {
    getTranslate: reporter(text('WORDS', 'hello'), menu('LANGUAGE', 'languages', 'en')),
    getViewerLanguage: reporter(),
  },
  videoSensing: {
    whenMotionGreaterThan: hat(number('REFERENCE', '10')),
    videoOn: reporter(menu('ATTRIBUTE', 'ATTRIBUTE', 'motion'), menu('SUBJECT', 'SUBJECT', 'this sprite')),
    videoToggle: command(menu('VIDEO_STATE', 'VIDEO_STATE', 'on')),
    setVideoTransparency: command(number('TRANSPARENCY', '50')),
  },
  wedo2: {
    motorOnFor: command(menu('MOTOR_ID', 'MOTOR_ID', 'motor'), number('DURATION', '1')),
    motorOn: command(menu('MOTOR_ID', 'MOTOR_ID', 'motor')),
    motorOff: command(menu('MOTOR_ID', 'MOTOR_ID', 'motor')),
    startMotorPower: command(menu('MOTOR_ID', 'MOTOR_ID', 'motor'), number('POWER', '100')),
    setMotorDirection: command(menu('MOTOR_ID', 'MOTOR_ID', 'motor'), menu('MOTOR_DIRECTION', 'MOTOR_DIRECTION', 'this way')),
    setLightHue: command(number('HUE', '50')),
    playNoteFor: command(number('NOTE', '60'), number('DURATION', '0.5')),
    whenDistance: hat(menu('OP', 'OP', '<'), number('REFERENCE', '50')),
    whenTilted: hat(menu('TILT_DIRECTION_ANY', 'TILT_DIRECTION_ANY', 'any')),
    getDistance: reporter(),
    isTilted: predicate(menu('TILT_DIRECTION_ANY', 'TILT_DIRECTION_ANY', 'any')),
    getTiltAngle: reporter(menu('TILT_DIRECTION', 'TILT_DIRECTION', 'up')),
  },
  coreExample: {
    exampleOpcode: reporter(),
    exampleWithInlineImage: command(),
  },
};

const methods = {};
const hats = {};
for (const [extension, methodsByName] of Object.entries(categories)) {
  for (const [name, {result, args}] of Object.entries(methodsByName)) {
    const specs = result === 'hat' ? hats : methods;
    specs[extension + '.' + name] = {
      opcode: extension + '_' + name, extension, result,
      args: args.map(arg => arg.kind === 'menu' && !arg.menu
        ? {...arg, menu: extension + '_menu_' + arg.menuField}
        : arg),
    };
  }
}

export const EXTENSION_METHODS = Object.freeze(methods);
export const EXTENSION_HATS = Object.freeze(hats);
export const EXTENSION_IDS = Object.freeze(Object.keys(categories));

// The VM registers a menu block even when it appears only as an inline
// field or a project contains it detached from its original host block.
const menuDefaults = {
  boost: {MOTOR_ID: 'A', MOTOR_REPORTER_ID: 'A', MOTOR_DIRECTION: 'this way', TILT_DIRECTION: 'up', TILT_DIRECTION_ANY: 'up', COLOR: 'red'},
  ev3: {motorPorts: '0', sensorPorts: '0'},
  faceSensing: {PART: '2', TILT: 'left'},
  gdxfor: {pushPullOptions: 'pushed', gestureOptions: 'shaken', axisOptions: 'x', tiltOptions: 'front', tiltAnyOptions: 'front'},
  makeymakey: {KEY: 'SPACE', SEQUENCE: 'LEFT UP RIGHT'},
  microbit: {buttons: 'A', gestures: 'moved', pinState: 'on', tiltDirection: 'front', tiltDirectionAny: 'front', touchPins: '0'},
  music: {DRUM: '1', INSTRUMENT: '1'},
  pen: {colorParam: 'color'},
  text2speech: {voices: 'ALTO', languages: 'ar'},
  translate: {languages: 'en'},
  videoSensing: {ATTRIBUTE: 'motion', SUBJECT: 'this sprite', VIDEO_STATE: 'off'},
  wedo2: {MOTOR_ID: 'motor', MOTOR_DIRECTION: 'this way', TILT_DIRECTION: 'up', TILT_DIRECTION_ANY: 'up', OP: '<'},
};

const menus = {
  note: {menu: 'note', slot: 'NOTE', fallback: '60'},
  matrix: {menu: 'matrix', slot: 'MATRIX', fallback: '0000000000000000000000000'},
};
for (const [extension, defaults] of Object.entries(menuDefaults)) {
  for (const [slot, fallback] of Object.entries(defaults)) {
    const menu = extension + '_menu_' + slot;
    menus[menu] = {menu, slot, extension, fallback};
  }
}
export const EXTENSION_MENUS = Object.freeze(menus);
