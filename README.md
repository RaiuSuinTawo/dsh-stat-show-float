# dsh-stat-show-float

[English](README.en.md) | 中文

把「每条回答末尾的本轮用量」和输入框下方的统计行，替换成一个可拖拽的浮窗；浮窗里给出**每次请求结算时刻**的精确 token 与人民币费用，并提供一个可被其它客户端插件读取的 `ctx.statShowFloat` 服务。

## 界面

浮窗分 **brief** 和 **detail** 两层；卡片可拖动、四个角都可拉伸；收起后的胶囊点击展开、拖动可移动位置。位置与尺寸存在 `localStorage`。

收起后的胶囊显示：**费用** 估价 + **上下文占用** 百分比 + 上下文圆环（圆环本身不带文字）。圆环颜色按占用比例变化：`<35%` 绿色、`35%–70%` 黄色、`>70%` 红色；brief 里的上下文圆环使用同一套阈值配色。

尺寸规则：

- 宽度下限 320px；brief 与 detail 默认都按内容自动高度（无白边）；
- detail 展开/收起都会重新按内容适配高度；内容超过视口时封顶在视口内，detail 内部滚动；
- 手动拉伸时下限：brief 200px，detail 320px；
- 双击任一角：回到 320px 宽 + 内容自动高度。

**brief（常驻，单列四行）**

| 读数 | 口径 |
|---|---|
| 上下文占用 | 当前会话，`projectedTokens ?? pressureTokens` ÷ `contextWindow` |
| 输出速度 | 本轮解码速度，包含与父轮时间重叠的 subagent 子会话 decode；流式输出中按文本每 800ms 估算，结算后切精确值 |
| Token 总量 | 主会话 + 全部 subagent 子会话合计 |
| 费用 | 主会话 + 全部 subagent 子会话合计人民币 |

**detail（默认折叠，点“详情”展开）**

- 本轮：本轮费用、本轮用时（开始→结束，进行中用当前时间）、本轮速度、缓存命中；按模型分条，每条可再展开输入 / 缓存读 / 缓存写 / 输出 / 推理各行。
- 合计：轮次 / 步数、轮均 token、总用时（模型 + 工具）、缓存命中、Token 总量（含子会话）、模型用时、工具用时、会话速度；按模型分条的会话 token 与费用（子会话合并进同一模型行，标题标注“含 N 个子会话”）；上下文占用与组成（系统 / 工具 / 对话）。

**刷新时机**：brief/detail 都跟随会话事件更新。每次模型调用结算（`assistant/message` / `assistant/attempt`）后，本轮 token、费用、解码速度与会话合计刷新；每轮开始（`turn/start`）后，浮窗立即切到当前轮并显示“本轮进行中”。

subagent 用量由宿主 `/plugin/stat-show-float/subagents?session=<parentId>` 聚合：读取父会话 `subagentCatalog` 的直接子会话，递归嵌套子会话；子会话仍在运行时读其 `statShowFloat` 投影，已结束的从持久化日志折叠。客户端进行中每 2s、空闲每 15s 拉取一次；子会话 token/费用并入合计，子会话模型并入同一模型行，速度按父轮时间窗内重叠的 decode 加权。

“进行中”以宿主 `turnBoundary` 投影为准：`openTurnStartSeq` 非空表示本轮未结束，`turn/end` 后变回 `null`；该投影缺失时才回退到 chat 的 `turn.status` / `turnEnds` / 流式 running Assistant。

模型正在流式输出（包括思考阶段）时，客户端每 800ms 读取 `useChat` 里 running Assistant 的 reasoning/text 文本块，按“CJK 1 字 ≈ 1 token、其它 4 字符 ≈ 1 token”估算输出 token，并据此更新输出速度、Token 总量与费用；数值不做任何特殊标识，结算时直接替换为 provider usage 精确值。

所有 token 数按 K / M / B 合并显示，保留两位小数（如 `1.23M`），精确值放在悬停提示里；费用统一保留两位小数（如 `¥0.01`），不足一分显示 `¥0.00`。读数变化时以“日历式”上下滚动替换（旧值向上移出、新值从下方移入），时长 0.8s。

