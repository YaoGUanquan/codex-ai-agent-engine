# Changelog

This file is the complete release history of AI Agent Engine for Codex (since 0.3.7; earlier versions shipped without release notes). The `README.en.md` version section keeps only the latest five versions; every release appends the current entry to both files, README entries beyond the window move here, and `node tools/check-release-notes.mjs` enforces the mapping.

中文版本: [CHANGELOG.md](CHANGELOG.md)

### 0.10.0 (2026-12-17)

- Run supplemental design checks on relevant backend and frontend changes, including async work, concurrency, resource cleanup, requests and lifecycle. Honor existing coverage and explicit disables.
- Cover 53 rules for Java, MyBatis and SQL. Expand row-by-row query, batch write, migration and architecture checks, with optional project rules for read models and approved fallbacks. Keep terminal and JSON output and add summary, SQL review and CSV exports.
- Add an optional Rust engine for Git baselines, diagnostic comparison, content fingerprints and result caching. Keep the default Node.js path. The Rust SQL parser runs in comparison mode, and the Java analyzer continues to produce the official diagnostics.
- Add English prompts for three rounds of implementation, adversarial review and final acceptance to the frontend and backend skills, with three new evaluation tasks.

### 0.9.0 (2026-12-16)

- Add offline data access checks in `ae-backend` for repeated Java CRUD, dynamic MyBatis predicates, and unbounded SQL writes. Existing project rules, exclusions, and explicit disables take precedence. Without a baseline, checks default to reporting.
- Compare against a Git commit or a saved snapshot. Delta checks return `1` for new or worsened clear violations and `2` when verification is blocked. Historical findings and questions about data scope, permissions, or transactions remain review items.
- Expand review guidance for large queries, batch writes, and migrations. Add four evaluation tasks. Some inline Astra trials timed out, and automatic host loading still needs verification.

### 0.8.0 (2026-12-12)

- Add targeted Java, Python, Go, Rust, C, C++ and C# guides to `ae-backend`, with checks for call paths, transactions, concurrency, batch queries and resource cleanup.
- Extend `ae-frontend` with JS/TS, Vue, React, design and performance guides covering request races, mobile layouts, keyboard access and browser verification.
- Shorten both entry points, distinguish read-only analysis from lint and implementation, and stop repeated probes when an executor cannot start. All eight skills remain independently installable.
- Add 16 tasks with separate prompts and rubrics, offline scoring and paired comparisons of token usage and tool calls. Live model trials start manually.

### 0.7.0 (2026-12-12)

- Simplify the instructions for all eight skills. `ae-grill` can group independent questions and asks separately when answers depend on each other or the user prefers it.
- Report routine checks in chat. Development and test skills generate `gate-report.json` for changes to cross-module contracts, permissions, or persistence, or when the project or user requires it. Remove the two-round repair limit per root cause while retaining the history. Retry when the evidence, approach, or environment changes.
- Choose joins, projections, grouping, or bounded batch reads based on cardinality, pagination, and access paths. Java allows two nested `for` loops by default and flags a third. Checkstyle preserves file paths across drives and no longer reports scanned files as missing when Windows uses short paths.
- Deduplicate ESLint inputs and group files by missing rules, preserving project thresholds and disabled rules. Java and frontend lint return `1` for violations and `2` when verification is blocked. Add `npm run check:lint` to exercise both tools locally and in CI.

### 0.6.0 (2026-12-10)
- Frontend and backend development now run lint by default, supplement missing rules, and record the commands and scope. Add Java EmptyCatchBlock and JavaScript, TypeScript, and Vue no-unsafe-finally.
- Add `ae-spec` with editable multi-page prototypes, hotspots, rules and annotations. Approved revisions can export offline HTML, PNG, SVG and ZIP. The editor comes with 82 built-in components and charts and supports trusted local catalog extensions.
- Add independent `gate-report.json` execution to six engineering skills, with failure attribution and repair verification. Java test skills profile Maven, Gradle and Spring Boot 3/4 and describe isolated database verification.
- Add Windows Slipwing and Playwright CLI browser verification to the prototype, frontend and E2E skills.

### 0.5.0 (2026-10-21)
- Rebuild as a standalone engineering skill set: sole distribute source `skills/` (exactly seven: `ae-grill`, `ae-frontend`, `ae-backend`, `ae-unit-test`, `ae-integration-test`, `ae-e2e-test`, `ae-e2e-suite`); validators move to `tools/`, regressions stay in `tests/`.
- Remove the old plugin manifest, MCP shell, project/global installers and updaters, language switchers, and orchestration/gate/issue/graph/memory/archive runtime; no `none|core|all` implicit tiers or compatibility shims.
- Docs and install use the standard skills CLI; sync README/INSTALL/AGENTS/NOTICE/.cursorrules/release checklist. Legacy installs get documentation-only migration guidance; real personal installs are not auto-scanned or cleaned.
- Verification: `npm test`, `npm run check`, `npm run check:smoke`, `git diff --check`. Static checks and isolated skill copies prove closure and repository contracts only; real host-model, browser, and production acceptance need separate evidence and are not claimed here.

### 0.4.0-beta.3 (2026-10-21)
- Fresh-install default implicit tier is now `none` (explicit AE only). `core`/`all` remain; update and language switching preserve existing install settings without forced migration. Fix Cursor metadata treating `none` like `core` in `cursorShouldDisableModelInvocation`.
- Update `ae-debug`: remove the fixed "list 3-5 hypotheses" rule; propose falsifiable hypotheses only when evidence is ambiguous; missing environment blocks only dependent fix/acceptance; insufficient evidence is not a confirmed root cause.
- Add offline model-evaluation prepare/result validation (`scripts/model-evaluation-check.mjs`) and worker-acceptance counterexamples; keep specs separate from run records.
- Verification: `npm test`, `npm run check`, `npm run check:smoke`, `git diff --check`. Live GPT-6.1 Sol / GPT-6 Astra comparisons were not run here (not-run/blocked); a Grok Bot self-run is not GPT behavioral proof.

