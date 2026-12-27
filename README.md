# dsh-prompt-optimizer · 提示词优化包

面向编程任务的 DSH 插件：把「⑤个性化画像 → ④方案确认 → 启用 → ①交付前自测 → ③学习性代码优化 → ②术语表 / ⑥简洁交付」做成一个可持久化的优化包。

**v0.2.1** 在宿主半边（规则注入 + 6 个模型工具）之外，增加了浏览器半边：左侧栏「提示词优化包」入口 + 面板 + ⑤ 问卷窗口（12 题、4 分钟倒计时、实时风格预览、自动保存、断点续答、第 1 题多选）。④ 方案确认与启用仍在对话中由模型调用工具完成。

v0.2.1 修复了 v0.2 的真实环境问题：客户端在 `main` 槽尚未就绪时直接 `register` 会抛错并中断 `apply`，导致侧栏入口从未注册；现在 `main` 与 `sidebar.panellist` 都通过 `ctx.slots.inject` 等待槽位，并补上 `dsh.client.inject` 的 connection/locale/layout/sidebar 依赖。

> 安装本身不等于启用：首次进入编程任务或用户要求启用时，模型会先走完 ⑤ 和 ④（常规缺项 + 最多 2 个创意选项，用户确认），调用 `optimizer_activate` 后才会注入完整的 ①–⑥ 规则。

## 已实现 / 暂缓

| 框架项 | v0.2.1 实现 |
| --- | --- |
| ① 交付前自测 | 规则注入：实际运行测试/程序、对照基线判断可优化项、C 端视角自检（完成度/可理解性/冗余/风险披露）、中/重型改动说明「原设计→改动→收益/代价」并附证据 |
| ② 用户理解→专业术语 | 规则注入：口语映射专业术语、不生造；正文按风格卡；交付末尾术语表（用户原话→术语→释义→置信度） |
| ③ 学习性代码优化 | 规则注入 + 跨对话经验库：`optimizer_experience_search` / `optimizer_experience_add`；效率回退≥5% 不采纳；改前备份、改后测试、可回滚；只存已验证经验 |
| ④ 方案扩展 | 规则注入 + 启用前门禁：`optimizer_activate` 要求 ⑤ 画像存在且 `userConfirmed=true`；需求时/单功能完成/总交付时各扩展一次（常规缺项 + ≤2 个创意选项） |
| ⑤ 个性化测试 | 12 题、4 分钟题库 + 评分 + 语言风格卡；**浏览器窗口**支持进度/倒计时/实时预览/自动保存/断点续答/q1 多选；工具 `optimizer_quiz_get` / `optimizer_profile_submit` 仍可用于对话流程 |
| ⑥ 语言输出 | 规则注入：结论先行、删寒暄/重复/流水账；不省略关键约束、风险、变更点、证据与下一步 |
| ⑦ UI | **v0.2 部分实现**：左侧栏入口 + 状态/风格卡面板 + ⑤ 问卷窗口；创意 B「优化包工作台」（经验库管理、④记录、自测报告、暂停/恢复）仍待定 |

注意：

- ① 的“跑测试”和 ③ 的“改代码”由宿主 agent 使用 DSH 现有命令/文件工具完成；本插件负责规则、门禁、画像、经验库与状态持久化，**不重复实现一个 shell 或测试运行器**。
- ⑤ 的“需训练”落成「12 题画像 + 语言风格卡 + 交付后反馈/可重测」，不做模型微调。
- ⑤ 的题目只用于表达偏好适配，不是临床/心理测量诊断；所有数据保存在本地。
- 启用门禁的 `userConfirmed` 由模型在用户明确确认后传入，属于**流程约束**，不是身份验证；实际使用时请核对模型是否完成了 ④ 再同意。
- **升级/新增浏览器半边后要重启 DSH** 才能加载新的宿主代码与客户端 bundle；纯回答规则在已启用状态下继续生效。

## 安装

在 DSH 设置 → Plugins → 添加本地包，选择本目录；或把本目录链接进 profile：

```json
{
  "dependencies": {
    "dsh-prompt-optimizer": "link:/absolute/path/to/dsh-prompt-optimizer"
  },
  "dsh": {
    "profile": {
      "bundles": ["...", "dsh-prompt-optimizer"]
    }
  }
}
```

如果 DSH CLI 在 PATH 中，也可以：

```bash
dsh plugin --profile desktop add link:C:/Users/30144/Downloads/dsh-prompt-optimizer
```

DSH 的 `plugin add` 会同时写入 profile 的 `dependencies` 与 `bundles`（本机已在临时 profile 上验证）。

装好后**重启 DSH**（宿主半边与客户端模块在启动时加载；本仓库没有在运行 `pnpm run dev:web`，不会热更）。

