# 交付检查

修改代码时，将项目 Lint 命令和每次补跑列为必跑的 `command`，用 `lintScope` 写明文件或模块及检查规则。门禁将该范围、cwd、命令、参数及执行结果保存在 gate-report.json。命令参数仅放可公开的路径和选项。新违规修复后复跑，历史诊断以改前样例或差异为依据单列。工具缺失、解析不兼容、预期文件漏扫时，用 `blocked` 记录必跑项，并在 `detail` 中说明具体原因。例如：

```json
{"id":"module-lint","kind":"blocked","required":true,"lintScope":"src（项目规则）","detail":"缺少项目锁定的分析器"}
```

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

退出码 0、1、2 分别表示通过、失败、阻塞。根据断言和前置条件归因到 environment、source 或 test-assets，未定位前保留未定。规格冲突属于阻塞。read-only 保留只执行语义。repair 模式直接修复有证据且在授权内的问题，再复跑必跑项。调用时可在报告路径后附上一轮报告和修复记录文件，格式为 `[{"check":"target-tests","category":"source","rootCause":"stable-cause-id"}]`。同一根因最多两轮。脚本执行门槛与回归，代理根据证据完成修复。
