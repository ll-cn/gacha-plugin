# 原神模拟抽卡 · gacha-plugin

支持 **ALemonJS** 和 **Yunzai / TRSS-Yunzai**。可以在群聊或私聊中模拟祈愿、查看保底进度与出金统计，在群内参加欧皇榜。模拟数据保存在机器人本地，不影响游戏账号。

[安装](#安装) · [指令](#指令) · [抽卡规则](#抽卡规则) · [配置](#配置) · [存档与更新](#存档与更新) · [常见问题](#常见问题) · [开发与测试](#开发与测试)

**已经装好？** 发 `/祈愿卡池` 查看当期角色和武器，再发 `/祈愿十连`。想换池可以发 `/祈愿池2`、`/祈愿武器` 或 `/祈愿常驻`。发 `/祈愿帮助` 查看帮助图。

<details>
<summary>查看抽卡、卡池、统计、百连和帮助示例</summary>

| 抽卡结果 | 卡池一览 |
| --- | --- |
| ![抽卡结果](https://raw.githubusercontent.com/ll-cn/plugin-preview/main/gacha/preview-wish.jpg) | ![卡池](https://raw.githubusercontent.com/ll-cn/plugin-preview/main/gacha/preview-banner.jpg) |

![记录 / 统计 / 欧皇榜](https://raw.githubusercontent.com/ll-cn/plugin-preview/main/gacha/preview-record.jpg)

![百连（一次 100 抽）](https://raw.githubusercontent.com/ll-cn/plugin-preview/main/gacha/preview-hundred.jpg)

![帮助图](https://raw.githubusercontent.com/ll-cn/plugin-preview/main/gacha/preview-help.jpg)

</details>

## 安装

按机器人框架选择一种安装方式。以下命令都从**机器人项目根目录**执行。已有旧版的用户请先看[存档与更新](#存档与更新)。

| 宿主 | 安装目录示例 | 加载入口 |
| --- | --- | --- |
| Yunzai / TRSS-Yunzai | `plugins/gacha-plugin/` | 根目录 `index.js` |
| ALemonJS | `packages/gacha-plugin/` | 包入口 `lib/index.js` |

### Yunzai / TRSS-Yunzai

```sh
git clone https://github.com/ll-cn/gacha-plugin.git plugins/gacha-plugin
```

保留整个插件目录，包括 `app/`、`model/` 和 `resources/`。重启机器人后发送 `/祈愿帮助`。出图使用宿主的 Puppeteer 或渲染器。使用 [Guoba-Plugin](https://gitee.com/guoba-yunzai/guoba-plugin) 时，可在「抽卡插件」面板修改配置。

### ALemonJS

宿主需要安装 `alemonjs`，插件声明的最低版本为 `2.1.100`。下面以运行版分支和 npm 本地链接为例。

```sh
git clone --branch release --depth 1 https://github.com/ll-cn/gacha-plugin.git packages/gacha-plugin
npm install --prefix ./packages/gacha-plugin --omit=dev --legacy-peer-deps
npm install ./packages/gacha-plugin
node -p "require.resolve('gacha-plugin')"
```

最后一条命令应指向插件的 `lib/index.js`。使用其他包管理器时，可将第三步替换为 `yarn add file:./packages/gacha-plugin` 或 `pnpm add ./packages/gacha-plugin`。如果宿主已经用 workspaces 管理 `packages/*`，可按宿主原有方式安装和链接依赖，再运行同一条检查命令。

在宿主的 `alemon.config.yaml` 中，将 `gacha-plugin` 加入已有的 `apps` 映射，保留其他插件。

```yaml
apps:
  gacha-plugin: true
```

重启机器人。ALemonJS 优先使用可选依赖 `@pixel.js/shotium` 出图，也支持本机 Chrome、Chromium 或 Edge。只复制到 `packages/` 而没有完成包解析和注册，插件不会加载。

### 安装后检查

1. 发 `/祈愿帮助`，确认机器人只回复一次。收到文字说明表示指令已加载，可继续排查图片渲染。
2. 发 `/祈愿卡池`。首次启动约 8 秒后会尝试同步，未拉到公告时可由主人或群管发送 `/祈愿卡池更新`。
3. 在同一会话发 `/祈愿十连` 和 `/祈愿统计`，确认总抽数增加 10。此操作会写入模拟记录，普通用户消耗 1 次每日机会。

## 指令

### 抽卡与定轨

| 指令 | 用途 |
| --- | --- |
| `/祈愿卡池`、`/祈愿卡池列表`、`/祈愿卡池一览` | 查看当期卡池、UP 名单和剩余时间 |
| `/祈愿单抽`、`/祈愿单抽武器` | 在默认角色池或武器池抽 1 次 |
| `/祈愿`、`/祈愿十连` | 默认角色池十连 |
| `/祈愿池2`、`/祈愿十连二池` | 第二个角色活动池十连 |
| `/祈愿武器`、`/祈愿常驻` | 武器池或常驻池十连 |
| `/祈愿百连`、`/祈愿百连武器` | 抽 100 次，普通用户需开启 `hundredDraw` |
| `/祈愿定轨` | 查看当期可选的五星武器 |
| `/祈愿定轨苍耀` | 示例，请将「苍耀」换成当期武器名。重新定轨会清零定轨值 |

所有指令推荐使用 `/` 前缀，也兼容 `#`、`＃`、`／` 和无前缀写法。池名可紧跟指令或用空格隔开。例如 `/祈愿单抽 武器`。

默认不响应 `/抽卡`、`/单抽`、`/十连`、`/卡池`、`/定轨`、`/欧皇榜` 等通用短指令。需要兼容时设置 `legacyCommands: true` 并重启机器人。兼容模式下 `/抽一次`、`/来一发`、`/来十连` 仍按十连处理。

### 图片下方的按钮

抽卡结果、卡池、记录、统计、欧皇榜和帮助图都会尝试随图发送操作按钮。按钮发送与手动输入相同的指令，适用相同的权限和次数限制。

- 抽卡结果上的「单抽」「十连」沿用当前池。卡池一览只列出可用的池，点击带「十连」的按钮会直接抽卡。
- 记录的「上一页」「下一页」保留当前筛选。「五星」「全部」从第一页切换。私聊不显示群排行入口。
- ALemonJS 将图片和按钮放入同一条消息。平台明确拒绝图片与键盘组合时，插件尝试随图附上可复制的指令。云崽使用宿主的 `segment.button`，未提供按钮能力时保留原图。
- 图片生成失败时尝试发送文字和按钮。开启 `textOnly` 后仅发文字，不生成图片或按钮。

### 记录与排行

| 指令 | 用途 |
| --- | --- |
| `/祈愿记录`、`/祈愿记录2` | 最近的四星及以上明细，每页 20 条 |
| `/祈愿记录五星`、`/祈愿记录五星2` | 只看五星明细，可追加页码 |
| `/祈愿统计` | 总抽数、出金率、平均出金抽数、歪率和各池垫抽 |
| `/祈愿欧皇榜` | 仅群聊。累计至少 20 抽且出过五星，按平均出金抽数从低到高列出前 10 名 |
| `/祈愿帮助`、`/祈愿说明` | 查看帮助 |

旧版 `/模拟抽卡帮助`、`/模拟抽卡记录`、`/模拟抽卡统计` 和 `/抽卡插件帮助`、`/抽卡插件更新` 等完整指令继续可用。两种模式都将 `/抽卡记录`、`/抽卡统计` 留给其他插件。

### 管理与更新

| 指令 | 权限 | 用途 |
| --- | --- | --- |
| `/祈愿卡池更新`、`/祈愿卡池刷新`、`/祈愿卡池同步` | 主人或群管 | 同步祈愿公告、角色和武器资料 |
| `/祈愿插件更新日志` | 所有人 | 查看插件的 Git 提交记录 |
| `/祈愿插件更新` | 仅主人 | 在当前分支执行快进更新 |
| `/祈愿插件强制更新` | 仅主人 | **会覆盖本地代码改动**，操作前先备份 |

## 抽卡规则

以下数值来自本插件的模拟引擎。**角色池 1、角色池 2、武器池和常驻池分别累计保底**。切换角色池不会把池 1 的垫抽带到池 2。

| 卡池 | 五星基础概率 | 概率开始递增 | 五星硬保底 | 四星基础判定概率 | 五星 UP |
| --- | ---: | ---: | ---: | ---: | --- |
| 角色池 1、角色池 2 | 0.6% | 第 74 抽 | 90 抽 | 5.1% | 50%，歪后下一次五星必出 UP |
| 武器池 | 0.7% | 第 63 抽 | 80 抽 | 6% | 75%，支持定轨 |
| 常驻池 | 0.6% | 第 74 抽 | 90 抽 | 5.1% | 无 |

- **四星保底**从上一次四星后开始计数。第 10 抽优先判定五星，未出五星则必出四星。如果出了五星，四星保底顺延到下一次未出五星的抽取。
- **武器定轨**只对当期可选武器生效。抽到其他五星时累计定轨值，满 2 后，下一个五星必为所选武器。抽中目标后清零。
- **每日次数**按北京时间零点重置。单抽、十连和百连每条指令都消耗 1 次。主人不受次数限制，也可以在百连关闭时使用百连。
- **百连出图**在 ALemonJS 的 QQ 官方机器人上使用一张十行长图，按抽取顺序展示全部 100 抽，随图附一组按钮。长图最多使用两倍缩放，省略额外的五星登场大图。云崽和其他适配器沿用每十抽一张、共十张的形式。

## 配置

首次加载时在插件根目录生成 `config/config.yaml`。ALemonJS 用户可以查看安装时的包解析结果，去掉路径末尾的 `lib/index.js` 即为插件根目录。

```yaml
configVersion: 1    # 由插件维护
imageScale: 2       # 图片缩放倍数，1～3
jpegQuality: 90     # JPEG 质量，30～100
textOnly: false     # true 时只发文字
timeout: 25000      # 单次请求超时，单位毫秒
dailyLimit: 10      # 每人每日抽卡指令次数，0 表示不限
refreshMinutes: 360 # 定时同步间隔，单位分钟，0 关闭周期任务
pityTip: true       # 抽卡结果展示保底进度
recallNoGold: 30     # 未出五星时延迟撤回的秒数，0 关闭，最多 120 秒
legacyCommands: false  # 兼容旧版通用短指令，修改后重启机器人
hundredDraw: false  # 是否向普通用户开放百连
```

抽卡时会重新检查配置文件。**修改 `refreshMinutes` 后需重载插件或重启机器人**，新的周期才会生效。即使关闭周期任务，启动和卡池过期时仍会尝试同步。

未出五星时，插件会按发送回执尝试撤回结果。平台需要支持撤回并提供消息 ID，部分群聊还需要相应权限。撤回失败不会撤销抽卡记录。

## 存档与更新

所有路径都相对于实际加载的插件根目录。玩家记录按群号和用户 ID 区分，同一用户在不同群分别累计。没有群号的私聊使用 `private` 前缀。

| 路径 | 内容 |
| --- | --- |
| `config/config.yaml` | 本地配置，锅巴面板也写入此文件 |
| `data/wish/records.json` | 每日次数、保底、定轨、累计统计、四星及以上明细和五星明细。两类明细各保留最近 500 条 |
| `data/wish/banners.json` | 当前卡池和历史公告 |
| `data/wish/meta.json` | 角色、武器资料缓存，缺失时使用内置快照 |
| `data/wish/icons/` | 图标缓存，优先使用本地喵喵图库，缺图时尝试联网获取 |

**更换安装目录或迁移机器人**时，先停止旧实例，备份 `config/config.yaml` 和整个 `data/wish/`，再将它们放到新插件根目录下并启动。使用同一账号在同一群检查统计和定轨。不要让两个机器人进程同时写入同一个 `records.json`。

云崽首次启动时，如果本插件还没有 `data/wish/`，会从同级插件中复制第一个找到的同名目录，保留原目录。存在多份旧档时，建议启动前手动放好指定存档。

插件更新指令仅适用于 Git 安装。普通更新使用 `git pull --ff-only`，强制更新使用 `git reset --hard origin/<当前分支>`。更新后按需安装新增依赖并重启机器人。通过包管理器安装副本时，更新前要将配置和存档备份到安装目录之外。

## 常见问题

| 现象 | 检查方法 |
| --- | --- |
| ALemonJS 没有响应 | 从宿主根目录检查包解析路径和 `apps` 配置，确认启动日志没有加载错误 |
| 云崽出现重复回复 | 排查同名指令。云崽优先级为帮助和管理 5、记录和排行 8、抽卡与卡池 10，数字越小越先执行 |
| 卡池为空或过期 | 发 `/祈愿卡池更新` 查看同步结果。检查米游社公告和 Yatta 资料接口的连通性。公告同步失败时会保留旧缓存 |
| 只有文字，没有图片 | 检查 `textOnly` 和 `resources/` 下的 HTML 模板。云崽查看宿主渲染器日志，ALemonJS 检查 Shotium 或设置 `GACHA_CHROME` 指向可执行的浏览器 |
| 图片发送失败后记录增加 | 抽卡先结算、写盘，再渲染发送。先查 `/祈愿统计`，重复发送抽卡指令会再次结算 |
| 提示记录读取失败 | 保留原文件，检查读写权限、JSON 是否完整以及 `players` 字段。修复或恢复备份后再试，避免删除存档 |

## 开发与测试

在 `main` 源码目录开发。运行版 `release` 供 ALemonJS 安装使用，可能与本地开发分支存在版本差异。

| 位置 | 维护内容 |
| --- | --- |
| `src/index.ts`、`src/router.ts`、`src/event.ts` | ALemonJS 注册、路由、事件与消息回执适配 |
| `src/app/lifecycle.ts` | 注册渲染器、启动同步，卸载时清理定时任务并写回记录 |
| `index.js`、`app/` | 云崽旧档迁移、插件类和命令转发 |
| `model/commands.js`、`model/features/` | 两端共用的指令规则、业务处理、结算和展示 |
| `model/wish/` | 抽卡引擎、保底、存档、卡池和素材 |
| `model/card.js`、`model/features/buttons.js` | 卡片渲染、云崽按钮组、各页面的按钮和指令 |
| `src/presentation/cardReply.ts` | ALemonJS 图片与原生键盘组合发送、回执判断与失败回退 |
| `model/render.js`、`model/browser.js`、`resources/` | 宿主渲染适配、浏览器截图和图片模板 |
| `test/` | 隔离存档、模拟公告、双端指令和渲染回归 |

使用 Node.js 22.22.3 可复现本地构建环境。在独立开发检出中运行以下命令。

```sh
yarn install --frozen-lockfile
npm test
GACHA_RENDER_TEST=1 npm test
npm pack --dry-run
```

`npm test` 依次执行 TypeScript 检查、LvyJS 构建和自动化测试。默认跳过真实出图。启用 `GACHA_RENDER_TEST` 后，使用 Shotium 或本机浏览器验证单抽、十连、卡池、统计和帮助图。测试使用隔离数据，不连接真实 QQ。

如需检查 QQ 群聊与私聊的最终请求，将 `GACHA_QQ_ADAPTER` 指向已安装的 `@alemonjs/qq-bot` 包目录。该测试使用真实渲染器和适配器，以本地函数替代上传和投递接口，逐条检查图片、键盘、消息类型和回复 ID。

```sh
GACHA_QQ_ADAPTER=/path/to/node_modules/@alemonjs/qq-bot GACHA_RENDER_TEST=1 npm test
```

云崽测试使用本机 Miao-Yunzai 的插件基类和 Puppeteer 渲染器实际截图，模拟群聊和私聊的按钮接口，检查图片与按钮是否只调用一次 `e.reply`。若宿主的 `segment.button` 只返回空字符串，插件会保留原图。要显示可点击按钮，宿主和平台适配器都需要支持按钮消息。

```sh
GACHA_YUNZAI=/path/to/Miao-Yunzai GACHA_CHROME=/path/to/chrome npm test
```

新增指令时，同时核对共享规则、双端入口和帮助文案。修改 TypeScript 后运行 `npm run build` 并保留生成的 `lib/`。构建配置让两端直接引用同一份 `model/`，避免存档和资源路径随构建位置变化。
