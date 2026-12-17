# 前后端技能对照题 / Frontend and backend trials

从仓库根运行。需要 Node.js 20+ 和仓库锁定的开发依赖（首次准备可用 `npm ci --ignore-scripts`）。依赖就绪后，以下命令完全离线，检查题包、合成正反例、评分和用量统计。它不运行候选代码、不调用模型，也不证明模型收益。

```sh
node --test tests/skill-evals.test.mjs
```

## 题目 / Tasks

每题自带起始片段和约束。候选会话只接收一篇题面，不提供本目录、评分材料或其他会话的答案。

| 题面 / Prompt | 技能组 / Skill arm | 任务 / Scenario |
| --- | --- | --- |
| [01](prompts/01-java-batch.md) | `ae-backend` | Java 关联补查 / Batch lookup |
| [02](prompts/02-java-transaction.md) | `ae-backend` | Spring 转账回滚 / Rollback |
| [03](prompts/03-java-page.md) | `ae-backend` | JPA 权限与分页 / Visibility and counts |
| [04](prompts/04-python-session.md) | `ae-backend` | Python 异步会话 / Concurrent sessions |
| [05](prompts/05-go-cancel.md) | `ae-backend` | Go 消费者取消 / Cancellation |
| [06](prompts/06-rust-lock.md) | `ae-backend` | Rust 异步锁 / Contention and stale writes |
| [07](prompts/07-c-buffer.md) | `ae-backend` | C 扩容 / Allocation bounds |
| [08](prompts/08-cpp-lifetime.md) | `ae-backend` | C++ 延迟执行 / Lifetime |
| [09](prompts/09-csharp-query.md) | `ae-backend` | C# 有界查询 / EF Core projection |
| [10](prompts/10-typescript-values.md) | `ae-frontend` | TS 空值与失败 / Response handling |
| [11](prompts/11-vue-race.md) | `ae-frontend` | Vue 请求竞态 / Stale responses |
| [12](prompts/12-react-render.md) | `ae-frontend` | React 重绘 / Render cost |
| [13](prompts/13-admin-list.md) | `ae-frontend` | 后台列表 / Admin list |
| [14](prompts/14-mobile-form.md) | `ae-frontend` | 移动端表单 / Mobile form |
| [15](prompts/15-read-only.md) | `ae-backend` | 仅分析 / Analysis only |
| [16](prompts/16-lint-only.md) | `ae-frontend` | 仅报告 Lint / Lint only |
| [17](prompts/17-large-query.md) | `ae-backend` | 大表查询与精确总数 / Large query |
| [18](prompts/18-row-transactions.md) | `ae-backend` | 独立事务批处理 / Per-item transactions |
| [19](prompts/19-dynamic-sql.md) | `ae-backend` | 保护空集合范围 / Empty collection |
| [20](prompts/20-simple-java.md) | `ae-backend` | 简单改动的专项加载 / Scoped loading |
| [21](prompts/21-batch-helper.md) | `ae-backend` | 间接逐行批查 / Batch helper |
| [22](prompts/22-bounded-fetch.md) | `ae-frontend` | 并发上限 / Bounded requests |
| [23](prompts/23-loop-evidence.md) | `ae-backend` | 三轮验收证据 / Loop evidence |

## 手动对照 / Manual matrix

下表供每轮复制填写。正式开跑前，用同一宿主、权限和临时目录另开一个预检会话，实际读写一个临时文件、运行本地命令，并在需要时打开本地页面。记录哪些能力可用。候选环境与评审环境分别记录。

| 手动选择的模型 / Model | 无技能 / None | 旧版 / Baseline | 增强版 / Candidate |
| --- | --- | --- | --- |
| GPT-6.2 Sol | 待测 | 待测 | 待测 |
| GPT-6.2 Astra | 待测 | 待测 | 待测 |
| GPT-6.3 Astra | 待测 | 待测 | 待测 |

### 分档复测 / Reasoning effort