### 0.4.0-beta.2 (2026-10-20)
- Installers accept `--implicit core|all|none`; **default tier changes from `all` to `core`** (only ae-help / ae-plan / ae-work / ae-review / ae-debug allow natural-language implicit invocation). Non-core natural language should go through ae-help routing or explicit `$ae-*`; pass `--implicit all` to restore the previous behavior.
- Validation commands: `npm test`, `npm run check`, `npm run check:smoke`, and `git diff --check`. These static and local checks do not prove live Codex host/model behavior.

### 0.4.0-beta.1 (2026-10-15)
- Add reusable team roles and a task-sensitive execution contract: approve complex plans first, keep small tasks inline, and let the parent own native dispatch, integration and evidence-backed acceptance.
- Team-execution write authorization moves from explicit opt-in to a parent-agent gate (`write_requires_explicit_opt_in: false` + `write_requires_parent_gate: true`); write workers still need explicit parent approval, and `can_spawn_write_agents*` stays false.
- Analyze file and business-resource read/write conflicts per wave, with host slots, execution state and automatic concurrency. Preserve explicit off/read-only choices and allow unrelated dirty work.
- Strengthen source-to-output memory, query and concurrency budgets with isolated data fixtures and a five-case real-model comparison specification. Explicitly prefer `gpt-6.1-sol` for the trial without silent model substitution.
- Validation commands: `npm test`, `npm run check`, `npm run check:smoke`, `git diff --check`. Static and isolated-install checks establish helper, instruction and distribution contracts only. Real-model comparison is pending; quality, speed and production capacity gains are unproven.

### 0.3.56 (2026-10-15)
- Share test selection, evidence reuse and invalidation rules: isolate single failures, explain full-suite escalation, and avoid reruns merely for review, shipping or context recovery. Remove fixed execution counts and blanket dirty-worktree confirmations. Narrow skill entry trigger copy to emphasize explicit requests before specialist gates (default `implicit` tier remains `all`, matching the mid-I series plan).
- Make GPT-6.1 the primary behavior acceptance target with eight reusable scenarios and three comparison variants, each repeated twice. Real model evaluation is pending; performance and quality improvements are not yet proven.
- Validation commands: `node --test tests/model-adaptation.test.mjs tests/instruction-audit.test.mjs`, `npm test`, `npm run check`, `npm run check:smoke`, `git diff --check`. Static and isolated-install checks establish written rules, metadata and distribution contracts only; delivery records report actual outcomes and failures.

### 0.3.55 (2026-10-13)
- Remove the `.ae-source` maintenance mirror: plugin `plugins/ai-agent-engine-codex/skills` is the only skill source; delete `check-skill-mirror` and drop mirror roots from contract/language/audit scripts.
- Rewrite regression tests to assert only the plugin `SKILL_ROOT`; scrub ae-source guidance from docs and the release checklist; bump to 0.3.55.
- Validation commands: `npm test`, `npm run check`, `npm run check:smoke`, and `git diff --check`. These static and local checks do not prove live Codex host/model behavior.

### 0.3.54 (2026-09-30)
- Compress 12 high-frequency AE skill entrypoints to under 4 KiB and move detailed procedures into conditionally loaded references, reducing default context and repeated workflow text.
- Keep the plugin source and `.ae-source` maintenance mirror aligned, with regression coverage for entry size and route selection.
- Validation commands: `npm test`, `npm run check`, `npm run check:smoke`, and `git diff --check`. These static and local checks do not prove real Codex host/model token consumption or behavioral gains.

### 0.3.53 (2026-09-28)
- Add `micro`, `small`, `standard`, and `high-risk` task-size gates with bounded work budgets: small requests use the smallest applicable path by default, explicit scope wins, and work stops at acceptance, a real blocker, or budget exhaustion.
- Tighten `ae-lfg`, `ae-review`, `ae-task-loop`, and `ae-web-forge` with fast routing, scope-locked review, and bounded rework stops to avoid unrelated scans, repeated ceremony, and unbounded retries; keep the plugin source and maintenance mirror synchronized with regression coverage.
- Add a test side-effect boundary: never connect to user-managed MySQL or other datastores by default; `single-request-curl` and project smoke carriers must prove disposable/test-only isolation. Extend the shared scale contract with token accounting, context/output caps, progressive disclosure, explicit stop reasons, and ledger-based audit resumption after compaction; missing isolation is reported as `blocked`.
- Validation commands: `node --test tests/skills-docs.test.mjs`, `npm test`, `npm run check`, `npm run check:smoke`, and `git diff --check`.

### 0.3.52 (2026-09-27)
- Fix reviewed installation recovery failures: reject missing arguments before locking and preserve bounded, redacted updater diagnostics, operation IDs and journal paths, distinguishing completed rollback from failed recovery.
- Ordinary mentions of `ae-doc-pages:v1` no longer count as damaged routers. External document maintenance creates a durable report and per-file journal before mutation; reporting failures retain applied/pending recovery evidence and stop further writes.
- Validation commands: `node --test tests/install-scripts.test.mjs tests/docs-lifecycle.test.mjs`, `npm test`, `npm run check`, `npm run check:smoke`, and `git diff --check`. Evidence covers local regressions, fault injection and isolated installation. Global updates require separate journal, Codex registration and Cursor-copy verification, not current-chat reload or production acceptance.

### 0.3.51 (2026-09-27)
- Integrate bounded scanning with memory pagination: graph, task and review-impact scans exclude immutable pages by default. Explicit inclusion remains read-only evidence, including plan-declared pages; workers never acquire page write ownership, while changed-file review inventories remain intact.
- Recovery accepts one absolute external docs root and artifact-type filtering with explicit path bases, scope and completeness. Invalid roots/options never fall back to repository docs, and location selection does not verify registered project/branch identity. Update LFG, worker guidance, the shared contract and help.
- Coordinate with memory maintenance to unify Windows document case-alias identity and local locks while preserving legacy routers/pages; POSIX identities are not merged through blanket lowercasing.
- Validation commands: `node --test tests/scale-memory-integration.test.mjs tests/docs-lifecycle.test.mjs tests/memory-navigation.test.mjs`, `npm test`, `npm run check`, `npm run check:smoke`, and `git diff --check`. Evidence covers isolated local integration, two-process exclusion, byte recovery and installation distribution, not live external migration, current-user installation, multi-host consistency or production throughput. See validation records for environment-specific skips.

