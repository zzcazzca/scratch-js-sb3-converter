# scratch-js-sb3-converter

用 JavaScript 编写可在 Scratch 3 编辑器中打开的作品，也可以把已有的 `.sb3` 提取为 JavaScript、素材和工程数据，修改后重新打包。舞台和角色可以各自拥有脚本、变量与声音。[示例源码](examples/walker/project.js) · [可在 Scratch 打开的作品](examples/walker/walker.sb3)

## 快速开始

需要 Node.js 20 或更新版本。在克隆后的仓库根目录安装依赖，运行测试并生成示例作品。

```sh
npm ci
npm test
node bin/cli.js build examples/walker/project.js -o build/walker.sb3
```

在 Scratch 编辑器的「文件」菜单中选择从电脑载入作品，打开 `build/walker.sb3`。点击绿旗，机器人会从 `x = -75` 出发，边走边换造型，到达 `x = 75` 后播放「到站」并说「走完一格！」。再按 X，它会额外移动 10 步。

要编辑已有作品，可以先把它提取到一个新目录，再从提取出的源码生成另一个作品。

```sh
node bin/cli.js extract build/walker.sb3 -o build/walker-src
node bin/cli.js build build/walker-src/project.js -o build/walker-edited.sb3
```

例如，在两条命令之间打开 `build/walker-src/project.js`，找到 `whenKeyPressed` 事件，把按键从 `'x'` 改成 `'y'`，把它调用自定义积木时的步数从 10 改成 17。载入新作品后，点击绿旗，再按 Y 可走到 `x = 92`。

## 写一个按键事件和自定义积木

下面的作品可在示例的 `assets/` 目录旁另存为 `.js` 并使用 `build` 编译。事件回调内的语句会连接在帽积木下方。

```js
import { Stage, Sprite, motion, looks } from 'scratch-js-sb3-converter/blocks';

const stage = Stage();
const walker = Sprite({
  name: 'walker',
  costumes: [
    { name: '站立', file: 'assets/stand.svg', center: [24, 25] },
    { name: '迈步', file: 'assets/stride.svg', center: [24, 25] }
  ]
});

const advance = walker.procedure('前进 %s 步 换装 %b', (distance, change) => {
  motion.move(distance);
  if (change) {
    looks.nextCostume();
  }
});

walker.whenKeyPressed('x', () => {
  advance(10, true);
});
```

`'x'` 是事件帽的下拉选项。`distance` 和 `change` 是调用自定义积木时传入的参数，分别对应显示标签里的数值或文本槽 `%s`、布尔槽 `%b`。同一角色内的脚本可以在过程声明之前调用它，过程也可以递归调用自己。要启用 Scratch 的「运行时不刷新屏幕」，可给 `procedure` 传入第三个参数 `{ warp: true }`。

作品源码使用 ES 模块命名导入，也支持 `import { motion as m } from 'scratch-js-sb3-converter/blocks'` 这样的别名。编译器静态读取 JavaScript 语法树，由 Scratch 执行生成的积木。下表列出了常用写法。编辑器可通过随包提供的 [类型声明](src/blocks.d.ts) 显示补全和参数提示。单独开发作品时，可在该作品的 Node 工程中把本仓库作为本地依赖安装，以便编辑器解析模块名称。

| 类别 | 可编写的操作 |
| --- | --- |
| 事件 | `whenFlagClicked`、`whenClicked`、`whenKeyPressed`、`whenBackdropSwitches`、`whenBroadcastReceived`、`whenCloneStarts`、`whenGreaterThan`、`whenTouching` |
| 运动 `motion` | `move`、`goTo`、`turnRight`、`turnLeft`、`changeX`、`changeY`、`xPosition` |
| 外观 `looks` | `show`、`hide`、`say`、`switchCostume`、`nextCostume`、`switchBackdrop` |
| 声音 `sound` | `play`、`playUntilDone` |
| 控制、克隆与广播 | `if/else`、`control.repeat`、`control.forever`、`control.repeatUntil`、`control.waitUntil`、`control.createCloneOf`、`events.broadcastAndWait` |
| 运算 | `+`、`-`、`*`、`/`、`<`、`>`、`&&`、`\|\|`、`!`、`operator.equals`、`operator.mod`、`operator.join` 等，均采用 Scratch 的值转换规则 |
| 感知 | `sensing.keyPressed("space")` 可在条件中检测按键状态。还支持鼠标、碰撞、计时器和角色属性等取值 |
| 变量 `data` | 在 `variables` 中声明数值或文本，使用 `get(name)`、`set(name, value)` 读写。角色优先读取本地同名变量 |
| 列表 `data` | 可用 `Stage({lists: {"地图": [1, 2]}})` 声明列表，也可以在角色配置中声明。通过名称读写，如 `data.itemOfList("地图", 1)`、`data.replaceItemOfList("地图", 1, 5)`。重名时可用末尾的 ID 参数指定列表 |
| 自定义积木 | `target.procedure(label, callback, options?)` 定义原生过程，用返回的函数名传入实参 |

