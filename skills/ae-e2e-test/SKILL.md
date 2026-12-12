---
name: ae-e2e-test
description: 仅在点名 ae-e2e-test 或 AE 用例级端到端测试时执行或编写浏览器用例。Explicit requests for AE browser test cases.
license: GPL-2.0-only
compatibility: Requires a browser and an isolated application. Bundled delivery scripts require Node.js 20+. See browser guidance for optional adapters.
---

# 用例级端到端测试

| 模式 | 行为 |
| --- | --- |
| `mode=test-only` | 运行明确选择的现有脚本和配置，只收集证据，不改脚本或产品代码 |
| `mode=script` | 在项目现有测试目录编写或更新目标用例，然后执行并核验结果 |

显式模式优先；“只跑已有脚本”使用前者，“编写并运行”使用后者。缺省且已有对应脚本时先执行；需要新建时先确认请求已包含编写范围。

按目标用户动作和预期结果选择相关用例。编写时复用项目 fixture、选择器和认证封装，按[用例与证据](references/cases-and-evidence.md)断言实际行为。运行前证明应用使用测试拥有的临时数据源或明确授权的隔离环境。登录态、URL 和服务健康不能证明隔离。

优先使用项目 runner，交互验收缺少合适入口时可用[本机浏览器](references/browser.md)。检查实际报告，必要时读取截图或 trace 核对画面和断言。记录命令、收集和各状态数量、退出状态与附件位置。零用例或全局 setup 失败不得报通过。

区分产品、测试、规格与环境原因。只执行模式仅报告；编写模式可修有证据支持的测试问题。仅在出现新证据、不同方案或环境变化时复验受影响用例，复用其余有效证据。超出授权的产品修复只报告根因与边界。

不得删除断言、无理由跳过、加重试或擅自更新视觉基线掩盖失败。缺少浏览器、认证或隔离条件时标记阻塞，不声称实际验收通过。敏感认证与取证材料保持本地私密；Git 写入和外部发布另需授权。

日常任务在会话中汇报。交付涉及跨模块契约、权限或持久化行为的变更，或用户、项目要求门禁时，用[交付检查](references/delivery-gate.md)执行必跑项并生成报告。
