import { Stage, Sprite, motion, looks, sound, control, data } from 'scratch-js-sb3-converter/blocks';

const stage = Stage({
  backdrops: [{ name: '步道', file: 'assets/trail.svg', center: [240, 180] }]
});

const walker = Sprite({
  name: 'walker', x: -75, y: 0, direction: 90,
  costumes: [
    { name: '站立', file: 'assets/stand.svg', center: [24, 25] },
    { name: '迈步', file: 'assets/stride.svg', center: [24, 25] }
  ],
  sounds: [{ name: '到站', file: 'assets/chime.wav' }],
  variables: { '步长': 10 }
});

stage.whenFlagClicked(() => {
  looks.switchBackdrop('步道');
});

walker.whenFlagClicked(() => {
  motion.goTo(-75, 0);
  looks.switchCostume('站立');
  control.repeat(15, () => {
    advance(data.get('步长'), true);
    control.wait(0.1);
  });
  sound.play('到站');
  if (motion.xPosition() > 0) {
    looks.say('走完一格！');
  } else {
    looks.say('还在起点这一侧');
  }
});

walker.whenKeyPressed('x', () => {
  advance(10, true);
});

const advance = walker.procedure('前进 %s 步 换装 %b', (distance, change) => {
  motion.move(distance);
  if (change) {
    looks.nextCostume();
  }
});
