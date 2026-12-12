# AI Agent Engine for Codex

Eight independent engineering skills for editable prototypes, requirements, development, and testing. The only distributable skill source is `skills/<name>/`. Repository validators live in `tools/`; regression tests live in `tests/`.

Design inspiration: [AI Agent Engine](https://gitee.com/jiangqiang1996/ai-agent-engine) (independent implementation; upstream prose is not copied). License stays `GPL-2.0-only`.

中文：[README.md](README.md) · Install: [INSTALL.md](INSTALL.md) / [INSTALL.zh-CN.md](INSTALL.zh-CN.md)

## Current Mainline Facts

- Current version `0.8.0`
- Skill source: `skills/` (exactly eight; each skill is a closed resource tree and can be copied alone)
- Install: standard [skills](https://www.npmjs.com/package/skills) CLI; **no** project/global installers, `none|core|all` implicit tiers, or MCP shell
- Invocation: name the skill explicitly (for example `$ae-frontend` / `ae-grill`); invocation does not mandate a full workflow or multi-agent orchestration
- Delegation: skills can run with a single agent. Where the host supports it and in line with user instructions, the main agent may delegate independent tasks to native subagents within the current task; it owns integration and final verification. Delegation does not expand authorization.
- Checks: `npm test`, `npm run check`, `npm run check:smoke`, `npm run check:lint`

## Quick Start

Requires Node.js ≥ 20 and a host that supports Agent Skills.

```bash
# List skills in this repository
npx skills add YaoGUanquan/codex-ai-agent-engine -l

# Install all eight into the current project
npx skills add YaoGUanquan/codex-ai-agent-engine -y -s '*'

# Install one skill
npx skills add YaoGUanquan/codex-ai-agent-engine -y -s ae-grill

# Install globally (user scope)
npx skills add YaoGUanquan/codex-ai-agent-engine -g -y -s '*'
```

You can also copy a single `skills/<name>/` folder into the host skills directory; keep the complete skill folder with its scripts, assets, and references.

The published npm version `0.5.0` contains seven skills. See [INSTALL.md](INSTALL.md) for npm and source installation.

Invocation examples (Codex / hosts that support `$skill`):

```text
$ae-grill converge acceptance for the login change
$ae-frontend mode=dev implement order-list filters
$ae-backend mode=fix investigate double charge
$ae-unit-test add boundary cases for OrderService and run them
$ae-integration-test verify tenant isolation from order to payment
$ae-e2e-test mode=test-only run the existing checkout smoke
$ae-e2e-suite organize the project E2E suite and CI gate
```

See [INSTALL.md](INSTALL.md) for install, migration, and removal detail.

## The Eight Skills

| Skill | Purpose |
| --- | --- |
| `ae-spec` | Editable Vue prototype, annotations, and offline delivery after revision approval |
| `ae-grill` | Clarify requirements and design decisions. Group independent questions; ask separately when answers depend on each other or the user requests it. |
| `ae-frontend` | Frontend design, pages, and interaction; `mode=dev\|fix` |
| `ae-backend` | Backend implementation and root-cause fixes; `mode=dev\|fix`; keeps auth, contracts, transactions, and data-scale constraints |
| `ae-unit-test` | Generate and run unit tests with the project's existing framework; triage failures |
| `ae-integration-test` | Cross-module, API, auth, and persistence flows; requires a proven isolated environment |
| `ae-e2e-test` | Case-level browser verification; run existing scripts only, or author then run |
| `ae-e2e-suite` | Project-level E2E infrastructure, suite layout, and CI |

No PPT, TTS, SSH ops, standalone code-review entry, config center, or generic runtime platform. Skill text must not reference other skill names, sibling directories, a central dispatcher, or repository `tools/`.

### Task-specific guidance

Name the skill and describe the outcome. The skill uses the affected module's actual dependencies and loads only relevant guidance. No model selection or second skill is required.

- `$ae-backend` links directly to Java, Python, Go, Rust, C, C++ and C# guides. Use the [language index](skills/ae-backend/references/languages.md) for mixed projects. For a slow list, check visibility, counts and query volume. For partial writes, [trace the call and commit boundaries](skills/ae-backend/references/architecture.md).
- `$ae-frontend` covers [JS/TS](skills/ae-frontend/references/javascript-typescript.md), [Vue](skills/ae-frontend/references/vue.md) and [React](skills/ae-frontend/references/react.md). Use [design guidance](skills/ae-frontend/references/design.md) for layouts and interaction, or [performance diagnostics](skills/ae-frontend/references/performance.md) to measure loading and rendering.

```text
$ae-backend Fix a ten-row page that loads every order. Preserve access checks and exact totals.
$ae-frontend Fix stale results after quick filter changes. Check back navigation and narrow screens.
```

### Verification and delivery

Development and test skills normally report checks in the conversation. Use `gate-report.json` for changes to cross-module contracts, permissions or persistence behavior, or when the user or project requires a gate. Test-only requests leave code intact. Read-only analysis does not create a report by default. Revisit the same root cause when evidence, approach or environment changes; stop and explain the blocker when no further progress is possible.

Calling `$ae-backend` or `$ae-frontend` for a code change runs project checks and supplements missing rules on affected sources. Project thresholds, disabled rules and exclusions take precedence. Frontend files with the same missing rules are checked together. Java allows two nested `for` loops by default and flags a third; review repeated lookups and queries separately. Documentation-only changes skip code lint. C# uses the project's enabled Roslyn analyzers. See the [backend](skills/ae-backend/references/lint.md) and [frontend](skills/ae-frontend/references/lint.md) instructions and [language-specific checks](skills/ae-backend/references/languages.md).

After publication, update a tracked installation with `npx skills update -p` (project) or `-g` (global), check the installed files and invoke the skill in a fresh session. Update pinned references first. Reinstall local path sources, recopy manually installed folders in full, and merge personal external configurations separately. Project build and CI integration is opt-in.

## Migrating From The Old Plugin

Earlier releases shipped a Codex plugin (`plugins/ai-agent-engine-codex`) plus install/update scripts and optional implicit tiers. From `0.5.0` this is a standalone skill set:

1. Identify old installs: leftover `ai-agent-engine-codex` plugin trees, `.codex-plugin`, old `install-*` / `update-*` scripts, or a long list of retired `ae-*` skills (`ae-help`, `ae-plan`, `ae-lfg`, and similar).
2. Disable or remove the old plugin/skills in the host so they do not load beside the current collection.
3. Install with `npx skills add ...` above; **do not** run legacy `install-project` / `update-ae-codex`.
4. Keep personal docs, memory, config, backups, and journals; this release does **not** auto-scan or clean real personal installs.

Capability mapping (summary): clarification → `ae-grill`; frontend/design → `ae-frontend`; backend/SQL/service root cause → `ae-backend`; unit/TDD → `ae-unit-test`; API/business integration → `ae-integration-test`; browser cases → `ae-e2e-test`; E2E infra/CI → `ae-e2e-suite`. The old central orchestration, gate, graph, memory, archive, installer, language switcher, and multi-agent runtime is retired; see the `0.5.0` entry in [CHANGELOG.en.md](CHANGELOG.en.md).

## Repository Layout

```text
skills/           # Sole distributable skill source (8)
tools/            # Validators, syntax, release notes, public-content, smoke, test runner
tests/            # Regression tests
docs/             # Public templates/references and release checklist only
LICENSE
NOTICE.md
package.json      # files whitelist: skills/, LICENSE, NOTICE.md
```

The npm package does **not** ship `tools/` or `tests/`; those exist for this repository's development and CI.

## Development Checks

```bash
npm install
npm test
npm run check
npm run check:smoke
npm run check:lint
```

`check` covers syntax, skill frontmatter/closure, retired-path residue, release-note window, and public-content boundaries. `check:lint` runs ESLint and Checkstyle in temporary projects and requires [a supported Node.js version](skills/ae-frontend/references/lint.md), npm, JDK 11+, Maven and dependency access or a populated cache. Process notes and project memory stay outside this public repository.

The [frontend and backend evaluation pack](tests/skill-evals/README.md) contains 16 independent tasks and a reviewer scorecard. Run `node --test tests/skill-evals.test.mjs` to check synthetic examples, scoring and usage calculations offline. A reviewer starts actual model trials separately. Once results are available, run `node tests/skill-evals/usage.mjs ../runs.json` to compare uncached input, output and tool calls alongside scores for matched trials. See [NOTICE](NOTICE.md) for reference commits and licenses.

## Version Updates

Full history: [CHANGELOG.en.md](CHANGELOG.en.md). This section keeps at most five entries.

### 0.8.0 (2026-12-12)

- Load guidance on demand for seven backend languages, JS/TS, Vue, React, UI design and performance. Compare scores and token usage offline across 16 evaluation tasks.

### 0.7.0 (2026-12-12)

- Group independent questions. Report routine checks in chat and generate a delivery report for changes to cross-module contracts, permissions, or persistence, or when explicitly required.
- Keep the repair history and allow further attempts when the evidence, approach, or environment changes.
- Batch ESLint checks by missing rules. Java allows two nested `for` loops by default and flags a third. Lint distinguishes violations from checks that could not run or verify coverage.

### 0.6.0 (2026-12-10)
- Frontend and backend development now run lint by default, supplement missing rules, and record the commands and scope. Add Java EmptyCatchBlock and JavaScript, TypeScript, and Vue no-unsafe-finally.
- Add `ae-spec` for editable prototypes, annotations, revision approval and offline delivery, with 82 built-in components and charts.
- Add standalone delivery gates to six engineering skills and Spring Boot profiling to the Java test skills.
- Add Windows Slipwing and Playwright browser adapters to the prototype, frontend and E2E skills.

### 0.5.0 (2026-10-21)
- Rebuild as a standalone engineering skill set: sole distribute source `skills/` (seven skills), validators under `tools/`; remove the old plugin manifest, MCP shell, installers/updaters, and orchestration/gate/graph/memory runtime.
- Docs and install use the standard skills CLI; retire `none|core|all` implicit tiers and the old plugin update path; version `0.5.0`.
- Verification: `npm test`, `npm run check`, `npm run check:smoke`, `git diff --check`. Static checks and isolated skill copies prove closure and repository contracts only; real host-model and production acceptance are not claimed here.

### 0.4.0-beta.3 (2026-10-21)
- New installs default the implicit tier to `none` (explicit AE only); keep `core`/`all`. Updates and language switches preserve existing install settings and do not force migration. Fix Cursor metadata treating core skills as model-invocable under `none` (`cursorShouldDisableModelInvocation`).
- Adjust `ae-debug`: drop the fixed “list 3–5 hypotheses”; propose falsifiable hypotheses only when evidence is ambiguous; missing environment blocks only dependent fix/acceptance work; insufficient evidence must not claim a confirmed root cause.
- Add offline model-evaluation prep/result check entry (`scripts/model-evaluation-check.mjs`) and worker acceptance counterexamples; keep specs separate from run results so one run cannot rewrite historical norms.
- Verification: `npm test`, `npm run check`, `npm run check:smoke`, `git diff --check`. Real GPT-6.1 Sol / GPT-6 Astra contrasts were not run in this environment (not-run/blocked); Grok Bot self-runs do not substitute for model-behavior evidence.

## Important Boundaries

- Process notes, handoffs, and long-term AI memory stay out of this public repository; only public templates/references and the release checklist remain.
- Failures must be classified as product, test, spec, or environment; do not weaken assertions, skip without cause, or silently degrade.
- Git write, push, merge, publish, real database writes, and changes to real personal installs need separate authorization; this document is not that authorization.

## License And Attribution

- This repository: `GPL-2.0-only` (see [LICENSE](LICENSE), [NOTICE.md](NOTICE.md))
- Upstream attribution is in NOTICE; if upstream states `GPL-3.0-or-later`, this repository does not change its own license unilaterally
