# Notice

AI Agent Engine for Codex is a Codex / Agent Skills adaptation inspired by and explicitly referencing the AI Agent Engine project.

Upstream project:
https://gitee.com/jiangqiang1996/ai-agent-engine

This repository references the workflow design, capability categories, and AE naming conventions of that Gitee project while implementing a separate, self-contained skill set. It does not vendor upstream code or copy license-restricted prose.

It also references selected development workflow ideas from:

- https://github.com/obra/superpowers
- https://github.com/openai/plugins

Those repositories are treated as read-only references. This project does not vendor or run their runtimes; relevant ideas are rewritten into local skills where appropriate.

Observed upstream commit during the 0.5.0 alignment pass:
da2ff798584d04f36f2008b4bc022a32ea32c5c9

Capability and catalogue comparison for the prototype alignment used upstream commit
6c1f4496dd952be6d2cc53a3638b99614f9b2543.

Upstream may declare `GPL-3.0-or-later`. This repository keeps `GPL-2.0-only` in `package.json` and `LICENSE` and does not unilaterally relicense.

Distributable contents are limited to `skills/`, `LICENSE`, and `NOTICE.md`. Repository validators under `tools/` and tests under `tests/` are development-only and are not part of the npm package file set.

The separately built SQL comparison executable and its source under `skills/ae-backend/assets/lint/sql-compare/` use Apache-2.0 terms. That directory includes its license and upstream notice for the separately obtained `sqlparser-rs` library. The optional executable exchanges SQL samples and structural summaries with the skill through standard input and output.

## Development and evaluation references

The following snapshots identify the material consulted, not runtime dependencies or required project versions. The guides and synthetic exercises here are independently written. No upstream instructions, examples, binaries or test suites are redistributed. License labels describe the referenced snapshot or file only.

| Reference at reviewed commit | License | Topic |
| --- | --- | --- |
| [Dancan254/spring-boot-skills](https://github.com/Dancan254/spring-boot-skills/tree/b9857f69c5d3237bfce8e2ca1a9cad7257139e1a) | MIT | Spring version checks and test boundaries |
| [wzj1228516103/NoShitJava-skill](https://github.com/wzj1228516103/NoShitJava-skill/tree/76dac52ae0df7643515ebae69311ac8f13ca4b34/evals) | MIT | Paired trials, separating prompts and judgments |
| [alex-99-wq/java-codex-skills](https://github.com/alex-99-wq/java-codex-skills/tree/d0bb77411f734f2daf693a61b80b36faaa5046a3) | MIT | Call paths and module ownership |
| [sqlalchemy/sqlalchemy](https://github.com/sqlalchemy/sqlalchemy/blob/c3c8a1f40d787ae9e693de7130454f491589daf9/doc/build/orm/extensions/asyncio.rst) | MIT | Async session lifetime |
| [golang/go](https://github.com/golang/go/blob/8b66a5f5102d116d51deb9fcf0619e908ec192ac/src/context/context.go) | BSD-3-Clause | Deadlines and cancellation |
| [apollographql/skills](https://github.com/apollographql/skills/tree/02e1fc572a830921a7109d34b566289d05117389/skills/rust-best-practices) | MIT | Borrowing and ownership |
| [tokio-rs/tokio](https://github.com/tokio-rs/tokio/blob/d92e3356a282933fa498d096f0f4cd15f2fe8185/tokio/src/sync/mutex.rs) | MIT | Locks and suspension |
| [openbsd/src](https://github.com/openbsd/src/blob/8d4f6dfccc715f2a98eb3cb163f8538354f3798d/lib/libc/stdlib/reallocarray.c) | ISC (file header) | Allocation size arithmetic |
| [isocpp/CppCoreGuidelines](https://github.com/isocpp/CppCoreGuidelines/blob/5baf9fe252d034e8363217efc6e12c2215f2a442/LICENSE) | Custom, personal or internal business use | Background only; no copied text or code |
| [dotnet/skills](https://github.com/dotnet/skills/tree/11b7f5ffa8d773555ec100c3a615a33aed62af3c) | MIT | ASP.NET Core request boundaries |
| [dotnet/efcore](https://github.com/dotnet/efcore/blob/c4c74fdb4139b288ee88546fe899b0c926d7162f/src/EFCore/DbContext.cs) | MIT | Context concurrency |
| [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills/blob/18e8440f8e9eebe072fe1617bf19af957e942a97/skills/react-best-practices/SKILL.md) | MIT (skill metadata) | Waterfalls and render cost |
| [vuejs-ai/skills](https://github.com/vuejs-ai/skills/tree/198f0cd8f7f9c0a3d9b566ccc16de6677519ee78/skills/vue-best-practices) | MIT | Reactive state and components |
| [vercel-labs/web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines/blob/434b7f91364665f2f733b310ec54809bf8f37937/command.md) | MIT | Form interactions and keyboard focus |

Method references (unversioned, consulted 2026-12-12): OpenAI's [skill authoring guidance](https://learn.chatgpt.com/docs/build-skills) and [skill evaluations](https://developers.openai.com/blog/eval-skills/). These are links to articles, not bundled material.

Prompt design and controlled comparisons also draw on OpenAI's [GPT-6.2 family guidance](https://developers.openai.com/api/docs/guides/latest-model/gpt-6.2-astra.md) and [GPT-6.3 Astra guidance](https://developers.openai.com/api/docs/guides/latest-model/gpt-6.3-astra.md) (consulted 2026-12-12). The skills leave model and effort selection to the host.
