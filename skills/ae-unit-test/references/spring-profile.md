# Spring Boot 项目画像

用本技能的 spring-profile.mjs 读取项目根或明确的模块路径。画像记录 Maven/Gradle、模块、Boot 版本证据、测试工具、可能的数据库与测试配置文件。继承与变量无法解析时，从该项目的 effective POM 或 Gradle 已有任务确认版本。画像只报告路径，测试连接与密钥由目标项目现有配置管理。

纯业务逻辑使用 JUnit Jupiter，Mockito 只隔离边界。按测试范围选择 @WebMvcTest、@WebFluxTest、@DataJpaTest 或项目已有切片。Boot 3 和 Boot 4 的部分测试模块与包路径不同，按项目依赖和对应版本的官方测试手册选择。Gradle 优先使用项目 wrapper，Maven 使用现有 Surefire。验证收集数量，有改变的断言复跑邻近用例。
