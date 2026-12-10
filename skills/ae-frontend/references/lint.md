# JavaScript、TypeScript 与 Vue Lint

从受影响模块运行项目原有检查命令，核对实际输入和按文件生效的配置。显式关闭、阈值、忽略目录、行内抑制与项目解析器均以项目约定为准。修改共享配置或 CI 需要用户选择接入。

已有标准 ESLint 入口时，从项目命令使用的工作目录，给补跑入口传入实际改动文件。它使用项目安装的 ESLint 逐文件读有效规则，只补跑缺项。完整覆盖时直接复用先前的项目检查结果。忽略或无法匹配的文件会给出原因；区分明确排除与本应被扫描的文件。

```sh
node "<技能目录>/scripts/lint.mjs" --project src/component.tsx src/view.vue
```

如果项目脚本指定了其他配置路径、解析器或启动参数，沿用同一 CLI、配置参数及环境，用 `--print-config <file>` 核对，只通过 `--rule` 加上缺少的规则。其他工具已覆盖的等效规则也可从补跑中去掉，用 `--only=no-unsafe-finally` 等参数指定缺项。无法确定有效配置或解析失败时，记录受影响文件和原因。

没有对应工具时，从项目根对明确属于本次检查范围的文件运行独立入口。它在临时目录使用 npm 和技能锁文件安装依赖。需要 Node.js 20.19+（20.x）、22.13+（22.x）或 24+。

```sh
node "<技能目录>/scripts/lint.mjs" src/view.vue src/component.tsx
```

模板支持 JS、TS、JSX、TSX 和 Vue 的脚本。ESLint 的 `no-unsafe-finally` 会报告在 finally 中覆盖先前返回值或异常的控制流，例如 `return`；只释放资源可以通过。`max-depth` 取 3，`complexity` 取 15，一个 switch 计一个决策点。这些阈值是本技能的默认值。复杂循环是否反复查找相同元素、批量读取是否适用由人工审查。

需要个人配置时，将整个 [ESLint 配置目录](../assets/lint/eslint/) 复制到独立目录，保留规则、解析器配置与锁文件。在配置目录执行 `npm ci --ignore-scripts`，再从项目根用该目录的 ESLint 和 `--config` 指定该配置。更新技能后单独比较和合并个人改动。
