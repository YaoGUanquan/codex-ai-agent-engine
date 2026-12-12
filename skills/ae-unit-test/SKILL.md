---
name: ae-unit-test
description: 仅在点名 ae-unit-test 或 AE 单元测试时编写、执行或诊断单测。Explicit requests for AE unit tests or coverage analysis.
license: GPL-2.0-only
compatibility: Uses the project's test runner. Bundled delivery and Spring profiling scripts require Node.js 20+.
---

# 单元测试

围绕请求验证的公开行为，从调用方、需求、实现和邻近测试确定预期。按风险选择正常、边界、错误、权限或资源生命周期场景。优先覆盖能稳定复现的缺陷，避免重复已有用例或逐句断言实现。

沿用项目框架、目录和 fixture。只执行时不改测试和产品；获准补测时，凭契约或需求修正错误替身和过期期望。不得删减断言或擅改产品来让测试通过。Spring Boot 模块或隔离方式不明确时查阅[项目画像](references/spring-profile.md)。

用合成数据和受控替身隔离时间、随机性、网络、文件和外部依赖。不得读取真实令牌或连接用户管理的数据源；本地地址不能证明隔离。测试请求不授权 Git 写入或发布。

报告命令、收集数、通过、失败及跳过数和未验证范围，避免泄露私有数据。零用例、进程异常或未执行不能报成功。仅根据实际产物说明覆盖率和测量范围，不据此推断业务正确性或线上容量。

失败时按[失败归因](references/failure-triage.md)处理，复用仍有效的证据。日常任务在会话中汇报；交付涉及跨模块契约、权限或持久化行为的变更，或用户、项目要求门禁时，用[交付检查](references/delivery-gate.md)执行必跑项并生成报告。