### 0.3.50 (2026-09-27)
- Route all 40 skills through a role-specific shared scale/distributed contract for capacity, backpressure, idempotency, partitioning, recovery, mixed versions and evidence tiers; preserve specialized data-access and document-pagination ownership.
- Bound graph/task/recovery/issue traversal, bytes and time with explicit incompleteness; avoid repeated backtracking on malformed import/export text. Add content-aware task candidates, fail-closed profile/YAML handling and visible conversion/OpenAPI truncation. Gate declarations are not execution evidence; blocked gates exit 1.
- Stage and validate project installs with local writer locks, fingerprints and recovery journals. Bind global installation to previewed source content, clean failed staging, publish the verified copy and serialize writers; separate installed updates from failed maintenance. Component swaps are not a cross-component atomic transaction or a multi-host lock.
- Validation commands: `node --test tests/scale-runtime.test.mjs tests/install-scripts.test.mjs tests/global-install.test.mjs`, `npm test`, `npm run check`, `npm run check:smoke`, and `git diff --check`. Evidence is limited to local helpers, isolated concurrency/recovery, static skills and distribution contracts. Privilege-blocked Windows file-link fixtures are explicitly skipped; target capacity, multi-host reliability, production acceptance and current-user installation remain unverified.

### 0.3.49 (2026-09-27)
- Extend growth control to memory topics, development history, navigation and rolling logs with `ae-docs-maintain` audits/lossless pagination, `ae-docs-append` automatic bounded writes and resumable `ae-docs-search`. Routers have fixed budgets and original bytes remain recoverable.
- Add explicit registered-external-docs batch maintenance bound to context manifests and preview hashes, with per-file verification. Update bilingual scaffolds, shipping gates and mirrors. Formal contracts, SQL, structured registries, JSONL chains and archives are not automatically rewritten; no background jobs or history deletion.
- Validation commands: `node --test tests/docs-lifecycle.test.mjs tests/memory-navigation.test.mjs`, `npm test`, `npm run check`, `npm run check:smoke`, and `git diff --check`. Evidence covers local pagination/search, byte recovery and isolated distribution; live external application requires its per-file report, not a global installation, arbitrary-write protection or measured model token/latency gains.

### 0.3.48 (2026-09-27)
- Bound the memory router to 4096 UTF-8 bytes/80 lines and topics to 15KiB. Add `ae-memory-index` audit/check and source-hash-guarded lossless compaction; immutable pages preserve original bytes without deleting history or distilling other topics.
- Add `ae-memory-search` bounded literal search: five short path/line excerpts by default, explicit historical scope, visible scan truncation and caller-resolved external docs roots. Declared relation queries remain unchanged; templates prohibit dated logs in the router.
- Validation commands: `node --test tests/memory-navigation.test.mjs`, `npm test`, `npm run check`, `npm run check:smoke`, and `git diff --check`. Evidence covers local filesystem/CLI, mirrors and isolated installation contracts only; an isolated Axon sample is not live migration, global installation or measured model token/latency improvement.

### 0.3.47 (2026-09-24)
- Add a conditional data-access contract across 14 requirement, design, implementation, refactoring, diagnosis and acceptance skills: query budgets, logical pagination units, separate count validation, and execution-batch versus transaction-commit boundaries.
- Compare auxiliary lookup/extension tables and precomputed read models with consistency, backfill and rebuild costs. Durable async bulk saving covers acceptance, backpressure, chunks, idempotency, checkpoints, recovery and completion. MyBatis-Plus choices depend on actual versions; no blanket count-disable, table or queue requirement.
- Validation commands: `node --test tests/data-access-contract.test.mjs`, `npm test`, `npm run check`, `npm run check:smoke`, and `git diff --check`. These verify instruction structure, reviewer selection, mirrors and isolated installation distribution, not model adherence, business-database performance, real async recovery or a current-user installation update.

### 0.3.46 (2026-09-13)
- Unify runtime entry selection with one read-only resolver: prefer the project wrapper and use the current-user global dispatcher only when the path is absent. Invalid paths, dangling links and command failures remain visible; never silently change versions or retry commands.
- Active skills and the capability catalog use the `node "$aeEntry"` template with a shared bootstrap reference. Help emits shell-safe PowerShell/POSIX assignments for its actual invocation path; command arguments and authorization boundaries stay unchanged.
- Validation commands: `node --test tests/runtime-entry.test.mjs tests/instruction-audit.test.mjs tests/skills-docs.test.mjs`, `npm test`, `npm run check`, `npm run check:smoke`, and `git diff --check`. Focused tests cover both shells, consumer installation and an isolated global dispatcher, not a real global update, host discovery or GPT-6 Astra routing/token gains. See the delivery review for full-suite results.

### 0.3.45 (2026-09-13)
- First audit optimization batch: distinguish canonical plugin source, maintenance mirror, consumer installation, and generated outputs; remove obsolete README release entries while retaining full history in CHANGELOG.
- Narrow the three frontend skill triggers, reuse existing routing decisions, and load visual references conditionally. Add six positive/negative routing cases while retaining safety and browser evidence gates. Runtime entry unification remains pending.
- Validation commands: `node --test tests/instruction-audit.test.mjs tests/skills-docs.test.mjs`, `npm test`, `npm run check`, `npm run check:smoke`, and `git diff --check`. These prove static instruction, mirror, and isolated installation-distribution contracts only, not measured GPT-6 Astra routing accuracy, token savings, or real-model compatibility.

### 0.3.44 (2026-09-10)
- Fix Cursor discovery for `ae-reverse-engineering`: the skill was indexed, but its English-only `SKILL.md` frontmatter made Chinese searches such as `授权逆向` ineffective. Add bilingual capability terms and explicit `/ae-reverse-engineering` and `$ae-reverse-engineering` invocation tokens.
- Keep the existing authorization, static-first, and defensive safety boundaries unchanged, and add regression assertions for Cursor-consumed frontmatter plus source/mirror consistency.
- Validation covers focused and full tests, contract checks, install smoke, release notes, diff formatting, and the current-user global install. Static evidence does not replace manual Cursor UI confirmation after reload.

