# 后端 Lint

先从受影响模块运行项目命令，核对生效配置、抑制项及实际扫描文件。已有规则（含自定义阈值和明确关闭）沿用项目结果。仅给确认缺少的规则和适用文件补跑。整个模块无相关配置时才直接使用下方完整模板。普通开发使用临时参数，接入共享构建或 CI 时由用户决定。

仅选读目标语言的配置和命令，随附脚本需 Node.js 20+。记录项目排除项；无法确认配置或实际扫描范围时，列出未验证的文件、规则和原因。按文件、行号和规则记录诊断，依据改前证据区分历史问题与新增问题；修复后复跑受影响项。下文阈值为技能默认值。

## Python、Go 和 Rust

- Python 用 `ruff check --show-settings <file>` 与 `--show-files --force-exclude` 核对。对适用文件用项目配置加 `--extend-select <缺失规则> --force-exclude`；首次启用 PLR1702 时还需预览支持。沿用 per-file-ignores、显式 ignore 和项目阈值。仅缺阈值时用 Ruff 的 `--config "lint.mccabe.max-complexity=15"` 或 `--config "lint.pylint.max-nested-blocks=3"` 补足。
- Go 查 `golangci-lint linters`、配置和 exclusions。以项目配置副本临时添加缺失的 linter 及其模板设置，保持原有 exclusions 与相对路径解析，在原模块运行。
- Rust 按 Cargo 清单、源码属性及 Clippy 配置核对，只为未配置项追加对应的 `-Dclippy::<lint>`。需要补阈值时在临时 Clippy 配置中保留项目设置。

从项目根或目标模块运行已安装技能的入口：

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

核对 Maven/Gradle 模块的 Checkstyle 配置、过滤器、抑制及报告。对适用文件用 `node "<技能目录>/scripts/lint-java.mjs" --only=EmptyCatchBlock src/Example.java` 等选择性检查。涉及行级或条件抑制时，在保留原过滤器的临时配置中追加缺项。异常处理等实践参考阿里巴巴 Java 开发手册和 Google Java Style Guide。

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

## C 和 C++

用同一编译数据库及 `clang-tidy --dump-config` 核对项目和文件配置。在有效配置的临时副本中补充检查、对应阈值和 WarningsAsErrors，保留过滤和抑制。

C 或 C++ 项目缺少结构检查时，使用 [clang-tidy 配置](../assets/lint/native/clang-tidy.yml) 检查受影响的翻译单元。将 `-p` 指向项目生成的 `compile_commands.json` 所在目录。

```sh
clang-tidy --config-file="<技能目录>/assets/lint/native/clang-tidy.yml" -p "<编译数据库目录>" src/file.cpp
```

配置把认知复杂度超过 15 和块嵌套超过 4 作为错误。clang-tidy 把函数体计入块嵌套。

## C#

核验项目实际启用的 Roslyn 分析器、规则、严重级别及参与编译的文件，构建成功不足以证明某条规则已运行。项目要求配置规则且构建已启用对应分析器时，可在作用于 `.cs` 的 `.editorconfig` 中启用 `CA1502` 检查过于复杂的方法、`CA1851` 检查可能的重复枚举。在项目原有 `dotnet build` 入口验证规则，已有代码度量配置时沿用其阈值。嵌套深度通过现有分析器或人工检查。

```ini
[*.cs]
dotnet_diagnostic.CA1502.severity = error
dotnet_diagnostic.CA1851.severity = error
```

## 人工审查

循环内查库、重复扫描、集合选择与 SQL 交付按[数据与规模](data-and-scale.md)核对。目标项目有数据访问 Lint 时复用它。Java 数据访问、MyBatis Mapper 和 SQL 的缺项可用[专项检查](data-access-lint.md)离线补跑。普通结构检查继续使用本页入口。

## 设计检查

