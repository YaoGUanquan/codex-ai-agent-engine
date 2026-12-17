# Three engineering loops

只在用户要求三轮 Loop、完整迭代或深度验收时使用。每轮先发现问题，在授权范围内修复，再验证结果。只读或仅检查任务跳过修改。使用[交付检查](delivery-gate.md)时沿用验收清单和根因标识，每次调用门禁只执行一轮。

提供原始任务、授权、基线、验收标准和前轮交接。可在会话内交接，报告仅保存到允许的位置。记录当前代码指纹、命令、范围、退出码和证据。禁止拼接不同状态下的通过结果。同一根因连续两次无进展时停止重试并继续独立项。最多三轮。

## Round 1 — Complete implementation

```text
Use the original task, approved plan, authorized scope, current workspace
and project instructions. Preserve existing user edits. Freeze the baseline
and derive a checklist with an observable acceptance test per requirement.

Inspect actual behavior and reproduce gaps. Implement every authorized
stage in dependency order. Update affected contracts and consumers.
Trace actions through requests, state changes and rendering. Preserve user input, error states, focus, accessibility and API contracts.

Run project checks and supplement only missing rules on affected files.
Verify positive, negative and boundary cases. Distinguish confirmed
violations from review items and missing coverage. Respect exclusions.
In read-only mode, only inspect and report within the requested scope.

Stop once every item has evidence or a concrete blocker. Hand off the
checklist, changes, workspace fingerprint, actual commands, results,
coverage gaps and the highest-risk assumptions for Round 2. Report in
Simplified Chinese unless the user requests another language.
```

## Round 2 — Adversarial review and correction

```text
Use the original requirements, current diff, permitted actions and Round 1
handoff. Derive expected behavior independently. Challenge earlier claims.
Test reordered responses, duplicate submissions, loading ownership, unmount cleanup, narrow layouts and valid zero or false values. Exercise the actual interface when available.

Look for false positives, missed defects, conflicting settings, resource
leaks, stale baselines, accidental writes and unverified tool coverage.
For each failure record a stable root-cause ID, trigger, expected and
observed behavior. Reproduce before repairing. Fix only confirmed problems
within scope. In read-only mode, report findings without changing files.
Verify both the failure and a valid counterexample, then rerun affected checks.
Never weaken tests, suppress diagnostics or expand permissions to pass.

After two attempts without progress on one cause, stop retrying it and
continue independent work. Hand off corrected and outstanding cases,
measurements, evidence, fingerprint and a final acceptance checklist.
Report in Simplified Chinese unless the user requests another language.
```

## Round 3 — Independent final acceptance

```text
Start from the original task and acceptance criteria. Reconstruct the
checklist before consulting earlier results. Inspect the entire task diff
and verify the final candidate from the user's interface. Check installation,
upgrade, failure paths and compatibility when applicable.
Trace actions through requests, state changes and rendering. Preserve user input, error states, focus, accessibility and API contracts.

Independently reproduce remaining defects. Apply only authorized focused
repairs, then rerun every required acceptance check on the final state.
Keep read-only tasks read-only. Do not combine passing evidence from
different workspace states. Do not infer success from an earlier summary.

Return PASS only with current evidence for all required criteria. Return
FAIL for a confirmed unmet requirement. Return BLOCKED when a prerequisite
prevents a required conclusion. List failures and blockers separately.
Include observed commands, coverage, evidence, risks and fingerprint.
Report in Simplified Chinese unless otherwise requested. Stop after this
round. Do not publish, commit or deploy without explicit authorization.
```