### 0.3.43 (2026-09-10)
- Add a model-neutral adaptation contract so core workflows scale from task risk, acceptance criteria, active tool schemas, and observed capabilities instead of model labels or fixed `reasoning_effort` assumptions.
- Strengthen init-generated guidance with fail-visible behavior, root-cause and structural-fix decisions, progressive instruction loading, repository-script validation ordering, diff review, and proof-tier boundaries while preserving concise `minimal` output.
- Extend skill contract checks to relative Markdown links. Validation covers focused and full tests, contract checks, install smoke, release notes, and diff formatting; it does not prove runtime equivalence across every GPT-5.6/GPT-6 provider or Codex host.

### 0.3.42 (2026-09-08)
- Add a Java/Spring Controller-test structural boundary: test source must not subclass a production Controller carrying Spring MVC mappings or OpenAPI endpoint annotations, preventing static scanners from publishing inherited mappings as duplicate endpoints. For protected authentication or request-context seams, use an existing MVC slice, a directly instantiated Controller with mocks, or a Mockito spy/proxy; `@Hidden` and Javadoc ignore markers are not enforcement.
- Add a JVM web-controller section to `ae-tdd`; regression tests lock both the rule text and source/mirror consistency.
- Validation commands: `node --test --test-name-pattern "backend language guidance and fullstack contract alignment|mattpocock-adapted guidance" tests/skills-docs.test.mjs`, `npm test`, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`, and `git diff --check`. Proof is limited to local skill, mirror, and installation-distribution contracts, not target-project runtime or third-party IDE-plugin behavior.

### 0.3.41 (2026-09-03)
- Add an `ae-frontend-design`-owned component and data-access contract, routing `ae-web-app`, `ae-web-forge`, `ae-design`, `ae-review`, and `ae-lfg` through reuse and ownership decisions for dialog, drawer, list, table, form, style, API-call, query, and mutation work.
- Define the token/primitive, shared semantic component, feature component, and route hierarchy; add dialog/drawer, list/table, and form state contracts plus extraction review before a third equivalent implementation. When a local owner exists, rendering components must not duplicate raw HTTP, auth, envelopes, transforms, pagination, cancellation, retry, or error normalization.
- Validation commands: `node --test --test-name-pattern "frontend component and data-access governance" tests/skills-docs.test.mjs`, `npm test`, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`, and `git diff --check`; proof is limited to local skill/mirror/install distribution contracts, not target-project runtime behavior.

### 0.3.40 (2026-09-03)
- Add an `ae-backend` persistence contract so requirements, design, backend, SQL, review, and full-workflow skills agree on primary-key, lifecycle, audit, deletion, concurrency, enum, exception, and migration decisions for new tables; unresolved keys must ask auto-increment BIGINT versus UUID rather than defaulting.
- Restrict Java/MyBatis-Plus `@Version`, `@TableLogic`, and `FieldFill` examples to confirmed framework and applicable table types, with soft-delete, optimistic-lock, enum, and exception-translation constraints.
- Validation commands: `node --test --test-name-pattern "backend language guidance and fullstack contract alignment" tests/skills-docs.test.mjs`, `npm test`, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`, and `git diff --check`; proof is limited to local skill/mirror/install distribution contracts, not target-project runtime behavior.

### 0.3.39 (2026-09-01)
- Add `minimal`, default `ae-core`, and legacy-complete `full` profiles to `ae-init`; generated `AGENTS.md` guidance now includes actual package scripts and exposes read-only `--nested preview` plus `--explain-instructions` diagnostics.
- New generated files use one managed start/end region. `--force` replaces only that region and preserves surrounding user content, while legacy marker-only files report conflicts without being overwritten. Register the MIT-licensed `agentsmd/agents.md` open-format source and keep Codex override behavior scoped to the OpenAI client.
- Validation: all 4 focused init tests, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`, and `git diff --check` passed. `npm test` ran 167 tests: 165 passed and 2 returned `EPERM` before product assertions because this Windows host cannot create test symlinks. These checks do not prove identical precedence across all AGENTS.md clients or that suggested nested candidates should be created.

### 0.3.38 (2026-08-31)
- Audited `greensock/gsap-skills` and adopted portable motion guidance: transform/opacity preference, coordinated timelines, lifecycle cleanup, debounced layout refresh, and lowest-device verification; added GSAP to the external freshness watch without importing its runtime or examples.
- Validation: `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`, `git diff --check`.

### 0.3.37 (2026-08-30)
- Fixed global updater exit-code propagation and temporary clone cleanup on failure, added local Git fixture regression coverage, and aligned ae-update wording with global installation behavior.
- Validation: `npm run check`, `npm run check:smoke`, and `node --test tests/ae-tools.test.mjs --test-name-pattern="global updater"`; two full-suite Windows symlink fixture tests remain environment-limited by `EPERM`.

### 0.3.36 (2026-08-30)
- Repaired the global command contract: help routes update, language, and checker commands through the user dispatcher; `ae-update` runs global-installer preview/apply from a cloned release.
- Clarified `--project-root` versus repository-relative `--root`, preserved generic read-only graph scans, and added explicit `--compat` design reporting without weakening strict default gates.
- Verification: focused tests, `npm run check`, `npm run check:smoke`, release-note checks, and installed Codex/Cursor fingerprint checks.

### 0.3.35 (2026-08-30)
- Upgrade external skill watches to path-evidence semantics: Gitee AE is the `primary-upstream`, while Taste, Impeccable, and mattpocock are supplementary research sources. `affectedSkills` is populated only when repeated `--changed-path` values match adopted `upstreamPaths`; a changed HEAD alone produces `stale-impact-unverified` candidates. An explicit remote commit must be one 40-character hexadecimal value, and drive-relative or URI-like paths are rejected.
- Add a shared UI Direction Contract, `audit` / `refine` / `adjust` / `harden` routing, design-template integration, evidence-backed visual review, and screenshot validity/contradiction rerun gates. Four replay scenarios preserve operational UI, existing baselines, and mobile constraints without copying external prompts, detectors, or runtimes.
- Verification: both focused test groups, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`, and `git diff --check` passed. `npm test` ran 160 tests: 158 passed and 2 returned `EPERM` before product assertions because this Windows host cannot create the test symlinks. Passing checks prove path-impact output, conditional UI Direction Contract enforcement, skill/source mirrors, contracts, and install distribution consistency; they do not prove the symlink-escape cases, user-perceived visual improvement, pixel-perfect fidelity, or browser acceptance that was not run.

### 0.3.34 (2026-08-22)
- Track `mattpocock/skills` as a recheckable source: `skill-audit --watch` compares the pinned commit with a remote observation and reports only `current` / `stale` / `unavailable` plus affected AE skills. It does not rewrite skills or memory.
- Verification: `npm test`, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`, and `git diff --check`. These checks prove the watchlist, recheck command, and source/mirror locks for the adapted skills; they do not prove later upstream commits or skill outcomes in real projects.

