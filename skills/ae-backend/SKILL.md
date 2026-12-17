---
name: ae-backend
description: 仅在点名 ae-backend 或 AE 后端时开发、修复或检查服务、接口与数据访问。Explicit AE backend requests only.
license: GPL-2.0-only
---

# 后端实现与修复

按用户要求的结果和范围执行。只读分析给证据、未知条件和最小对照；若缓存、对象或会话归属影响结论，固定输入顺序，分别推演共享与独立实例。仅解读诊断时说明来源、范围及行为影响，不运行命令；仅 Lint 时只检查指定范围。

## 按需实现

`mode=dev` 依契约开发，`mode=fix` 据复现或调用链最小修复。沿用项目分层和版本，保留已有改动。先确定输入、预期结果及不能发生的副作用。片段足够就直接处理；假设与证据冲突时，用能区分原因的最小用例核对。

高推理（`high` 及以上）优先检验会推翻当前方案的反例：并发、重试或部分失败时，固定业务键，改变执行顺序或失败点，对照返回值、最终状态和副作用次数。其他档位遇到同类风险也要核对。结论有据且必跑项已覆盖就停止扩查。

只为未决问题选读：[Java](references/java.md)、[Python](references/python.md)、[Go](references/go.md)、[Rust](references/rust.md)、[C](references/c.md)、[C++](references/cpp.md)、[C#](references/csharp.md)。混合或未明查[索引](references/languages.md)。

- 核对校验、身份、权限、事务和错误语义。跨模块、重试或状态变更追踪[调用链](references/architecture.md)到提交点，验证失败后的实际状态。契约变化同步定义、两端和测试。
- 涉及读取、批写或迁移时选读[数据与规模](references/data-and-scale.md)。Java 数据访问、Mapper 或 SQL 改动按需配合[专项检查](references/data-access-lint.md)，开发前确认现有覆盖和改前版本。

## 验证与授权

涉及 Java 数据访问、Mapper、SQL 或迁移时自动补跑[专项检查](references/data-access-lint.md)。其他语言涉及数据、异步、并发或资源管理时，按[设计检查](references/lint.md)补跑相关 `--design` 规则。先核对实际覆盖，仅补缺项。无关改动跳过专项。用户明确要求三轮 Loop、完整迭代或深度验收时，加载[三轮英文模板](references/engineering-loops.md)。

代码改动默认跑[项目 Lint](references/lint.md)，只对受影响文件补缺项，尊重阈值、关闭和排除设置。纯文档跳过。实测主路径及相关失败边界，按风险补编译和回归。跨模块契约、权限或持久化行为变更，或明确要求门禁时，直接用[交付检查](references/delivery-gate.md)执行并生成报告。

用合成夹具或临时依赖，不连接用户管理的数据源。启动服务或调用接口前确认临时隔离或明确授权的隔离配置；本地地址、凭据、只读 SQL 均不足为证。认证或 HTTP 成功后仍须核对业务结果及适用的提交记录和副作用。

进程未能启动就停止探测同一执行器，改走可用的独立路径，继续其余工作。仅在修复、证据或条件变化后复验。按要求交付，简述实测命令、范围和结果；受阻项给原因、复现和预期，不把方案当实测。

Git 写入、部署、迁移、真实数据修复分别授权。不得硬编码凭据或暴露密钥、身份、敏感日志与内部错误细节。