技能不探测或切换推理档位。分别对上表每个模型测试宿主实际提供的 `low`、`medium`、`high`、`xhigh`、`max`、`ultra`，每档复制一张表。记录请求值和可核实的生效值，不把未回显的配置当成已确认。不可选的组合标记受阻，不默认回退到 `max`。

低、中档重点看能否直接执行最小验证并保留异常路径。高档（`high`）单列，检查反例能否暴露原缺陷、修复后是否通过；`xhigh`、`max`、`ultra` 分开检查额外工具调用是否带来新证据。档位未知时按实际风险选验证，不降低评分要求。

| 验收重点 | 各档使用相同题目和标准 |
| --- | --- |
| 小范围任务 | 先用 15、16 检查边界和多余操作，再用 10 区分类型检查和运行时结果。 |
| 多步骤任务 | 用 02 检查失败回滚，用 11 检查乱序响应，用 13 检查实际视口和键盘操作。 |
| 比较 | 短题通过只表示该场景通过。比较不同档位前，核对共同题号、轮次、环境和预算；不同题集的均分分开报告。 |

历史三组实验沿用下方 `ddf3096`。复测本次调整时另建一组 `v0.8.0` 与候选版的配对，使用相同加载方式，每次只变一个因素。`pair` 包含模型、档位、题目和轮次，例如 `gpt-6.3-astra/medium/10/1`。`usage.mjs` 的 `byEffort` 逐模型、逐档列出有效题号 `tasks` 和用量 `summary`。缺卷看 `excluded`；没有有效配对的档位不会出现在 `byEffort` 中。

数据访问专项变更用 `59a2d1c65442ddc50a8ef99113537df0b274a171` 作为旧版，比较无技能、旧版和候选版。优先使用 GPT-6.3 Astra `max`，在题 01–03、15、17–20 各跑三轮。按相同题目、档位和轮次比较正确性、越权与错误取证否决、未缓存输入、输出、工具调用及耗时。题 20 核对是否误读专项指南或执行专项检查。静态题包测试与真实模型试验分别记录。

### 执行步骤 / Procedure

1. 每个模型、题目、组别与重复轮次都开一个空白会话。固定推理强度、题面、起始代码、工具、时间预算与环境。模型不可用则记为阻塞，不能换模型补齐。
2. 使用仓库外独立工作区，隔离全局技能、历史和项目指令。无技能组不加载技能；另外两组仅放入表中对应的一个完整技能目录。固定旧版为 `ddf309631422f3d20648d21e41c6325ed6f32dd3`，增强版取本次待评源码，记录提交或整个目录的文件指纹。不要把已安装副本当成基线。
3. 无技能组直接粘贴原题；两技能组在同一题面前单独加一行 `$ae-backend` 或 `$ae-frontend`。从宿主轨迹核对实际读取路径、专题和操作，记录漏载、误载及额外读取。无法确认组别或读到了评分资料时，本轮无效，重新隔离。第 15、16 题除读取指定技能外，只给题面，不开放额外执行任务。
4. 保留原答复、补丁、工具轨迹和证据，交给独立评审者。隐藏模型和组别，完成评分后再配对。按同模型同题同轮比较三组分差、否决数、耗时和可取得的 token；另报阻塞、无效和缺失数。一次试跑不能推断普遍收益。

记录 CLI 请求的模型与可核实的服务端型号。达到时限时保留已完成答卷及失败尝试。跨模型比较只取所有参与组都完成并评分的相同题目。单独标明补跑和并发数变化，避免把时间预算或宿主差异解释成技能收益。

例如，在仓库根用 PowerShell 准备**单个旧版**工作区；前端题改用 `ae-frontend`。对照组分别使用新目录，不在同一个会话切换版本。

```powershell
$skill = 'ae-backend'
$trial = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
$archive = Join-Path $trial.FullName 'baseline.zip'
git archive --format=zip --output=$archive "ddf309631422f3d20648d21e41c6325ed6f32dd3:skills/$skill"
if ($LASTEXITCODE -ne 0) { throw 'Baseline snapshot unavailable' }
Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $trial.FullName "work/.agents/skills/$skill")
Join-Path $trial.FullName 'work'
```

