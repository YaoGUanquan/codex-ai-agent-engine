---
name: ae-integration-test
description: 仅在点名 ae-integration-test 或 AE 集成测试时验证跨模块、接口或持久化行为。Explicit requests for AE integration tests.
license: GPL-2.0-only
compatibility: Requires an integration runner and isolated dependencies. Bundled delivery and Spring profiling scripts require Node.js 20+.
---

# 集成测试

验证模块或服务之间的可观察契约，不把单个 HTTP 成功当作完整业务成功。

沿请求涉及的调用链检查接口定义、认证、事务与既有 fixture。根据契约选择请求校验、身份失效、越权、租户隔离、幂等、并发和回滚等相关场景。复用客户端和项目 runner，从实际配置确定请求和数据，核验结果及持久状态。

启动服务或发送请求前核对[隔离与业务断言](references/isolation-and-assertions.md)。无法证明隔离时仅做静态契约和夹具检查。需要确认 Spring Boot 构建、模块或数据源时查阅[项目画像](references/spring-profile.md)。通过 fixture 生命周期或 finally 回收本次拥有的资源；清理失败单列，保留原始错误。

只执行时保持测试与产品源码不变。获准编写时沿用项目测试目录。失败按证据区分产品、测试、规格与环境问题；仅在授权内修复，有新证据、不同方案或环境变化时复验。不得通过跳过失败或按状态码改断言制造成功。

不自动扩展为压力测试、生产探测或部署。真实数据库写入、迁移和外部副作用需要对应授权；测试请求不授权 Git 写入。记录脱敏证据，不输出令牌、Cookie、个人信息或完整敏感响应。

日常任务在会话中报告命令、实际用例数、各状态、阻碍和未验证边界。未运行或零用例不能报通过。交付涉及跨模块契约、权限或持久化行为的变更，或用户、项目要求门禁时，用[交付检查](references/delivery-gate.md)执行必跑项并生成报告。
