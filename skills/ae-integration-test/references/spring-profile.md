# Spring Boot 项目画像

从项目根运行本技能的 spring-profile.mjs 或传入实际模块路径。画像记录 Maven/Gradle、模块、Boot 版本证据、测试插件、数据库和配置路径。无法解析版本时，先从项目现有构建工具读取实际依赖结果。配置路径只是线索，实际运行前检查隔离资源与当前 profile。

用 @SpringBootTest 验证应用上下文和跨模块链路，保留既有 Testcontainers、Gradle 集成任务或 Maven Failsafe。容器测试按模块版本使用 @ServiceConnection 或项目现有动态属性绑定。已有测试 Compose 时沿用项目生命周期，按需在测试配置中设置 spring.docker.compose.skip.in-tests=false。只回收本轮拥有的测试资源。

无 Docker 时，只有明确授权、已配置并证明隔离的外部测试 profile 才可用于真库。配置通过项目的 test profile 和现有密钥载体传递，读取和写入使用测试专属数据。缺隔离条件时将真库项标为阻塞。在 Testcontainers 或 Compose 测试开始后保留真实错误，直接修复已定位且在范围内的问题。

预检后可用 `node <技能目录>/scripts/spring-profile.mjs --integration <preflight.json>` 选择运行方式。`dockerReady` 来自实际 Docker 服务检查，`existing` 来自该模块采用的 `testcontainers`、`compose` 或 `external` 方案。外部配置只记录 profile 名和三项已证实的条件，不记录连接信息。

```json
{
  "dockerReady": false,
  "external": {"profile": "integration-test", "authorized": true, "isolated": true, "configured": true}
}
```

脚本返回选定方式。`blocked` 返回退出码 2，把缺失条件记入交付报告。根据所选方式运行项目测试，再检查真实写入、读取、事务效果和清理结果。