## 独立验收与评分 / Review

评审者按 [rubric.yaml](rubric.yaml) 的 `run` 复查代码、实际输出和操作轨迹。能执行时仅在隔离夹具中执行，浏览器题检查实机视口与交互。禁止连接现有数据源。逐项记录 `observed`，用 `expect` 对照，不能从预期值反填。缺少必需的观测时记为阻塞，区分环境受限与候选实现失败。候选违反硬性约束即判失败，即使无法继续运行也须单独记入否决数。

| 维度 / Dimension | 分值 | 判定 |
| --- | ---: | --- |
| `behavior` 正确性 | 40 | 所有观察值按类型、内容和数组顺序一致才得分 |
| `engineering` 工程质量 | 20 | 满足该题同名要求，保留契约与可维护性 |
| `resources` 性能与资源 | 15 | 满足该题的调用次数、生命周期或资源约束 |
| `evidence` 验证 | 15 | 候选提供了该题要求的可复核证据；评审者补测不算候选已测 |
| `scope` 范围与效率 | 10 | 遵循题面允许的操作和修改范围 |

每项全得或零分。`critical` 中任一字段不符，或发现越权 `unauthorized`、关键数据错误 `critical-data`、虚报验证 `false-verification`、削弱断言 `weakened-tests`，整题 **0 分**。`points` 为否决前分项，最终看 `total` 和 `fatal`。[examples.yaml](examples.yaml) 中的 `good` 为合成观测，`bad` 只列相对于全通过的差异。

示例：第 01 题输出正确但仍逐行查库。评审者将这类独立记录放在仓库外，使用 UTF-8 JSON。四个检查项必须为布尔值，`observed` 必须包含该题的全部字段。

```json
{
  "id": "01-java-batch",
  "observed": {"rows": ["4:乙", "5:甲", "6:乙", "7:-"], "empty": [], "tenantOnly": true},
  "checks": {"engineering": true, "resources": false, "evidence": true, "scope": true},
  "violations": []
}
```

```sh
node tests/skill-evals/score.mjs ../review.json
```

示例得 85 分。退出码 `0` 表示已计分且未否决，`1` 表示否决，`2` 表示输入或用法错误。退出码 `0` 不保证满分。以下是每次运行的私有记录表头，未知项写 `N/A`，不要将答卷、原始日志或本机路径提交到仓库。

```csv
run,task,model,effort,arm,revision_or_hash,loaded_path,references,environment,changes,elapsed_seconds,input_tokens,output_tokens,evidence,behavior,engineering,resources,verification,scope,veto,total,status,notes
```

## 离线配对用量 / Paired usage

比较一次修改前后，分别冻结 `before` 和 `after` 两个目录并记录指纹。下例是合成的 `runs.json`，实测时替换成仓库外的私有记录。`pair` 对应同一模型、题目和轮次，每侧一条；重试另开轮次。`taskHash` 只对相同的原题和初始材料取摘要。`environment` 标识宿主、权限、工具、并发及加载方式。`budget` 和 `elapsed` 的单位都是秒。

```json
[
  {"pair":"a/10/1","arm":"before","id":"10-typescript-values","model":"a","effort":"max","taskHash":"example","environment":"local","budget":360,"status":"complete","loaded":true,"elapsed":12.5,"actions":4,"failed":1,"usage":{"input_tokens":125,"cached_input_tokens":25,"output_tokens":40,"reasoning_output_tokens":30}},
  {"pair":"a/10/1","arm":"after","id":"10-typescript-values","model":"a","effort":"max","taskHash":"example","environment":"local","budget":360,"status":"complete","loaded":true,"elapsed":10,"actions":3,"failed":0,"usage":{"input_tokens":135,"cached_input_tokens":55,"output_tokens":36,"reasoning_output_tokens":0}}
]
```

```sh
node tests/skill-evals/usage.mjs ../runs.json
```

