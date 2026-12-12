# 后端 Lint

先从受影响模块运行项目命令，核对生效配置、抑制项及实际扫描文件。已有规则（含自定义阈值和明确关闭）沿用项目结果。仅给确认缺少的规则和适用文件补跑。整个模块无相关配置时才直接使用下方完整模板。普通开发使用临时参数，接入共享构建或 CI 时由用户决定。

按语言判断部分覆盖：

- Python 用 `ruff check --show-settings <file>` 与 `--show-files --force-exclude` 核对。对适用文件用项目配置加 `--extend-select <缺失规则> --force-exclude`；首次启用 PLR1702 时还需预览支持。沿用 per-file-ignores、显式 ignore 和项目阈值。仅当项目未配置对应阈值时，用 Ruff 的 `--config "lint.mccabe.max-complexity=15"` 或 `--config "lint.pylint.max-nested-blocks=3"` 补足。
- Go 查项目的 `golangci-lint linters`、配置和 exclusions。以项目配置副本临时添加缺失的 linter 及其模板设置，保持原有 exclusions 与相对路径解析，在原模块运行。Rust 按 Cargo 清单、源码属性及 Clippy 配置核对，只为未配置项追加对应的 `-Dclippy::<lint>`。需要补阈值时在临时 Clippy 配置中保留项目设置。
- Java 先核对当前 Maven/Gradle 模块的 Checkstyle 配置、过滤器、抑制及报告。仅对确认适用的文件使用 `node "<技能目录>/scripts/lint-java.mjs" --only=EmptyCatchBlock src/Example.java` 等选择性检查。涉及行级或条件抑制时，在保留原过滤器的临时项目配置中追加缺项。
- C/C++ 用同一编译数据库及 `clang-tidy --dump-config` 核对项目和文件配置。补项时在有效配置的临时副本中加入缺少的检查、对应阈值和 WarningsAsErrors，保留过滤和抑制。C# 只核验项目启用的分析器、规则、严重级别及实际参与编译的文件，构建成功本身不足以证明某条规则已运行。

项目明确排除的文件记录为排除。无法还原有效配置或确定文件是否实际被扫描时，报告未验证的文件、规则和原因。按文件、行号和规则记录诊断，依据改前证据区分历史问题与新增问题；修复后复跑受影响项。阿里巴巴 Java 开发手册与 Google Java Style Guide 用于审查异常处理等实践。这里的嵌套、复杂度阈值是技能默认值。

## Python、Go 和 Rust

从目标项目根或相应模块目录运行已安装技能的入口。准备 Node.js 20+ 和相应语言工具后即可使用。

```sh
node "<技能目录>/scripts/lint.mjs" python src
node "<技能目录>/scripts/lint.mjs" go ./...
node "<技能目录>/scripts/lint.mjs" rust
```

| 语言 | 工具与配置 | 规则 |
| --- | --- | --- |
| Python | Ruff，[ruff.toml](../assets/lint/python/ruff.toml) | `C901` 拦截圈复杂度超过 15 的函数，预览规则 `PLR1702` 检查超过三层的嵌套。也拦截可变默认参数 `B006` 和循环中未绑定变量的闭包 `B023`。可传多个源码路径。 |
| Go | golangci-lint v2，[golangci.yml](../assets/lint/go/golangci.yml) | `gocyclo` 拦截圈复杂度超过 15 的函数，`nestif` 按嵌套分支的评分检查复杂 `if`，`bodyclose` 检查 HTTP 响应体关闭。使用模块只读模式，可传一个或多个包模式。 |
| Rust | Cargo 和支持 `excessive_nesting` 的 Clippy，[clippy.toml](../assets/lint/rust/clippy.toml) | 认知复杂度阈值 15。块嵌套阈值 4，含函数体，普通函数中的第四层 `if` 会报错。可传入包的 `Cargo.toml` 路径。入口用临时构建目录和 `--locked`，需要已有且有效的 `Cargo.lock`。 |

规则使用各工具原生计数。Go 的嵌套评分、Rust 的认知复杂度和 Python 的圈复杂度代表不同指标。按实际诊断判断函数是否需要拆分或改用提前返回。

## Java

Java 项目缺少相应规则时，从目标项目根运行技能自带的入口。将路径换成已安装的技能目录和实际 Java 源码目录。对多模块或多个源码目录分别执行。需有 Node.js 20+、Maven 与 JDK 11+。

```sh
node "<技能目录>/scripts/lint-java.mjs" src/main/java
```

需要长期定制规则或保留 XML 报告时，可复制 [Checkstyle 配置](../assets/lint/java/checkstyle.xml)和[独立 Maven 入口](../assets/lint/java/lint.pom.xml)到同一目录，使用实际绝对路径运行。

```sh
mvn -B -ntp -f "<配置目录>/lint.pom.xml" "-Dlint.sources=<Java 源码目录>" validate
```

规则拒绝四层及以上的 `if`、三层及以上的 `for`（含增强 `for`）以及圈复杂度超过 15 的方法。这里一个 `switch` 整体计作一个决策点。`EmptyCatchBlock` 拒绝无注释的空 `catch`；在块内说明为何可以忽略，或实际处理异常，应通过。解释是否充分由审查判断。Java 入口核对 `target/checkstyle-result.xml` 中的预期文件。退出码 0 表示通过，1 表示违规，2 表示工具、解析或扫描范围无法验证。

用同一入口验证两类样例。四层 `if`、三层 `for` 或圈复杂度为 16 的方法应以对应规则报错并退出失败。三层 `if`、双层 `for` 和圈复杂度为 15 的样例应通过。逐行访问矩阵元素可以保留双层循环；两份列表反复按键匹配时，考虑先建立索引并保留重复项语义。项目已有更严格或更宽松的规则时沿用项目配置。

## C、C++ 和 C#

C 或 C++ 项目缺少结构检查时，使用 [clang-tidy 配置](../assets/lint/native/clang-tidy.yml) 检查受影响的翻译单元。将 `-p` 指向项目生成的 `compile_commands.json` 所在目录。

```sh
clang-tidy --config-file="<技能目录>/assets/lint/native/clang-tidy.yml" -p "<编译数据库目录>" src/file.cpp
```

配置把认知复杂度超过 15 和块嵌套超过 4 作为错误。clang-tidy 把函数体计入块嵌套。

C# 沿用项目的 .NET SDK 和 Roslyn 分析器。项目要求配置规则且构建已启用对应分析器时，可在作用于 `.cs` 的 `.editorconfig` 中启用 `CA1502` 检查过于复杂的方法、`CA1851` 检查可能的重复枚举。在项目原有 `dotnet build` 入口验证规则，已有代码度量配置时沿用其阈值。嵌套深度通过现有分析器或人工检查。

```ini
[*.cs]
dotnet_diagnostic.CA1502.severity = error
dotnet_diagnostic.CA1851.severity = error
```

人工核对循环内重复查库、多次扫描和可复用批量查询。按语义选集合，保序或保留重复用列表，去重或成员判断用集合，按键查找用映射。涉及 SQL 时审查查询、索引和数据范围，按项目要求交付实际 SQL 或带参数的查询模板。
