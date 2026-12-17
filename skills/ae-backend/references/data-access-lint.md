# 数据访问专项检查

开发前核对目标模块的项目命令、规则、抑制和扫描输入。项目已有同类规则时使用项目结果。核实缺项后选择专项规则和受影响文件。项目配置、显式关闭和排除优先。项目无法确认的覆盖单独说明。普通后端改动无数据访问变更时沿用原有检查。

设计阶段按[数据与规模](data-and-scale.md)审查相关查询、批写或迁移。回顾实际数据范围、权限、分页、写入及失败语义，再比较 JOIN、投影、分批或游标的取舍。静态线索用于定位，实际成本需要执行计划、调用计数或真实数据分布等独立证据。

## 用法

需 Node.js 20+、JDK 11+ 和 Maven。分析工具按源码、POM 和 Java 版本缓存构建产物，隔离目录内使用固定 Maven 依赖，首次运行可能需要下载。Java 语法版本要由所用 JDK 支持。`--source` 可指定项目源版本。分析器读取源码和 SQL 定义，使用隔离的 Maven 入口。

```sh
node "<技能目录>/scripts/lint-data.mjs" --base <改前SHA> --source 17 --context src/main/java --context src/main/resources/mapper src/main/java/example/OrderService.java
node "<技能目录>/scripts/lint-data.mjs" --base <改前SHA> --context src/main/resources/mapper src/main/resources/mapper/Shared.xml
node "<技能目录>/scripts/lint-data.mjs" --full --only sql-write --skip WRITE004 src/main/resources/mapper
```

- `--base` 从同一个 Git 工作树的起始提交读基线。当前快照是磁盘最终内容，覆盖已暂存、未暂存和未忽略的新增文件。已有未提交改动或非 Git 项目，改前用 `--save-baseline <文件>`，完工用 `--baseline <同一文件>`。两次使用同一作用域、规则和源版本。基线写到本地忽略位置或临时目录。
- 只传相关 Java、Mapper XML、SQL 文件或目录。可重复 `--context` 补充类型声明、调用点、Mapper 和共享 SQL 片段。调用点或片段位于主范围时会报告相关定义。传入目录可覆盖随后新增的文件。`--exclude` 可重复指定项目排除的文件或目录。删除的文件可通过基线识别。文件改名或方法签名改变时复核可能出现的新增项。
- `--only` 选择逗号分隔的 `java-access`、`collections`、`sql-read`、`sql-write`、`migration`、`architecture` 或具体编号。`--skip` 可跳过项目已检查或明确关闭的规则，如 `DB001,SQL011`。已有排除须显式传入，Git 忽略规则也会排除未跟踪文件。
- 默认不带基线只报告。`--full` 是显式的全量严格模式，所有范围内明确违规都影响结果。`--json` 输出完整诊断，便于保存到本地忽略位置。普通终端输出给出本次诊断、历史数量和覆盖缺口。

## 规则与交付

| 规则 | 检查范围 |
| --- | --- |
| `DB001`–`DB006` | 识别框架类型已知的循环单项读写、`forEach` 回调和同类直接私有辅助调用。类型、调用链、锁、缓存、版本和事务证据不确定时提示复核。惰性 Stream 也提示复核。 |
| `DB007`–`DB010`、`MEM001`–`MEM004` | 提示重复查询、去重顺序、内存切片、可选批量入口、嵌套扫描与重复线性匹配。 |
| `SQL001`、`SQL005`、`SQL007`、`SQL011`、`SQL012` | 复核可见边界、偏移与排序、关联放大、嵌套查询和条件缺失。 |
| `WRITE001`、`WRITE002`、`WRITE004` | 明确无条件且无行数限制的业务单表写入，或 Mapper `foreach` 用分号连接完整写语句。 |
| `WRITE003`、`WRITE005`、`WRITE010`、`DDL006`、`DDL007` | 复核动态写入范围、写入规模、锁、索引维护、表变更及回填。 |

`0` 表示没有影响退出状态的违规，详情区分已验证和仅报告。`1` 表示基线后的新增明确违规，或严格模式发现明确违规。`2` 表示工具、输入或基线受阻。动态 SQL 只抽取典型、最小和单条件分支，尚需复核未展开的组合、运行时替换、实际事务、SQL 方言及 ORM 拦截器。具体缺口随诊断报告。静态发现不代表实际 SQL 次数或耗时。