## 组成

| 文件 | 作用 |
|---|---|
| `index.js` | 宿主半：注册 `statShowFloat` session projection，提供价格表路由与用户效果文件路由 |
| `lib/fold.js` | 纯折叠：逐条读取 `request/header`、`turn/start`、`assistant/message`、`assistant/attempt`、`llm/retry-started`、`turn/end`，按（轮, provider/model, 高峰/空闲）分桶，并记录每轮开始/结束与解码时长 |
| `client.js` | 客户端半：brief/detail、计价、效果、隐藏原统计、`ctx.statShowFloat` 服务 |
| `zod`（npm 依赖） | 宿主半用它校验投影状态与 wire 值；安装时由包管理器解析（本地开发沿用已复制的 `node_modules/zod`） |

## 安装

从 npm（推荐）：

```powershell
dsh plugin --profile web add npm:dsh-stat-show-float
```

从 GitHub：

```powershell
dsh plugin --profile web add github:RaiuSuinTawo/dsh-stat-show-float
```

本地开发：

```powershell
dsh plugin --profile web add link:<仓库绝对路径>
```

装好后刷新浏览器页面。宿主半注册的是 wire version 2 的会话投影；如果浮窗「设置 → 诊断」提示“宿主投影版本过旧”，重启一次 Harness。

## 计价

- 内置 DeepSeek 官方 2026-10 人民币**高峰价**（每百万 token）：

  | 模型 | 缓存命中 | 缓存未命中 | 输出 |
  |---|---|---|---|
  | `deepseek-flash` | 0.04 | 2 | 8 |
  | `deepseek-v4-pro` | 0.30 | 9 | 27 |

- 空闲时段 = 高峰价 × `offPeakFactor`（默认 0.5）。高峰为北京时间周一至周五 09:00–12:00、14:00–18:00，排除内置的 2026 法定节假日；2027 年及以后只按周末判断，需补 `lib/fold.js` 的节假日表。
- 缓存写入按缓存未命中计；推理 token 按输出计。
- 高峰/空闲由宿主在**每次结算事件的时间点**判定并写进桶，前端只按桶计价。
- 一轮里换过模型时，每个 provider/model 单独一条 token 与费用；同一模型跨峰谷合并为一条并标注。
- 未收录的模型不猜价，显示 `—`，合计带 `+` 表示只含已知部分。

### 自定义单价

`$DSH_HOME/stat-show-float/prices.json`（默认 `~/.dsh/stat-show-float/prices.json`）：

```json
{
  "version": 1,
  "offPeakFactor": 0.5,
  "models": {
    "my-model": { "cacheHit": 1, "cacheMiss": 2, "output": 3 }
  }
}
```

单价按高峰价填写；不要在 `models` 里写 `provider/` 前缀（`bareModel` 会自行去掉）。浮窗「设置 → 计费单价」可直接编辑并保存（保存写入整张表）；「恢复默认」清空自定义表。

## 效果

内置：边缘流光（默认）、极轻流光、呼吸光晕、扫描线、极光、棱镜、霓虹、扫光、无动画。设置里选中的效果只在**会话进行中**（本轮尚未结束）生效；空闲时回到无动画状态，数字滚动也停止。用户可扩展：

```
$DSH_HOME/stat-show-float/effects/
  manifest.json
  aurora.css
  aurora.js
```

`manifest.json`：

```json
{
  "effects": [
    { "id": "aurora", "label": { "zh": "极光", "en": "Aurora" }, "css": "aurora.css", "js": "aurora.js" }
  ]
}
```

- `css` 会以 `<link rel="stylesheet">` 注入；`js` 以 `<script>` 注入，脚本需注册：

  ```js
  window.__DSH_USAGE_FLOAT_EFFECTS__ = window.__DSH_USAGE_FLOAT_EFFECTS__ || {}
  window.__DSH_USAGE_FLOAT_EFFECTS__['aurora'] = {
    mount(layer, api) {
      // layer: 浮窗内绝对定位、pointer-events:none 的效果层
      // api: { root, layer, getData(), reducedMotion }
      return () => { /* 清理 */ }
    }
  }
  ```

