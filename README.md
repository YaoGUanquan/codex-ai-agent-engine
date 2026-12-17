# AI Agent Engine for Codex

为 Codex 提供八项工程技能，涵盖可编辑原型、需求澄清、前后端开发和分层测试。

安装后，在对话中明确点名所需技能即可使用。例如：`$ae-backend 排查订单重复创建问题`。

**当前版本 `0.10.0`** · [English](README.en.md) · [安装与迁移](INSTALL.zh-CN.md) · [更新记录](CHANGELOG.md)

## 功能介绍

| 你要做什么 | 使用哪个技能 |
| --- | --- |
| 制作可编辑原型、收集批注并导出可离线打开的交付包 | `ae-spec` |
| 把模糊需求整理成可执行方案和验收标准 | `ae-grill` |
| 开发或修复前端页面、交互 | `ae-frontend` |
| 实现后端服务、接口，排查问题根因 | `ae-backend` |
| 为函数或模块补充单元测试并执行 | `ae-unit-test` |
| 验证接口、认证、数据持久化等环节的配合 | `ae-integration-test` |
| 编写或执行浏览器端到端测试用例 | `ae-e2e-test` |
| 建设端到端测试基础设施、套件和持续集成 | `ae-e2e-suite` |

八个技能可以分别安装、分别调用，也可以由单个代理执行。使用一个技能不要求安装其余技能，调用技能不强制启动完整开发流程或多代理编排。宿主支持且符合用户指令时，主代理可在当前任务范围内委派独立子任务，并负责整合结果和最终验收。

## 安装

### 环境要求

- Node.js 20 或更高版本。
- 支持 Agent Skills 的宿主，例如已接入技能目录的 Codex。
- 能够访问 GitHub 和 npm。

### 安装到当前项目

在项目目录打开终端，执行：

```bash
npx skills add YaoGUanquan/codex-ai-agent-engine -y -s '*'
```