### 0.3.33 (2026-08-22)
- Report generation now supports Git-friendly Markdown output alongside the existing offline self-contained HTML view; the audit counter now counts individual findings, including deferred findings.
- Verification: `npm test`, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`, and `git diff --check`.

### 0.3.32 (2026-08-22)
- Add Codex-native parallel worker request contracts, self-contained offline HTML reports, a local Markdown issue tracker, and a static audit across all 40 skills. Claude/OpenCode runtime behavior, background agents, automatic commits, and external tracker runtimes remain outside AE.
- Strengthen `ae-debug`, `ae-tdd`, `ae-tasks`, `ae-review`, and `ae-refactor` with falsifiable diagnostics, independent oracles, tracer bullets, Standards/Spec review axes, and deep-module judgment. Issues reject invalid transitions, dependency cycles, and resolved path escapes; reports escape input and use no CDN by default.
- Verification: `npm test`, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`, and `git diff --check`. These checks prove local helpers, skill mirrors, and install/distribution contracts; they do not prove that a Codex parent uses worker suggestions, external tracker synchronization, browser visual acceptance, or skill outcomes in real projects.

### 0.3.31 (2026-08-17)
- Project installation now requires an explicit target and uses recorded component ownership, staging backups, recovery, and explicit `--replace-modified` authorization before replacing changed or unknown managed content. Local static previews are loopback-only and reject canonical link escapes; evidence writes are serialized; quoted CSV/TSV input and review-contract selector validation are hardened.
- Verification: `npm.cmd test`, `npm.cmd run check`, `npm.cmd run check:smoke`, `node scripts/check-release-notes.mjs`, and `git diff --check`. These checks prove local installer, helper, mirror, and distribution contracts only; they do not prove target-project deployment, external network serving, or browser acceptance.

### 0.3.30 (2026-08-13)
- Global apply now copies each personal-plugin `ae-*` skill into a real directory at the current user's `~/.cursor/skills/<name>` (not a symlink or junction). Cursor does not track skill-directory symlinks, so the 0.3.29 links never appeared in `/ae`. Legacy links that still resolve to the personal plugin are replaced with matching copies without `--retire-modified`; user-edited `ae-*` entries still require that authorization. It does not recreate `~/.agents/skills` and never writes `~/.cursor/skills-cursor`.
- Verification: `npm test`, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`. These checks prove isolated-home copy creation, legacy-link upgrades, foreign Cursor skill retention, failed-batch rollback, and preview/doc contract consistency. They do not prove the current Cursor chat's `/ae` palette refreshed; open a new Cursor thread to observe slash discovery.

### 0.3.29 (2026-08-13)
- After publishing the Codex personal plugin, global apply creates current-user `~/.cursor/skills/ae-*` directory junctions (or POSIX directory symlinks) pointing at `$HOME/plugins/ai-agent-engine-codex/skills/<name>`, so Cursor and Codex discover the same AE skills. It does not recreate `~/.agents/skills` and never writes `~/.cursor/skills-cursor`.
- Verification: `npm test`, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`. These checks prove isolated-home link creation, foreign Cursor skill retention, failed-batch rollback, and preview/doc contract consistency. They do not prove the current Cursor chat's `/ae` palette refreshed; open a new Cursor thread to observe slash discovery.

### 0.3.28 (2026-08-13)
- Global refresh: synchronize the root package and plugin manifest versions, then refresh the current user's AE plugin and dispatcher through the personal marketplace global-install flow; project-level docs, source, and user project data are unchanged.
- Verification: `npm test`, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`. These checks prove version, skill mirror, install contracts, and global preview/install flow consistency; they do not represent runtime acceptance in target projects.

### 0.3.27 (2026-08-13)
- `ae-test-api` and the shared local smoke gate now build a sanitized request-context manifest before resolving `project runner -> single-request curl fallback -> blocked`. The pure contract requires an input provider for every applicable header, matching path/query/body same-context aliases, non-static lifetimes for derived values, and a project runner for non-GET methods unless the contract proves they are read-only.
- Add `plugins/ai-agent-engine-codex/scripts/request-context-contract.mjs` to validate context completeness, same-process credential visibility, runner method/path/assertion coverage, fallback eligibility, and `passed/request-context/client-config/transport/auth/business` outcomes (2xx is `passed`, 5xx is `transport`) without network access or secrets. The API verification record template now includes Request Context, Carrier, and Outcome fields.
- Verification: `npm test`, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`. These checks prove pure contract behavior, skill docs, mirror, and distribution consistency; they do not prove authenticated target APIs, real header values, or state-changing smoke acceptance.