## 使用

### 用窗口完成 ⑤

1. 重启 DSH 后，左侧栏点「提示词优化包」。
2. 面板显示当前阶段（尚未测试 / 待启用 / 已启用）、语言风格卡、④ 已确认方案与经验库条数。
3. 点「开始 ⑤ 测试（约 4 分钟）」或「重新测试 / 修改画像」打开窗口。
4. 12 题：第 1 题角色可多选（如 学生 + 后端开发）；其余单选。右侧实时预览语言风格卡，未答项显示「待选择」。
5. 答案每次变化后约 400ms 自动保存；关闭窗口可从上次进度继续；倒计时到 0 仍可继续提交。
6. 提交后生成正式语言风格卡并保存到 `~/.dsh/prompt-optimizer.json`。若优化包已启用，重测会保持启用状态。

> ⑤ 完成后如果还未启用，请回到对话让助手给出 ④ 方案确认，确认后模型会调用 `optimizer_activate`。

### 在对话里启用

1. 开始任意编程/方案任务（或直接说“启用优化包”）。
2. 模型先调用 `optimizer_quiz_get`，一屏列出 12 题；按题号回复选项字母（如 `1A 2B 3C…`；q1 可 `1A+B`，4 分钟内）。
3. 模型提交答案，得到语言风格卡（状态变为 `profiled`）。
4. 模型给出 ④ 的常规缺项与最多 2 个创意选项；你明确确认后，模型调用 `optimizer_activate`（状态变为 `active`）。
5. 之后每个编程任务自动带上优化规则与风格卡；改代码前会检索经验库，验证通过后的经验会写回、跨对话可用。
6. 随时可以问“优化包状态”，模型调用 `optimizer_status` 查看阶段与画像卡。

## 六个工具

| 工具 | 作用 |
| --- | --- |
| `optimizer_status` | 查看阶段（未测试/待启用/已启用）、语言风格卡、已确认方案、经验库条数 |
| `optimizer_quiz_get` | 返回 12 题、4 分钟的 ⑤ 表达偏好测试文本，可直接展示 |
| `optimizer_profile_submit` | 提交 `answers`（q1..q12 → 字母/id/原文），生成并保存语言风格卡；q1 可用 `A+B` 多选 |
| `optimizer_activate` | 在 ⑤ 已完成且 ④ 经用户明确确认后启用优化包 |
| `optimizer_experience_search` | 按关键词/中文二元组检索③经验库，默认返回 3 条 |
| `optimizer_experience_add` | 写入一条已验证（`verified: true`）的③经验；重复条目不重复写入 |

## 窗口的宿主接口（仅浏览器半边使用）

| 端点 | 作用 |
| --- | --- |
| `POST /api/prompt-optimizer/state` | 阶段、画像卡、④方案、草稿、经验库条数、公开题库 |
| `POST /api/prompt-optimizer/draft` | 保存/清除⑤草稿（含剩余秒数）；答案清空时清除草稿 |
| `POST /api/prompt-optimizer/preview` | 根据部分答案生成本地实时风格卡预览（未答项=待选择） |
| `POST /api/prompt-optimizer/submit` | 校验 12 题 → 保存画像、清空草稿；已启用时保持启用 |

端点通过 DSH 认证后的 `/api` 通道注册（`connection.fetch.register`），浏览器用 `connection.rpc.call('/api', 'prompt-optimizer/<endpoint>', payload)` 调用。

## 数据与重置

所有运行数据都在用户目录，不进安装包：

- `~/.dsh/prompt-optimizer.json`：阶段、⑤画像（原始答案 + 语言风格卡）、④已确认方案、⑤未提交草稿
- `~/.dsh/prompt-optimizer-experience.json`：③经验库

优先读取环境变量 `DSH_HOME`。要重置：关闭/卸载插件后删除这两个文件即可（重新启用会从 `onboarding` 开始）。卸载在 DSH Plugins 页停用或移除该 bundle。

## 验证

```bash
# 宿主半边：门禁、12题、多选、草稿、RPC、持久化、经验库、跨实例复用、teardown
node test/host-smoke.mjs

# 浏览器半边：模块注册、样式、侧栏/主面板、初始渲染、纯函数（多选/计数/计时）
node test/client-smoke.mjs
```

本机没有全局 `node` 时，用 DSH 自带 Electron-as-node：

```bash
ELECTRON_RUN_AS_NODE=1 "/c/Users/30144/AppData/Local/Programs/DeepSeek Harness/DeepSeek Harness.exe" test/host-smoke.mjs
ELECTRON_RUN_AS_NODE=1 "/c/Users/30144/AppData/Local/Programs/DeepSeek Harness/DeepSeek Harness.exe" test/client-smoke.mjs
```