## 官方积木与扩展

按 Scratch 16.0.1 的源码核对了 VM 注册的 146 个核心操作码。编辑器另有下拉菜单、原型和内联基本值等定义，168 种可保存的编辑器积木均有对应表示。这两项统计有重叠。自定义积木签名弹窗里的 3 个编辑控件只在打开弹窗时存在。[VM 核心积木](https://cdn.jsdelivr.net/npm/@scratch/scratch-vm@16.0.1/src/blocks/) · [编辑器积木定义](https://cdn.jsdelivr.net/npm/@scratch/scratch-blocks@16.0.1/src/blocks/)

可按需引入 `pen`、`music`、`videoSensing`、`text2speech`、`translate`、`faceSensing`、`makeymakey`、`microbit`、`ev3`、`boost`、`wedo2` 和 `gdxfor`。这 12 个扩展提供 96 个积木，加上官方示例 `coreExample` 的 2 个，共 98 个，其中有 20 个事件帽。扩展方法使用官方操作名。编辑器的参数提示可查看各方法签名。新写入的官方扩展会自动登记到作品清单。[官方注册表](https://cdn.jsdelivr.net/npm/@scratch/scratch-vm@16.0.1/src/extension-support/extension-manager.js) · [扩展方法签名](src/extension-methods.d.ts)

例如，下面的舞台脚本在收到 Makey Makey 的空格事件后清除画笔，并演奏四分之一拍。构建后的作品由 Scratch 运行，硬件、摄像头和网络服务的可用性取决于播放器环境。

```js
import { Stage, makeymakey, music, pen } from 'scratch-js-sb3-converter/blocks';

const stage = Stage();
stage.when(makeymakey.whenMakeyKeyPressed("SPACE"), () => {
  pen.clear();
  music.playNoteForBeats(60, 0.25);
});
```

历史作品可能保留被其他取值积木盖住的默认值。例如 `workspace.shadow("number", "42", data.get("步长"))` 可分别编辑变量名和下面的数字。`workspace.noShadow(data.get("步长"))` 表示该槽只有变量。带多个菜单的积木可按输入槽名指定被盖住的值，例如 `videoSensing.videoOn(data.get("属性"), "Stage", {ATTRIBUTE: "motion"})`。

## 舞台、角色和素材

每个作品声明一个 `Stage`，按需添加多个 `Sprite`。角色可设置 `x`、`y`、`direction`、百分比大小 `size`、`visible`、`draggable` 和 `rotationStyle`。舞台使用 `backdrops` 列出背景，角色使用 `costumes` 列出造型，`current` 按名称选择初始背景或造型。

新作品支持 SVG、PNG 和 PCM WAV。素材路径相对于作品的 JS 文件。每个造型需要 `name`、`file`、旋转中心 `center: [x, y]`。PNG 可设置 `bitmapResolution: 2`，中心坐标按原图像素填写。声音使用 `{ name, file }`，采样率和帧数从 WAV 读取。相同的素材字节只需在 SB3 中存储一次。[示例素材](examples/walker/assets/)

## 编辑提取后的工程

| 文件 | 用途 |
| --- | --- |
| `project.js` | 舞台、角色、事件、自定义积木及逐块声明。在这里可以修改积木参数、脚本和连接 |
| `assets/` | 从作品中提取的背景、造型和声音 |
| `project-data.json` | 保存原始工程信息、积木标识、布局和序列化差异。由生成的 `Project({source: ...})` 声明关联 |

请将这些文件一起保留。编辑时保留源码中的 `// @scratch-id` 注释，重建工具会据此还原脚本的原始 ID 和编辑区位置。对于含特殊设置的目标，源码可以通过 `Stage({native: ...})` 或 `Sprite({native: ...})` 表达原生目标字段。已有作品中的素材按原始字节提取。

转换器优先生成事件、过程和分类模块方法。遇到尚未映射的扩展或无法拆解的积木组时，CLI 会报告原因，并在 `project.js` 中用 `target.block(id, opcode, properties)` 逐块表达这一组。可以直接编辑操作码、输入槽、字段及其连接。断开的节点也可用相同方式编辑。例如，一个自定义扩展可以用下面的声明保留原始操作码和编辑区位置。官方画笔图章可直接写成 `pen.stamp()`。

```js
walker.block("stamp-id", "vendor_stamp", {
  parent: null, next: null, inputs: {}, fields: {},
  shadow: false, topLevel: true, x: 432, y: 181
});
```

`parent`、`next` 和输入槽中的积木引用使用同一角色内的积木 ID。保留 ID 可以维持与其他积木及注释的连接。对于使用旧版转换器提取的工程，编译器仍能读取其元数据内的原生积木。

带参数的过程保留 Scratch 参数 ID、显示名、默认值和「运行时不刷新屏幕」设置。原工程若调用了已删除的自定义积木，生成的 `control.callProcedure` 会显式保留签名和实参。提取时，`omittedInputs` 记录原型中省略参数节点的槽位 ID，回调仍可正常读取这些形参。广播通常以名称表示。同名或未登记的 ID 可用 `{name, id}` 明确指定。菜单输入也可同时表达取值和藏在其下的原菜单，例如 `looks.switchCostume(data.get("当前帧"), "站立")`。

### 游离积木和跨组引用

`target.stack` 在工作区放置一串没有事件帽的积木。`target.reporter` 放置一个独立的取值积木，例如变量、列表或菜单。可选的 `x`、`y` 是编辑区坐标。下面的代码可接在前面的 walker 声明后，并在导入列表中加入 `workspace`。

```js
walker.stack(() => {
  motion.move(10);
  looks.nextCostume();
}, {x: 240, y: 80});

const stand = walker.reporter(
  () => workspace.menu("costume", "站立"),
  {x: 40, y: 160, shadow: true}
);
walker.whenKeyPressed("z", () => {
  looks.switchCostume(motion.xPosition(), stand);
});
```

这里的 `stand` 引用同一角色工作区内的一个菜单积木。`switchCostume` 的第一个参数连接当前取值，第二个参数连接被覆盖的菜单。修改 `stand` 的选项会更新被引用的菜单，多个引用共用同一积木 ID。遇到过程原型遗留的参数槽时，提取结果会在 `detachedInputs` 中按原槽位记录对独立参数积木的引用。

## 在 Node.js 中调用

包根入口提供两个同步函数。可在仓库内用包名自引用，也可从安装了本仓库作为本地依赖的工程中导入。

```js
import { buildProject, extractProject } from 'scratch-js-sb3-converter';

buildProject('examples/walker/project.js', 'build/walker.sb3');
const warnings = extractProject('build/walker.sb3', 'build/extracted');
for (const warning of warnings) console.warn(warning);
```

`buildProject(sourcePath, outputPath)` 生成 SB3 文件。`extractProject(inputPath, newDirectory)` 写出可重建的工程，返回需要按操作码逐块表达的脚本提示。两者遇到无法完成的转换都会抛出错误。

## 往返验证

测试覆盖按键事件、带参自定义积木、造型与声音、修改源码后重编，以及未映射脚本的保留。另用 Scratch 官方编辑器保存过的示例作品运行提取和重建，两个目标的项目数据和四份素材均与原件一致。SB3 的输入、阴影积木和序列化格式可对照 [Scratch VM 的 SB3 实现](https://github.com/scratchfoundation/scratch-editor/blob/develop/packages/scratch-vm/src/serialization/sb3.js)。

在 griffpatch 的 Appel v1.4 样本中，全部 458 组顶层积木均可提取为可编辑 JS。其中包括 29 组游离指令串、36 个独立取值积木，以及 393 组事件脚本和自定义积木定义。两处跨组引用均保留原始连接。另有 150 个从任何顶层入口都无法到达的非顶层节点，以 `target.block(...)` 声明保存在 JS 中。原样重建后，作品清单、积木 ID 和顺序、456 个去重素材全部一致。测试使用固定的公开副本，并从 Scratch 素材库补齐一首与清单 MD5 匹配的背景音乐。[Scratch 原作](https://scratch.mit.edu/projects/60917032/) · [样本版本](https://github.com/hamzaahsin786/Appel-v1.4-game-on-scratch/tree/b7d964a57d65468e9b35e020df880cad182ba80b)

Paper Minecraft v11.3 的全部 517 个顶层组均可提取为事件、过程或工作区积木的 JS 写法。291 个自定义积木定义中，有 202 个带参定义省略了原型上的参数输入节点，形参由原型的签名恢复。另外 47 个不在顶层执行路径上的节点以逐块声明写入 JS。原样重建后，作品清单、15,328 个积木节点及顺序、731 个去重素材全部一致。[v11.3 样本](https://chofudge.itch.io/minecraftpaper)

Geometry Scratch 的 28 个顶层组和全部 281 个节点均可提取为具名 JS，其中包括颜色碰撞和距离侦测。重建后的项目数据、积木顺序和 21 个素材与原件一致。[样本版本](https://github.com/pedro-asv/GeometryScratch/blob/da6adaf5567d8769fe57a5928b55f8be5f796225/Geometry%20Scratch.sb3)

运行 `npm test` 会实际构建和提取含全部 146 个核心操作码的样例，并对官方扩展逐项核对输入、字段和菜单。要使用本地官方源码重新核对注册表，将同版本的两个 npm 包分别解包，再在本仓库根目录运行以下命令。参数均指向含 `package.json` 和 `src/` 的目录。

```sh
node scripts/audit-coverage.js /path/to/scratch-vm/package /path/to/scratch-blocks/package
```