### 0.3.26 (2026-08-11)
- Add minimal legacy counterpart sections to the frontend guidance: `svelte-guidance.md` gains Svelte 4 (stores and `$:` reactive statements) counterparts, `angular-guidance.md` gains NgModule-era counterparts, and `vue-guidance.md` gains Options API counterparts; each sits beside the modern baseline with the stack-conditional first line and the "match existing repository style" fallback unchanged. A new regression test locks the sections and mirror equality (red first, then green).
- Add the maintainer map `docs/ae/references/frontend-quality-contract-map.md` recording the five correspondence groups, two coverage gaps, and existing test locks across `web-ui-quality.md`, the `ae-review` Frontend Components / Styles lens, and `browser-acceptance.md`; the map is descriptive, is not a fourth contract surface, and adds no checker. This batch closes roadmap items 7 and 10 early at the user's direction (the recorded triggers had not fired; see the 2026-08-11 decision-log entry).
- Verification: `npm test`, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`. These checks prove skill docs, mirror, and distribution contracts only, not runtime acceptance of legacy stacks (Svelte 4 / NgModule / Options API) in any target project.

### 0.3.25 (2026-08-11)
- Unify the requirements-artifact directory declarations: the capability catalog's `ae-brainstorm` `artifactPath` moves from `docs/ae/brainstorms` to `docs/ae/prds`; the `ae-help` artifact contract's Requirements row and requirements frontmatter example now use `docs/ae/prds` with the `ae-prd` capture shape (`type: prd`), the plan `origin` example follows, and legacy requirements may remain under brainstorms; the `ae-review` document-review default search now includes `docs/ae/prds`. The top-level `artifactPaths` map and the init templates have been correct since 0.3.22 and are unchanged; `docs/ae/brainstorms` remains the exploratory-notes directory (`artifactPaths.ideas`).
- Add regression assertions locking the directory declarations (catalog, artifact contract, and scope detection in source and mirror); the stale directory note in the work reference project's existing `docs/ae/README.md` was fixed alongside (an init-managed legacy file that plugin updates do not rewrite).
- Verification: `npm test`, `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`. These checks prove skill docs, mirror, and distribution contracts only, not runtime acceptance in any target project.

### 0.3.24 (2026-08-11)
- Upgrade `tidy` archive conflicts from skip to lossless file-by-file merge: when the target exists, missing files move in, identical files deduplicate, and same-name different-content files arrive with a `.from-active-<date>` suffix; the emptied source directory is removed. Add a `memoryBudget` report (default 15KB, `--memory-budget-kb`; report-only, memory files are never moved).
- Post-update auto maintenance: after installing files, `update-project` runs `tidy --apply` through the target's `scripts/ae-tools.mjs` (done notes, empty dirs, expired evidence; never stale archiving) and reports the summary under `maintenance` in the update output; `--no-tidy` skips it; a missing CLI or failed pass degrades to skipped without blocking the update. INSTALL (both languages), the README update section, and the `ae-update` skill document the behavior.
- Governance execution: the two same-name archive conflicts in the work reference project were merged clean, a memory-distillation handoff now waits in that project for its own sessions, and Light Path / collision calibration signals were added to the 0.3.23 experience note.
- Verification: `npm test` (five new cases covering merge, memory budget, and auto maintenance), `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`. These prove CLI behavior and distribution contracts; auto maintenance is evidenced by local git-repository simulation and does not represent end-to-end updates against real remotes.

### 0.3.23 (2026-08-11)
- Add the `tidy` maintenance command: classifies `docs/00-process/active/` notes (done/empty/stale/archived-pointer/active) and detects expired evidence under `docs/ae/gates/` and `docs/ae/evidence/artifacts/` against the retention window (default 3 months); dry-run by default, `--apply` archives done notes, removes empty dirs, and moves expired evidence while rewriting ledger references; `--archive-stale`, `--stale-days`, and `--retention-months` tune the policy; existing archive targets are skipped safely.
- Fix `parseOptions`: repeated `--key value` flags accumulate into arrays, so `gate --validation` records every validation command separately.
- Four skill refinements: the `ae-prd` capture template gains a `## Perspective Collision (Conditional)` landing section and `ae-brainstorm` gains deterministic collision triggers (skip S1-S2 single-direction tasks, four perspectives by default) with an explicit landing rule; `ae-review` gains a Light Path (at most 3 files, no public API/data/security/dependency boundary, not a delivery gate -> single lane without review-package/review-contract) plus persona quick selection; `ae-brainstorm`/`ae-prd`/`ae-review` point their evidence-tier wording at the single definition in `ae-plan/references/validation-evidence-profile.md`; `ae-handoff` and `ae-lfg` share one handoff routing rule (task-scoped handoffs in the process directory, standalone cross-session handoffs in `docs/ae/handoffs/`).
- Memory maintenance rule templates (en/zh-CN) and this repository's rules gain a size-and-distillation budget (about 15KB per file, yearly decision-log rotation, quarterly reviewStatus pass, archive retired topics).
- Verification: `npm test` (new gate accumulation and tidy cases, 121 total), `npm run check`, `npm run check:smoke`, `node scripts/check-release-notes.mjs`. These prove CLI behavior, skill docs, and distribution contracts stay consistent; the tidy runs on this repository and the work reference project are evidenced by command JSON output and do not represent runtime acceptance of other projects.

### 0.3.22 (2026-08-11)
- Knowledge-base governance batch one: `docs/ae/prds/` is the canonical requirements directory; `ae-brainstorm` reuses the `ae-prd` capture contract and writes durable requirements to `docs/ae/prds/`, removing the duplicate `requirements-capture.md`; `recovery` scans PRD artifacts; init provisions `docs/ae/prds` and no longer creates the legacy `docs/ai-memory` compatibility pointer (existing projects are unchanged).
- `review-package` now emits fingerprint artifacts (commit list, diffstat, inventory, base/head SHA, and a `git diff -U10` rebuild command) instead of embedding the full diff body; init/archive templates and `docs/00-process/templates/archive-rules.md` add a three-month gate/evidence retention policy.
- Added `docs/external-samples/README.md` to register sample corpus purpose and retention rules.
- Validation: `node scripts/check-skill-mirror.mjs`, `node scripts/check-release-notes.mjs`, `npm test`, `npm run check`, and `npm run check:smoke`. These checks prove CLI, skill docs, and distribution contracts only, not target-project init or review workflow runtime acceptance.