当前测试输出：`prompt optimizer host: OK`、`browser half: OK`；启用后的规则段约 850 字符（中文粗估约 500 token）。

真实加载验证（2026-12-27，v0.2/v0.2.1）：

- 临时 `DSH_HOME` + web 模板创建临时 profile，`dsh plugin --profile opttest add link:...` 安装后启动临时 DSH。
- `DSH_PROMPT_OPTIMIZER_DEBUG=1` 的 debug 日志确认：`apply: mounted stage=onboarding; ...` 且四条 `/api/prompt-optimizer/*` 路由注册成功。
- 用页面登录 cookie 实际请求 `/api/prompt-optimizer/state` 与 `/api/prompt-optimizer/preview` 均返回成功；preview 对 `q1=["student","backend"]` 生成 `角色=学生+后端开发（入门）`。
- 首页 HTML 的 plugins 列表包含 `dsh-prompt-optimizer/client.js`；抓取合并 bundle 后确认其中有本插件代码。
- 真实桌面会话首启时发现侧栏入口缺失；按上面的槽位注册与依赖修复后（v0.2.1），真实桌面侧栏已显示「提示词优化包」，面板正常显示阶段、语言风格卡、④已确认方案与经验库条数。
- 限制：本轮没有可用的浏览器自动化环境；窗口内按钮点击/计时交互未做完整端到端自动化。已用 vm + fake React（模拟槽位未就绪）测注册与纯函数，真实 DSH 侧验证了客户端 bundle 下发、RPC 往返与侧栏入口/面板显示。

## 结构

| 文件 | 作用 |
| --- | --- |
| `package.json` | 包清单：`dsh.bundle.patch`、`dsh.client.platform=web`、导出 `./client`、图标 |
| `cordis.patch.yml` | 插件行 `insert`（id `dsh-prompt-optimizer`） |
| `index.js` | 宿主半边：状态/经验库初始化、6 个工具、prompt section（order 5100）、RPC 路由注册、teardown |
| `client.js` | 浏览器半边：侧栏入口 + 面板 + ⑤ 问卷窗口（倒计时/进度/预览/自动保存/断点续答） |
| `lib/state.js` | `~/.dsh/prompt-optimizer.json` 读写；`onboarding → profiled → active` 阶段、⑤草稿 |
| `lib/quiz.js` | 12 题题库、公开题面、答案解析（q1 多选）、语言风格卡、实时预览 |
| `lib/experience.js` | 独立经验库文件读写、校验、去重、关键词/中文二元组检索 |
| `lib/tools.js` | 6 个工具 schema、参数校验、文本渲染 |
| `lib/prompt.js` | 三段提示词：未启用 / 待启用 / 已启用（①–⑥ 规则 + 风格卡） |
| `lib/rpc.js` | 浏览器半边的 state/draft/preview/submit 路由处理与参数清洗 |
| `locale/*.json` | 插件页标题与描述 |
| `icon.svg` | 插件页图标 |
| `test/host-smoke.mjs` | 宿主侧 smoke 测试（含 RPC） |
| `test/client-smoke.mjs` | 浏览器侧 smoke 测试（注册 + 渲染 + 纯函数） |

## 设计说明

- **门禁是阶段机**：`onboarding`（只注入启用流程）→ `profiled`（等待④确认）→ `active`（注入完整规则）。未激活时完整规则文本不会进入 prompt，避免“还没测就生效”。
- **窗口只管 ⑤**：④ 方案确认与启用仍由对话中的 `optimizer_activate` 完成，窗口不会绕过用户确认。
- **草稿与提交**：草稿只保存部分答案与剩余秒数；提交会校验 12 题、写入画像并清空草稿；已启用状态下的重测不会把状态降回 `profiled`。
- **q1 多选**：第 1 题角色支持多选（窗口内多选按钮；对话中 `A+B`）；答案在画像里存为 id 或 id 数组，风格卡显示为 `学生+后端开发`。
- **工具始终注册**：六个工具在三个阶段都存在，因为启用流程本身需要它们；这是与“关闭时工具完全消失”的识图模式的主要区别（当前没有独立总开关，卸载/移除 bundle 即停用）。
- **经验库单独存**：按框架要求独立文件、跨对话读取；只接受 `verified=true` 的条目；改代码前检索，默认 top-3；最多 500 条，重复场景+原写法+新写法不重复写入。
- **样式画像只影响表达**：结构与语气按风格卡，但关键风险、证据与约束始终保留（规则里明确“正确性与安全优先”）。
- **规模**：v0.2.1 实测安装目录约 172 KB（18 个文件，文本合计约 123 KB；纯 JS/文本，无依赖、无运行时、无模型）；用户数据另计。实际大小可在仓库根执行 `du -sh .` 查看。
