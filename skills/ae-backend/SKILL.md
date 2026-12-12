---
name: ae-backend
description: 仅在点名 ae-backend 或 AE 后端时开发、修复或检查服务、接口与数据访问。Explicit AE backend requests only.
license: GPL-2.0-only
---

# 后端实现与修复

只读分析说明证据、未知条件和最小对照。若对象、缓存或会话归属影响结论，固定输入和顺序，写出共享与独立实例各自的结果和可观察差异。只解读已有诊断时说明来源、范围和行为影响，不执行命令。仅要求 Lint 时只检查指定范围。

## 按需实现

按请求选择 `mode=dev` 依契约开发，或 `mode=fix` 据复现或调用链定位根因并最小修复。保留已有改动，沿用项目分层和依赖版本。核对校验、身份、权限、事务和错误语义；变更契约同步定义、两端和测试。

按模块配置和调用点选读：[Java](references/java.md)、[Python](references/python.md)、[Go](references/go.md)、[Rust](references/rust.md)、[C](references/c.md)、[C++](references/cpp.md)、[C#](references/csharp.md)。混合或未明时查[索引](references/languages.md)。已有证据不重查。

- 跨模块、状态转换、重试或根因不明时追踪[调用链](references/architecture.md)。
- 查询、导出、批写或迁移选读[数据与规模](references/data-and-scale.md)。避免循环查库、重复扫描；保持数据范围、分页、精确总数、顺序与同步语义。交付受影响的 SQL 或参数化模板。

## 验证与授权

代码改动默认运行[项目 Lint](references/lint.md)，仅对受影响文件补缺项，尊重阈值、关闭和排除设置。纯文档跳过。优先实跑最小有效测试，按风险补编译和回归。跨模块契约、权限或持久化行为变更，或明确要求门禁时，直接用[交付检查](references/delivery-gate.md)执行并生成报告。

用合成夹具或临时依赖，不连接用户管理的数据源。启动服务或调用接口前确认临时隔离或明确授权的隔离配置；本地地址、凭据、只读 SQL 均不足为证。认证或 HTTP 成功后仍须核对业务结果及适用的提交记录和副作用。

宿主无法启动进程时停止探测同一执行器，改用独立可用路径。缺工具只阻塞相关项，给出最小用例和预期；仅在修复或证据、条件变化后复验。简报变更、命令、范围、结果与风险，区分静态、隔离、真实接口、部署及未测项。

Git 写入、部署、迁移、真实数据修复分别授权。不得硬编码凭据或暴露密钥、身份、敏感日志与内部错误细节。