### 0.3.21 (2026-08-11)
- Fullstack skill symmetry: `ae-backend` adds six language guidance files (Java, Go, Python, C, C++, C#), the workflow now selects guidance by repository stack, and other backend languages still fall back to existing repository conventions.
- Contracts and boundaries: `api-contract-checklist.md` expands with a Frontend-Backend Alignment section; `ae-web-app` and `ae-web-forge` route to the shared contract checklist; `ae-debug` adds Backend Failure Quick Map and Frontend-Backend Boundary Quick Map.
- `ae-sql` adds `sql-safety-checklist.md` (operation risk tiers and safety constraints), and the skill workflow mounts that checklist.
- Validation: `node scripts/check-skill-mirror.mjs`, `node scripts/check-skill-contract.mjs`, `node scripts/check-release-notes.mjs`, `node scripts/check-install-smoke.mjs`, and `npm test`. These checks prove skill docs, mirror, and distribution contracts only, not API, database, or deployment acceptance in any target project.

### 0.3.20 (2026-08-11)
- Structural refactor: the plugin's `scripts/ae-tools.mjs` (a ~2860-line monolith) is split into 15 command modules under `scripts/ae-tools/` (utils, yaml, git, evidence, graph, help, recovery, gate, tasks, review, swagger, claude, markitdown, static-server, init); the entry file keeps only command dispatch and global argument parsing, and the thin root wrapper `scripts/ae-tools.mjs` import path in target projects is unchanged.
- The trilingual init templates are externalized to UTF-8 files under `scripts/ae-tools/init-templates/{en,zh-CN}/*.md` with `{{placeholder}}` substitution; bilingual output is composed from the two languages, and CRLF is normalized at render time so checkout line endings cannot leak into generated files.
- Added the shared in-plugin module `scripts/artifact-check-utils.mjs`; `check-ae-artifacts.mjs` and `check-design-contract.mjs` now reuse readArg / isRepositoryRelativePath / toPosix / parseFrontmatter and related helpers instead of keeping duplicate copies.
- Added a module-dependency regression guard: `tests/ae-tools.test.mjs` statically builds the local-import graph of `scripts/ae-tools/*.mjs`, DFS-checks it for cycles, and asserts `utils.mjs` stays a zero-local-import foundation layer; introducing a circular import now fails `npm test` with the printed cycle chain.
- Validation: `node scripts/check-syntax.mjs`, before/after golden-output comparison of key commands (help/recovery/graph-build/graph-query/review-contract/evidence/gate/claude-delegate, differing only in timestamps and git fingerprints), byte-identical trilingual init output against the pre-split baseline (48 baseline files), `npm test` (112 tests), `npm run check`, `node scripts/check-install-smoke.mjs`, and `node scripts/check-global-install-smoke.mjs`. These checks prove the CLI behavior and install contract are unchanged after the split; they do not prove runtime acceptance in any target project.

### 0.3.19 (2026-08-11)
- Completed frontend stack coverage: `ae-web-app` adds `svelte-guidance.md` (Svelte 5 runes/SvelteKit: `$derived` first, `$effect` cleanup, keyed each blocks, load functions, `$lib/server` boundary) and `angular-guidance.md` (standalone/signals: async pipe or `takeUntilDestroyed` subscription hygiene, OnPush visibility, `@for` track, typed forms, `switchMap` race cancellation, SSR guards); the skill workflow now selects among React/Vue/Svelte/Angular guidance, with other stacks falling back to existing repository conventions.
- Frontend adaptation of non-frontend skills: the `ae-review` rule profiles add a "Frontend Components / Styles" lens (Vue/Svelte/Angular reactivity mistakes, list keys/track expressions, click handlers without keyboard equivalents, diff-weakened accessibility, style leakage, `innerHTML`-style sinks) with a framework-anchored suppression rule; the `ae-tdd` workflow adds frontend test-harness guidance (reuse the existing runner and component-testing library, assert user-visible behavior, jsdom does not prove real-browser behavior and routes to `ae-test-browser`).
- Evaluated and intentionally unchanged: the local-runtime smoke gate already covers UI surfaces; browser acceptance for plans stays owned by the `ae-lfg`/`ae-web-forge` pipeline instead of being duplicated inline.
- Validation: `node scripts/check-skill-mirror.mjs`, `node scripts/check-skill-contract.mjs`, `node scripts/check-skill-language-metadata.mjs`, `node scripts/check-release-notes.mjs`, `node scripts/check-install-smoke.mjs`, and `npm test`. These checks prove skill docs, mirror, and distribution contracts only, not runtime or browser acceptance in any target frontend project.

### 0.3.18 (2026-08-11)
- Strengthened the frontend-facing skill references: `ae-web-app` React guidance now covers structure conventions, common defect traps (derived state, effect discipline, list keys, async races, controlled inputs, measured memoization), Next.js/SSR boundaries, and user-facing states, plus a new parallel `vue-guidance.md` (Vue 3/Nuxt: reactivity loss, computed-first, `v-for` keys, one-way props flow, SSR boundaries); the skill workflow now selects the guidance matching the repository stack.
- `ae-frontend-design` quality checklist and design rules add an accessibility baseline (semantic structure, labeled controls, keyboard reachability with visible focus, contrast, alt text), responsive breakpoint verification, and async-loading layout stability; `ae-web-app` deployment readiness adds a frontend-performance non-regression item; `ae-debug` adds a frontend failure quick map (blank page, hydration, CORS/auth, cache, styles, environment differences); `ae-test-browser` minimum acceptance evidence adds keyboard operability of the primary control.
- Validation: `node scripts/check-skill-mirror.mjs`, `node scripts/check-skill-contract.mjs`, `node scripts/check-skill-language-metadata.mjs`, `node scripts/check-release-notes.mjs`, `node scripts/check-install-smoke.mjs`, and `npm test`. These checks prove skill docs, mirror, and distribution contracts only, not runtime, browser, or deployment acceptance in any target frontend project.

### 0.3.17 (2026-08-10)
- Hardened `ae-test-api` and the shared local-runtime smoke gate credential handoff: agents must create a non-empty UTF-8 (no BOM) fillable request-config template with method, path, fill steps, and `REPLACE_WITH_LOCAL_TOKEN`, and must not leave empty files or write non-ASCII configs through unsafe PowerShell redirection.
- Added the `request-config-template` reference as the canonical template shape; agents hand off only the absolute path and never read the user-populated token. Validation: `node --test --test-name-pattern "API bubble testing|local runtime smoke gate" tests/skill-scripts.test.mjs`, `node scripts/check-skill-mirror.mjs`, and `node scripts/check-release-notes.mjs`. These checks prove skill and distribution contracts only, not target-project authenticated API acceptance.

### 0.3.16 (2026-08-10)
- A `recovery-failed` operation cannot be purged until `recover --operation <id>` reaches `rolled-back`, preventing deletion of the only backup before recovery succeeds. Validation adds this recovery-lifecycle regression case.

### 0.3.15 (2026-08-10)
- On Windows, global apply invokes the Codex CLI through `cmd.exe`, explicitly registers the user marketplace with `codex plugin marketplace add $HOME --json`, then installs the plugin. Both CLI steps are journaled and installer-owned files roll back if either step fails.

### 0.3.14 (2026-08-10)

- Global apply now publishes `ai-agent-engine-codex` through the current user's personal marketplace and calls `codex plugin add ai-agent-engine-codex@personal --json`; it does not patch the Codex cache or client registry.
- The installer backs up legacy user-level AE skill copies rather than reactivating duplicate skills, and its confirmation digest now binds `--retire-modified`. Validation covers successful personal publication, retained marketplace entries, and installer-owned file rollback after a CLI-registration failure; real client visibility is verified separately with `codex plugin list`.

### 0.3.13 (2026-08-10)

- Global migration now uses an explicit manifest instead of deriving consumers from local paths or project names; project components are backed up and retired only after fingerprint verification by default.
- Added `--retire-modified`, a separate authorization in addition to apply operation ID and confirmation for full-backup retirement of modified or unknown AE components. A global runtime created by an installer journal can upgrade transactionally.

### 0.3.12 (2026-08-10)

- Added per-user global AE distribution with a deterministic dispatcher while keeping project docs, memory, graph, and archives in their original project roots.
- Validation uses `npm.cmd test`, `npm.cmd run check`, a global preview smoke, and an isolated apply fixture. These prove the local distribution contract only; they neither authorize nor prove an actual consumer apply.
- Verified `$HOME/.agents/skills` discovery and probe invocation in a fresh `codex-cli 0.146.1` session. An already-open Codex desktop task does not hot-reload its startup skill catalog.

### 0.3.11 (2026-08-06)

- Hardened `ae-claude-code` after installing OpenAI's `codex@openai-codex` Claude Code plugin: its default delegated child now emits JSON without session persistence, runs in `plan` mode with `Read,Grep,Glob` only, and disables slash commands.
- Documented the directional boundary: the official plugin lets an interactive Claude Code session invoke Codex through `/codex:*`; it does not let Codex control Claude Code. Claude-to-Codex transfer and review use the official plugin, while Codex-to-Claude delegation remains a separate read-only second-opinion lane.
- Distribution validation uses `npm.cmd test`, `npm.cmd run check`, `node scripts/check-install-smoke.mjs`, `node scripts/check-release-notes.mjs`, and `git diff --check`. These checks prove local skill and distribution contracts only; they do not prove a future Claude/Codex interactive run, authentication state, quota, or target-project acceptance.

### 0.3.10 (2026-08-05)

- Added `ae-test-api` for post-change backend API bubble testing. It selects endpoints, success/error paths, and conditional contract risks, while keeping static tests, runtime health, authenticated API smoke, browser acceptance, and deployment evidence distinct.
- Each completed verification writes one sanitized API Verification Record with field provenance, assertion summaries, and unverified boundaries. It excludes bodies, tokens, cookies, private command material, and concrete resource identifiers; long-term knowledge relations require an explicit user request.
- The skill reuses the existing local-runtime smoke gate as the sole owner of local-call safety. It adds no default HTTP client, generated scripts, lifecycle manager, MCP runtime, external runner, or automatic repair. Distribution validation uses `npm.cmd test`, `npm.cmd run check`, `node scripts/check-install-smoke.mjs`, `node scripts/check-release-notes.mjs`, `node scripts/check-ae-artifacts.mjs`, and `git diff --check`; these checks prove local skill and distribution contracts only, not target-project authenticated API, browser, or deployment acceptance.

### 0.3.9 (2026-08-04)

- Added `ae-reverse-engineering` for user-owned or explicitly authorized binary, mobile, forensic, compatibility, and local training artifacts. It requires authorization, provenance, a static baseline, and evidence boundaries; it excludes license bypass, credential theft, evasion, active exploitation, scanning, and unauthorized target interaction.
- The skill does not install tools, register MCP servers, change global configuration, or automatically retain experience. Missing tools or isolation are controlled recommendations that require explicit authorization, and the report template separates observed, inferred, and unverified conclusions.
- Distribution validation uses `npm.cmd test`, `npm.cmd run check`, `node scripts/check-install-smoke.mjs`, `node scripts/check-release-notes.mjs`, `node scripts/check-ae-artifacts.mjs`, and `git diff --check`. These checks prove local skill and distribution contracts only, not real-artifact, toolchain, authorized-environment, or future-model-adherence acceptance.

### 0.3.8 (2026-08-04)

- Added the declared `docs/08-ai-memory/00-registry.json` contract, path-safe validator, `ae-memory-query`, `ae-knowledge-map`, and `ae-knowledge-query`. Markdown memory remains canonical; commands return only registered metadata and evidence-backed declared relations.
- `ae-graph-build` and `ae-graph-query` now expose additive `limits` metadata while retaining the default 500-file scan and uncapped edge behavior. Edge truncation requires explicit `--edge-limit`.
- The installer now ships the memory-contract checker, and install smoke verifies that an absent registry produces a structured non-zero diagnostic without creating state. This adds no CodeGraph, MCP auto-registration, network request, database, or background service.

### 0.3.7 (2026-08-03)

- Retired `ae-computer-use-guard` and `ae-video-edit-computer`, including their active mirrors, language metadata, installation expectations, and Computer Use hook templates. The installer removes these stale skill directories from target projects; this change adds neither compatibility aliases nor a desktop or video runtime.
- `ae-test-browser` now requires reconnaissance before action, `networkidle` when applicable, and black-box treatment for helper scripts. `ae-review` now requires a behavior baseline, call-path evidence, and a local design reason before recommending `delete` or `shrink`.
- `ae-prd`, `ae-plan`, and `ae-review` templates now offer optional must-have, deviation, and verification-gap records. Existing requirement IDs connect delivery criteria, approved variance, and missing proof; the templates do not add automatic judging, background loops, hooks, or runtime registration.
- Image-prompt work retains prompt-first general capability without depending on the retired Computer Use configuration.
- Distribution versions are synchronized at `0.3.7`. The change passed `npm test`, `npm run check`, `node scripts/check-install-smoke.mjs`, and `git diff --check`. These checks establish local distribution and static contracts only, not browser, deployment, or future-model-adherence acceptance.