改动涉及数据访问、并发、资源、异步状态或组件生命周期时，先按文件核对生效规则、关闭项和排除项，自动补跑确认缺少的专项。无关改动跳过。结构检查和项目原生命令仍须单独执行。改前已有未提交变更或无 Git 时，先用 `--save-baseline <文件>` 保存，改后用 `--baseline <文件>` 比较。干净仓库用 `--base <改前提交>`。基线模式互斥，范围、配置和引擎须相同。无基线默认只报告，`--full` 严格检查全部明确违规。

```sh
node "<技能目录>/scripts/lint.mjs" python --design --base HEAD --json src
node "<技能目录>/scripts/lint.mjs" rust --design --only ASYNC002 --full src
```

语言参数为 `python`、`go`、`rust`、`c`、`cpp`、`csharp`，专项输入为源文件或目录。首次使用 npm 按锁文件准备 Tree-sitter WASM 语法树。按项目原生规则及抑制范围分组调用，已覆盖或关闭的编号用 `--skip` 去掉。专项只读源码，不能代替实际编译、类型推导和原生工具验证。

| 编号 | 按编号顺序检查 |
| --- | --- |
| PERF001–006 | 逐项数据库调用、逐项远程调用、物化后分页、嵌套匹配、无界并发、重复计算 |
| ASYNC001–003 | 异步阻塞、同步锁跨等待、取消和回收 |
| RES001 | 句柄、内存或数据库资源的生命周期 |
| TX001–002 | 事务内远程调用、批写失败处理 |
| ARCH001、ARCH003 | 组合风险、不同模块相同数据组装路径 |

Python 用 Ruff `ASYNC210` 对照阻塞请求，Go 用 `go vet -lostcancel` 和 `sqlclosecheck`，Rust 用 Clippy `await_holding_lock`。对照显式释放和作用域结束，区分同步锁和异步锁。C/C++ 使用编译数据库核验 `clang-analyzer-unix.Malloc` 与 `bugprone-dangling-handle`。C# 在实际构建中确认 `CA1851` 生效。静态提示仅覆盖对应语言可识别的常用调用形式，需复核包装方法、别名、所有权转移、并发上限和事务上下文。Java 和 SQL 另用[数据访问检查](data-access-lint.md)。

`--only` 和 `--skip` 接受逗号分隔的规则编号。可用 `--config <JSON文件>` 提供 `{"disabled":[]}`。`--exclude` 和 `--context` 可重复，后者只用于辅助分析。`--report-dir <目录>` 导出 `report.md` 与 `findings.csv`。`--json` 返回诊断、复核优先级、证据、`coverage` 与 `resolved`。退出码 0 表示没有阻断项或仅报告，1 表示明确违规，2 表示未能完成检查。出现覆盖缺口时说明具体范围，缺失必需证据时按[交付检查](delivery-gate.md)登记受阻。仅在用户要求反复验收时使用[三轮模板](engineering-loops.md)。

## 可选 Rust 增量引擎

从已安装的技能目录构建一次，随后在设计检查命令中选择 `--engine rust`。增量引擎需要 Rust 1.85 或更高版本。构建使用 `Cargo.lock`，产物保存在用户缓存目录，升级改动引擎源码后重新执行构建命令。

```sh
node "<技能目录>/scripts/lint-engine.mjs" build incremental
```

`--engine auto` 和 `--engine node` 使用随技能提供的 Node.js 实现。大型样本基准未达到自动切换的性能目标。显式选择 Rust 时，构建缺失或引擎运行失败会返回退出码 2。

Rust 负责 Git 读取、诊断比较、文件内容指纹和结果缓存。普通静态检查继续调用原工具。`--no-cache` 可检验无结果缓存的行为。`--cache-stats` 在标准错误输出 JSON，报告命中、失效、本次重新分析的文件数和耗时。报告和退出码沿用原有约定。

独立设计规则可以按文件复用结果，跨文件规则仍用整个作用域重新计算。Java 数据访问按完整输入集合缓存。前端 `--project` 和后端 SQL 解析器对照模式每次重新分析。结果缓存位于用户 `.cache/design-lint/results-v1`，按项目和版本隔离，保存诊断及摘要，容量上限 512 MiB，超过 30 天未使用的条目会在写入时清理。