这会通过标准 [skills CLI](https://www.npmjs.com/package/skills) 安装八个技能。安装完成后，在宿主的技能列表中确认出现 `ae-*` 技能。

只安装某个技能：

```bash
npx skills add YaoGUanquan/codex-ai-agent-engine -y -s ae-backend
```

### 安装到用户级

需要在多个项目中使用时，可以安装到用户级：

```bash
npx skills add YaoGUanquan/codex-ai-agent-engine -g -y -s '*'
```

列出可安装技能、手动复制、npm 安装和卸载等操作，见[完整安装说明](INSTALL.zh-CN.md)。

## 快速使用

在 Codex 对话中输入技能名和具体任务：

```text
$ae-spec 把订单审核做成可编辑的多页面原型
$ae-grill 我要改造登录流程，请先帮我明确需求和验收标准。
```

```text
$ae-frontend 实现订单列表的状态筛选，沿用项目现有组件和样式。
```

```text
$ae-backend 排查重复提交导致的订单重复创建问题，并修复根因。
```

```text
$ae-unit-test 为订单金额计算补充边界测试，并执行相关用例。
```

测试类任务也可以单独调用：

```text
$ae-integration-test 验证下单到支付的接口交互和数据持久化。
```

```text
$ae-e2e-test mode=test-only 运行现有结账流程的浏览器测试。
```

```text
$ae-e2e-suite 整理项目的端到端测试套件和持续集成配置。
```

请说明预期结果、修改范围，以及可用的测试环境。涉及外部服务、数据库或浏览器的任务，需要相应环境和权限才能完成验证。

### 按任务选用专项指导

点名技能后，先看本次涉及的模块和实际依赖，只选用相关资料。无需指定模型或预先安装其他技能。

- `$ae-backend` 从入口直达 Java、Python、Go、Rust、C、C++ 或 C# 专题，混合项目可查[语言索引](skills/ae-backend/references/languages.md)。例如排查 Java 订单分页时核对权限、总数和查询次数；出现部分提交再追踪[事务和调用链](skills/ae-backend/references/architecture.md)。
- `$ae-frontend` 按项目选择 [JS/TS](skills/ae-frontend/references/javascript-typescript.md)、[Vue](skills/ae-frontend/references/vue.md) 或 [React](skills/ae-frontend/references/react.md)。新页面按[用途与设计稿](skills/ae-frontend/references/design.md)组织内容，卡顿和重复加载按[性能诊断](skills/ae-frontend/references/performance.md)比较实测结果。

```text
$ae-backend 查清为什么列表只返回 10 行却读取了全部订单，保留权限和精确总数。
$ae-frontend 修复快速切换筛选时旧结果覆盖新结果的问题，验证详情返回和窄屏操作。
```

### 验证和交付

技能根据目标和证据选择实现方式。需求追问可以合并独立问题；需要前一个答案才能确定下一步时分开问，也可指定每次只问一题。

普通任务直接在会话中说明检查范围和结果。交付跨模块契约、权限或持久化行为的变更，或用户、项目明确要求门禁时，开发和测试技能用 `gate-report.json` 记录必跑项。只执行测试不修代码，只读分析不自动写报告。相同根因可根据新证据、不同方案或环境变化继续修复和验证；没有进展时停止重试并说明阻碍。

点名 `$ae-frontend` 或 `$ae-backend` 开发、修复代码时，交付前默认检查本次改动，无需另提 Lint。先运行项目命令，按文件或模块补齐缺少的规则；尊重项目阈值、明确关闭和排除设置。前端按缺失规则分组检查。Java 默认允许双层 `for`，第三层报错；是否存在重复查库或低效匹配另行审查。C# 使用项目启用的 Roslyn 分析器。纯文档修改跳过代码 Lint。

涉及数据访问、异步并发、资源、请求或生命周期的改动会按项目覆盖情况补跑[后端设计检查](skills/ae-backend/references/lint.md)或[前端设计检查](skills/ae-frontend/references/lint.md)。[Java 与 SQL 专项](skills/ae-backend/references/data-access-lint.md)覆盖 53 条规则。用 `--json` 查看增量和覆盖缺口，用 `--report-dir` 导出 Markdown 和 CSV。需要三轮实施、纠偏和验收时可选用[后端](skills/ae-backend/references/engineering-loops.md)或[前端](skills/ae-frontend/references/engineering-loops.md)英文模板。

```text
$ae-backend 检查 src/main/java 的 Java 嵌套与复杂度。
$ae-backend 检查本模块的 Python、Go 或 Rust 代码。
$ae-frontend 检查 src 中 JavaScript、TypeScript 和 Vue 脚本的嵌套与复杂度。
```

命令、依赖和自定义配置见 [后端 Lint](skills/ae-backend/references/lint.md) 和 [前端 Lint](skills/ae-frontend/references/lint.md)。后端开发默认按模块应用 [对应语言的开发检查](skills/ae-backend/references/languages.md)。

新版发布后，新安装会取得该来源提供的规则。通过标准 CLI 从可更新来源安装的用户，在相应作用域执行 `npx skills update -p`（项目）或 `npx skills update -g`（全局），核对已安装技能目录并在新会话点名技能。固定旧版本时先更新版本引用。本地路径来源可重新执行原安装命令，手动复制的安装需重新同步整个技能目录，个人外置配置由使用者对照新版合并。构建或 CI 需要在项目中另行接入。

## 常见问题

### 这是一个完整应用或 Codex 插件吗？

当前版本是 **Agent Skills 技能集合**，通过宿主加载技能文件工作。无需启动独立服务。`0.5.0` 已替代旧版的插件和专用安装脚本。

### 安装后会自动执行所有技能吗？

不会。需要在对话中明确点名技能，例如 `$ae-frontend` 或 `使用 ae-grill`。调用后只执行当前请求范围；是否使用原生子代理，遵循宿主能力和用户指令，委派不扩大授权范围。

### 可以只复制一个技能吗？

可以。完整复制 `skills/<技能名>/` 目录，并保留其中的 `SKILL.md` 和 `references/`，放到宿主对应的技能目录即可。

### 怎样从旧版升级？

如果仍在使用旧插件或旧安装脚本，先在宿主中移除旧入口，再用上面的 skills CLI 安装。不要同时保留同名旧技能。

个人文档、记忆、配置和备份请保留。本项目不会自动清理这些数据。详细步骤见[安装与迁移](INSTALL.zh-CN.md)。

### 技能会自动提交代码或部署吗？

调用技能不等于授权 Git 提交、推送、合并、部署或真实数据库写入。这些操作仍需用户明确授权。

### 安装成功是否代表所有功能都已验证？

安装成功表示技能文件已安装。实际执行效果还取决于宿主、模型、项目代码和测试环境。静态检查通过不能代替真实接口、浏览器或生产环境验收。

## 开发

以下内容面向修改技能或维护仓库的开发者，普通使用无需执行。

```bash
npm install
npm test
npm run check
npm run check:smoke
npm run check:lint
```

`check` 验证语法、技能元数据、资源引用、仓库结构、版本说明和公开内容边界。`check:smoke` 执行隔离复制烟测。`check:lint` 在临时项目验证 ESLint、Checkstyle 和数据访问专项规则，需要 Node.js、npm、Git、JDK 11+、Maven 和可用的依赖来源或缓存。

[前后端评测题包](tests/skill-evals/README.md)包含 20 道独立题目和评分表。`node --test tests/skill-evals.test.mjs` 离线检查正反例、判分和用量统计。真实模型对照由评审者手动启动。取得记录后，用 `node tests/skill-evals/usage.mjs ../runs.json` 比较同条件下的未缓存输入、输出和工具调用，结合逐题评分判断效果。上游参考版本和许可见 [NOTICE](NOTICE.md)。

### 仓库结构

```text
skills/       八项技能及各自的参考资源
tools/        仓库校验和测试工具
tests/        回归测试
docs/         公开模板、参考资料和发布清单
```

技能修改以 `skills/` 为唯一来源。每个技能的资源需要完整包含在自己的目录中。npm 安装包仅分发 `skills/`、`LICENSE` 和 `NOTICE.md`。

个人过程记录、交接和长期记忆不写入本公开仓库。开发规则见 [AGENTS.md](AGENTS.md)，发布前检查见[发布清单](docs/release-checklist.md)。

## 最近更新

### 0.10.0（2026-12-17）

- 前后端按改动范围补跑设计检查。Java 与 SQL 专项覆盖 53 条规则，可导出 Markdown、SQL 专项和 CSV。
- Rust 可选引擎支持 Git 基线比较与结果缓存。Node.js 仍是默认入口，Rust SQL 解析用于对照，Java 继续生成正式诊断。
- 新增前后端英文三轮 Loop 模板，用于实施、反例纠偏和最终验收。

### 0.9.0（2026-12-16）

- `ae-backend` 新增按需运行的 Java、MyBatis 和 SQL 数据访问检查。使用改前基线拦截新增或加重的明确违规，保留历史问题和需人工复核的提示。
- 补充大表查询、批量写入和迁移审查指南，扩展至 20 道对照评测题。

### 0.8.0（2026-12-12）

- 前后端技能按任务读取七种后端语言、JS/TS、Vue、React、设计和性能指导。新增 16 道对照题，支持离线评分和 Token 用量比较。

### 0.7.0（2026-12-12）

- 独立的需求问题可以一起问。普通任务直接汇报检查结果，涉及跨模块契约、权限、持久化或明确要求门禁时生成交付报告。
- 有新证据、不同方案或环境变化时，同一根因可以继续修复和复验，保留每轮记录。
- 前端按缺失规则批量补跑 ESLint。Java 默认允许双层 `for`，第三层报错。检查结果区分代码违规与工具或扫描阻塞。

### 0.6.0（2026-12-10）
- 前后端开发默认运行 Lint，按项目配置补跑缺项，并记录命令与范围。新增 Java 的 EmptyCatchBlock，以及 JavaScript、TypeScript 和 Vue 的 no-unsafe-finally。

- 新增 `ae-spec`，支持可编辑原型、批注、修订确认和离线交付，内置 82 个组件与图表。
- 六个开发和测试技能分别提供交付门槛。Java 测试技能新增 Spring Boot 项目画像。
- 原型、前端和两种端到端测试技能可调用 Windows Slipwing 或 Playwright 进行浏览器验收。

完整版本历史与迁移背景见 [CHANGELOG.md](CHANGELOG.md)。

## 问题反馈

请通过 [GitHub Issues](https://github.com/YaoGUanquan/codex-ai-agent-engine/issues)反馈问题，并提供版本、宿主、调用的技能、复现步骤和预期结果。日志和截图中请隐藏密钥及私人信息。

## 许可证与致谢

本项目使用 **GPL-2.0-only**，许可证和来源说明见 [LICENSE](LICENSE)、[NOTICE.md](NOTICE.md)。

能力划分参考 [AI Agent Engine](https://gitee.com/jiangqiang1996/ai-agent-engine)，技能指令由本项目独立实现。