- 同 `id` 的用户效果覆盖内置同名项（内置 CSS 仍在，用户 CSS 后加载可覆盖）。
- 用户 JS 以页面权限运行，只应放你自己信任的代码。
- 尊重 `prefers-reduced-motion: reduce`。

## `ctx.statShowFloat` 服务

其它客户端插件 `inject: ['statShowFloat']` 后：

```js
const summary = ctx.statShowFloat.session()      // 会话合计（含 cost / costKnown / context / models）
const latest = ctx.statShowFloat.latest()        // 当前显示的轮次
const turn = ctx.statShowFloat.turn(3)           // 任意轮次（投影保留全部轮次）
const prices = ctx.statShowFloat.prices()
ctx.statShowFloat.subscribe((snapshot) => {})    // 每次投影/价格/效果变化
ctx.statShowFloat.setEffect('breathe')
```

快照字段：`{ version, inProgress, displayTurn, turns, session, prices, effects, effect, warnings }`。每个轮次含 `startTime`、`endTime`、`durationMs`、`decodeMs`、`decodeTokens`、`speed`、`buckets[]`（按 provider/model/峰谷分桶）、`models[]`（按模型合并后的展示条目）、`tokens`、`input/cacheRead/cacheWrite/output/reasoning`、`cost`、`costKnown`、`cacheHit`。`session` 额外含 `avgTokensPerTurn`、`totalTimeMs`、`speed`、`context`、`breakdown`。

## 隐藏了哪些原统计

- `[data-composer-dock]`（输入框下方统计行与上下文圆环）
- `[data-turn-tail]` 里带 `aria-haspopup="dialog"` 的本轮用量按钮
- 主题 `dsh-claude-style` 的 `.dsh-claude-inline-stats`、`.dsh-claude-footer-line`、`.dsh-claude-context-meter`、`[data-dsh-claude-context-meter]`

挂载后探测这些目标是否仍然可见；仍可见时只在浮窗「设置 → 诊断」里提示具体选择器，**不改全局设置**。CSS 依赖宿主/主题的 DOM 标记，宿主或主题升级后可能需要补选择器。

## 已知限制

- 节假日表只覆盖 2026；跨年需要更新。
- 没有 `request/header` 且没有 `assistant/message` 的失败 attempt 无法确定模型，会落在“未知模型”桶（token 仍然计数，费用显示 `—`）。
- 每轮输出速度按“首 token → 结算”的解码时长计算；没有首 token 的结算显示 `—`。
- subagent 聚合只覆盖 `subagentCatalog` 中能在本地找到会话（live 或持久化）的子会话；external subagent 没有本地会话时无法计入。子会话若带 fork 继承前缀，其投影按全量计算，可能重复计入父会话前缀。
- 本轮速度只加权父轮时间窗内开始的子会话 turn；跨窗子会话仍计入 token/费用合计，但不计入该轮速度。
- 流式估算只按可见 reasoning/text 字符计，不包含工具参数、隐藏块与输入侧成本；高峰/空闲判断在客户端不查法定节假日，结算时以宿主精确值为准，因此数字会在结算时纠偏一次。
- 浮窗位置、尺寸、折叠状态、选中的效果存在浏览器 `localStorage`；自定义单价与效果文件存在宿主。
- 隐藏原统计依赖 DOM 标记，不会修改 `ui-chat.performanceUsage` 等全局偏好。

## 开发自检

```bash
node test/fold.test.mjs   # 折叠、高峰时钟、每轮解码时长
node test/host.test.mjs   # 投影 wire、价格路由、效果路由
```

`node --test` 在受限沙箱里会因 spawn EPERM 失败；直接 `node test/*.test.mjs` 即可在进程内跑。
