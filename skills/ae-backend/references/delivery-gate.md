# 交付检查

交付跨模块契约、权限或持久化行为的变更，或用户、项目明确要求门禁时，使用本页流程。先确定必跑项，直接用门禁执行，避免为了补报告重复运行。普通任务用项目入口验证，在会话中说明命令、范围、结果和缺口。只读审查不自动写报告。

修改代码时，将项目 Lint 命令和每次补跑列为必跑的 `command`，用 `lintScope` 写明文件或模块及检查规则。门禁将该范围、cwd、命令、参数及执行结果保存在 gate-report.json。命令参数仅放可公开的路径和选项。新违规修复后复跑，历史诊断以改前样例或差异为依据单列。带 `lintScope` 的命令约定退出码 1 为违规、2 为无法验证；项目工具语义不同时按实际结果适配。已知工具缺失、解析不兼容、预期文件漏扫时，用 `blocked` 记录必跑项，并在 `detail` 中说明具体原因。例如：

```json
{"id":"module-lint","kind":"blocked","required":true,"lintScope":"src（项目规则）","detail":"缺少项目锁定的分析器"}
```

将[专项数据访问检查](data-access-lint.md)纳入门禁时，以可信 `--base`、`--baseline` 或项目已经要求的严格模式执行。只有报告模式时，用 `blocked` 标记无法验证增量违规的必跑项，并把当前诊断单独交付。

在目标项目证明检查使用隔离资源后，用现有 runner 编写本次 manifest。前置条件缺失时，把必跑项的 kind 设为 blocked，继续独立检查。

```json
{
  "schemaVersion": 1,
  "mode": "repair",
  "inputs": ["package.json", "src/changed-file.js"],
  "checks": [
    {"id": "target-tests", "required": true, "kind": "test", "command": "node", "args": ["--test", "tests/target.test.mjs"], "format": "node"}
  ]
}
```

从项目根调用技能内的 gate.mjs，传入 manifest、gate-report.json 的相对路径。产物放进本地忽略目录。Git 追踪变更自动进入指纹，未追踪的相关文件与非 Git 项目的输入显式列在 inputs 中。Windows 可指定 npm.cmd。各项可设置 cwd、timeoutMs，以及有证据支持的 category。

测试格式为 node、junit、playwright、vitest 或 counts。后四种在 report 指定本轮证据目录中的文件名。参数里的 {evidence} 替换为该目录，runner 也可读 AE_GATE_EVIDENCE_DIR。JUnit 多份报告先汇总，自定义 counts 必须通过实际 runner 报告得到 passed、failed、skipped 三个计数。

退出码 0、1、2 分别表示通过、失败、阻塞。根据断言和前置条件归因到 environment、source 或 test-assets，未定位前保留未定。规格冲突属于阻塞。只执行测试使用 `read-only`，不改产品或测试。获准实施、修复时使用 `repair`，仅修复证据支持且授权内的问题。

复验时可在报告路径后附上一轮报告和修复记录文件，格式为 `[{"check":"target-tests","category":"source","rootCause":"stable-cause-id"}]`。使用同一份清单、稳定的根因标识及本轮真实证据。脚本记录轮次，每次调用只运行一轮。出现新证据、不同解法或环境变化时再复验，遵守用户预算。没有进展时停止重复尝试，说明缺口并继续独立检查。不得拼接不同代码状态的通过结果。

设计检查沿用 `lintScope` 记录实际文件、规则和检查结果。`coverage.complete=false` 时逐项说明 `gap`，必需的分析路径缺失时将该检查登记为 `blocked`。有复核项时列出位置、证据及核验方法。仅报告的结果不能证明增量门禁通过。使用[三轮模板](engineering-loops.md)时按轮交接，最终验收只接受同一代码状态的完整证据。