普通开发按任务授权修正自己引入的明确违规后复跑。只读及项目要求仅报告时提供发现和证据。历史项和复核项交付给用户判断。高风险 SQL 按项目约定附脱敏模板、参数条件及隔离环境的核验方法。

## 扩展规则和证据

53 条规则包括上表和以下项目。DB011 追踪行变量、赋值、集合转换和同类方法的形参与实参。逐行集合查询证据明确时按违规处理，无法确认时复核。核实整页去重、分片和缓存是否真的减少往返次数。

| 编号 | 复核内容 |
| --- | --- |
| SQL002–004、006 | 宽投影、过滤列计算、前置通配符、大集合或重复 OR |
| SQL008–010 | 嵌套或重复计算、分组和窗口、分页与 COUNT 条件差异 |
| SQL013–016 | 正则、关联键转换或跨列 OR、复杂 JOIN 与 CTE、分页前计算 |
| WRITE006–009 | CASE 参数、大范围写入、事务跨批持锁、批处理失败和版本保护 |
| DDL001–005、008–010 | 唯一性、索引前缀与宽度、关联列兼容、查重、回读和恢复 |
| ARCH001 | 同一样本组合风险、多个入口或语句复用复杂计算 |
| ARCH002 | 可选读模型映射，默认关闭 |

`--config <文件>` 读取 JSON。以下示例展示全部阈值和可选映射。

```json
{
  "offset": 10000, "listItems": 1000, "binds": 16000,
  "indexColumns": 6, "indexCount": 8, "joinCount": 4, "cteCount": 3,
  "architectureRiskKinds": 3, "sharedRiskConsumers": 2, "maxSqlSamples": 32,
  "readModels": [{
    "old": "example.OrderMapper.legacy",
    "recommended": "example.OrderView.read",
    "guards": ["useFallback", "catch"],
    "fallback": ["example.OrderService.fallback"],
    "reconcile": ["example.OrderService.compare"]
  }]
}
```

回退配置只用于已确认的调用点。`guards` 支持 `useFallback`、`!enabled`、`!reader`（为空）和 `catch`。区分简单条件的真、假分支。传给推荐入口的回退 lambda 也按回退处理。条件基于静态分支，无法证明运行时开关或同步状态。原始 SQL 风险仍会显示。动态条件最多采样 32 组，简单布尔和空值分开取样。SQL000 标明不完整解析或未展开的路径。可靠的结构提示仍保留。检查不执行 SQL 或 OGNL，不访问外部 XML 实体。迁移预检按输入内的表和列关联，需结合实际约束、执行顺序和回滚方案复核。

`--report-dir <目录>` 导出 `report.md`、`sql-review.md` 和 `findings.csv`。输出使用相对路径，SQL 模板隐藏字面量。用 `--json` 检查 `coverage.complete`、`coverage.gaps`、`findings` 和 `resolved`。`worsened` 标记加重，和新增明确违规一样影响退出状态。仅报告时没有增量结论。旧文件基线不兼容时请在原始输入上重新建立，Git 基线会使用相同引擎重新分析。


## 对照 Rust SQL 解析器

需要 Rust 1.88 或更高版本。单独构建实验用解析器后，从目标项目目录运行。

```sh
node "<技能目录>/scripts/lint-engine.mjs" build sql-compare
node "<技能目录>/scripts/lint-data.mjs" --full --sql-engine compare --sql-dialect mysql --json src
```

方言可选 `generic`、`mysql`、`postgresql`、`sqlserver` 或 `sqlite`，默认 `generic`。Java 仍负责正式诊断和退出码。两个解析器接收同一批展开的 SQL 样本。JSON 的 `sqlComparison` 给出解析成功率所需的计数、语句结构和位置差异、`WRITE001` / `WRITE002` 信号差异以及解析耗时。差异明细只包含位置和结构摘要。每个快照最多比较 2,000 个样本或约 4 Mi 个字符，超出数量记录在 `omitted`。

使用 [可选 Rust 增量引擎](lint.md#可选-rust-增量引擎) 时可追加 `--engine rust`。两个引擎可以独立构建和选择。