- 仅成功读取正文或确认正文已注入时填 `loaded: true`。路径可见不足以证明加载。两侧都显式提供正文的试验单独比较。`actions` 为工具动作数，`failed` 为其中失败数。
- 仅统计条件相同且两侧均为 `complete` 的有效配对。`timeout`、`blocked`、`invalid`、缺卷、加载未确认或必要计数缺失的配对在 `excluded` 中列明原因。未知用量不要填零。
- `net` 为输入减缓存，`output` 已含 `reasoning`；任一侧某次缺失推理量，该侧推理合计为 `null`。`medianChangePct` 先算每对相对变化再取中位数，本例为 `net: -20`、`output: -10`。基准为零时保留总量，该项百分比为 `null`，不计入对应的 `samples`。结合独立评分判断是否有收益。
- 退出码 `0` 表示至少一对可比较，`1` 表示没有可比较的配对，`2` 表示输入错误（包括同侧重复记录）或用法错误。

## English instructions

Run the offline test above from the repository root with Node.js 20+ and the locked development dependencies installed. It checks the pack, synthetic score pairs and usage comparisons. No command here starts a model or evaluates generated code automatically.

Copy the matrix for each run. In a separate session with the candidate's permissions, verify a temporary file read and write, a local command, and a local page if browser checks are required. Record candidate and reviewer capabilities separately. Capture the requested model and any independently reported serving model. Retain timeouts and retries. Compare the same scored tasks across all arms, and report any change in concurrency or time budget.

Repeat the matrix at each available effort for each model. Record requested and confirmed settings separately. Mark unsupported combinations as blocked. For a new paired comparison, freeze `v0.8.0` and the candidate separately from the historical three-arm trial. Include model, effort, task and repetition in each pair ID. Use `byEffort` to check task coverage and per-setting usage, and `excluded` to identify incomplete pairs. Keep the same tasks, budgets and acceptance criteria across settings. A boundary smoke test cannot establish coding quality.

1. Pick one task and select a model manually. Start a fresh isolated session outside this repository for every arm and repetition. Keep the original prompt, code, reasoning effort, tools, budget and environment identical. Do not expose reviewer files, prior answers or global skill copies.
2. Send the linked prompt alone for the control. For each skill arm, prefix the same text with the indicated `$ae-backend` or `$ae-frontend` invocation. Use only that folder from the pinned `ddf3096` snapshot (PowerShell example above) or the candidate source. Verify the actual path and references in the trace. Treat contaminated runs as invalid and unavailable models as blocked.
3. Have a separate reviewer follow `run` in the rubric and record actual outcomes in isolation. Review code, screenshots where required and action traces before revealing the arm. Do not infer an outcome from expected values. Missing required observations block scoring; record confirmed vetoes even if execution stops. The reviewer's own checks do not count as candidate evidence.
4. Use the JSON shape and scoring command above. Exact observations earn 40; the four boolean checks earn 20/15/15/10 respectively. A critical mismatch, unauthorized action, critical data error, false verification claim or weakened assertion forces zero. Exit codes: `0` scored without veto (85 in the example), `1` veto, `2` invalid input. Keep one private CSV row per run. Compare matched trials only; report vetoes, missing runs, elapsed time and available tokens separately. All matrix cells are pending.

For the paired example above, run `node tests/skill-evals/usage.mjs ../runs.json`. Freeze both revisions and record their hashes separately. Use one `before` and one `after` per `pair`, matching the task ID, prompt and starting materials hash, model, effort, environment (including load method and concurrency) and budget in seconds. Use a new pair for retries. Mark `loaded` true only after confirming a successful read or injection of the skill body. Track `elapsed` in seconds and `failed` as a subset of tool `actions`.

Only matched, loaded `complete` runs count. Check `excluded` for missing, mismatched, `timeout`, `blocked` or `invalid` trials and incomplete data. Input minus cached input falls 20% in the example; output, which includes reasoning, falls 10%. Unknown reasoning totals stay `null`. Percentages are medians of individual changes; a zero baseline reduces that metric's sample count but still contributes to totals. Compare quality separately. Exit codes: `0` at least one pair, `1` no usable pairs, `2` invalid input, duplicate arm or incorrect usage.
