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

作品源码使用 ES 模块命名导入，也支持 `import { motion as m } from 'scratch-js-sb3-converter/blocks'` 这样的别名。编译器静态读取 JavaScript 语法树，由 Scratch 执行生成的积木。表中的操作和字面量配置构成当前支持的源码语法。编辑器可通过随包提供的 [类型声明](src/blocks.d.ts) 显示补全和参数提示。单独开发作品时，可在该作品的 Node 工程中把本仓库作为本地依赖安装，以便编辑器解析模块名称。

| 类别 | 可编写的操作 |
| --- | --- |
| 事件 | `whenFlagClicked`、`whenClicked`、`whenKeyPressed`、`whenBackdropSwitches` |
| 运动 `motion` | `move`、`goTo`、`turnRight`、`turnLeft`、`changeX`、`changeY`、`xPosition` |
| 外观 `looks` | `show`、`hide`、`say`、`switchCostume`、`nextCostume`、`switchBackdrop` |
| 声音 `sound` | `play`、`playUntilDone` |
| 控制与运算 | `control.wait(seconds)`、`control.repeat(count, () => { ... })`、`if/else`、加法 `+`、比较 `>`。运算采用 Scratch 的值转换规则 |
| 变量 `data` | 在 `variables` 中声明数值或文本，使用 `get(name)`、`set(name, value)` 读写。角色优先读取本地同名变量 |
| 自定义积木 | `target.procedure(label, callback, options?)` 定义原生过程，用返回的函数名传入实参 |

## 舞台、角色和素材

每个作品声明一个 `Stage`，按需添加多个 `Sprite`。角色可设置 `x`、`y`、`direction`、百分比大小 `size`、`visible`、`draggable` 和 `rotationStyle`。舞台使用 `backdrops` 列出背景，角色使用 `costumes` 列出造型，`current` 按名称选择初始背景或造型。

新作品支持 SVG、PNG 和 PCM WAV。素材路径相对于作品的 JS 文件。每个造型需要 `name`、`file`、旋转中心 `center: [x, y]`。PNG 可设置 `bitmapResolution: 2`，中心坐标按原图像素填写。声音使用 `{ name, file }`，采样率和帧数从 WAV 读取。相同的素材字节只需在 SB3 中存储一次。[示例素材](examples/walker/assets/)

## 编辑提取后的工程

| 文件 | 用途 |
| --- | --- |
| `project.js` | 可读的目标声明、事件及自定义过程。可在这里修改按键、菜单选项、参数和已支持的脚本 |
| `assets/` | 从作品中提取的背景、造型和声音 |
| `project-data.json` | 保存原始工程信息、脚本标识和布局，以及保留的原生积木图。由生成的 `Project({source: ...})` 声明关联 |

请将这些文件一起保留。编辑时保留源码中的 `// @scratch-id` 注释，重建工具会据此还原脚本的原始 ID 和编辑区位置。对于含特殊设置的目标，源码可以通过 `Stage({native: ...})` 或 `Sprite({native: ...})` 表达原生目标字段。已有作品中的素材按原始字节提取。

转换按脚本判断可编辑范围。遇到尚未映射的积木或扩展时，提取命令会报告原因，并把有关脚本保存在工程数据中，重建时随作品写回。同一角色上的可识别脚本仍可继续用 JavaScript 编辑。依赖原生保留过程的调用脚本也可能一起保留。

## 在 Node.js 中调用

包根入口提供两个同步函数。可在仓库内用包名自引用，也可从安装了本仓库作为本地依赖的工程中导入。

```js
import { buildProject, extractProject } from 'scratch-js-sb3-converter';

buildProject('examples/walker/project.js', 'build/walker.sb3');
const warnings = extractProject('build/walker.sb3', 'build/extracted');
for (const warning of warnings) console.warn(warning);
```

`buildProject(sourcePath, outputPath)` 生成 SB3 文件。`extractProject(inputPath, newDirectory)` 写出可重建的工程，返回原生脚本保留提示。两者遇到无法完成的转换都会抛出错误。

## 往返验证

测试覆盖按键事件、带参自定义积木、造型与声音、修改源码后重编，以及未映射脚本的保留。另用 Scratch 官方编辑器保存过的示例作品运行提取和重建，两个目标的项目数据和四份素材均与原件一致。SB3 的输入、阴影积木和序列化格式可对照 [Scratch VM 的 SB3 实现](https://github.com/scratchfoundation/scratch-editor/blob/develop/packages/scratch-vm/src/serialization/sb3.js)。
