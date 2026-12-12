import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runGate } from '../skills/ae-backend/scripts/gate.mjs'

function fixture(t, mode = 'read-only') {
  const root = mkdtempSync(join(tmpdir(), 'delivery-gate-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const write = (name, data) => writeFileSync(join(root, name), data)
  write('input.txt', 'revision 1')
  const set = checks => write('manifest.json', JSON.stringify({ schemaVersion: 1, mode, inputs: ['input.txt'], checks }))
  const run = (options = {}) => runGate({ root, manifestPath: 'manifest.json', outputPath: 'out/gate-report.json', ...options })
  return { root, set, run, write }
}

test('all six skill copies implement the same gate contract without cross-skill imports', () => {
  const paths = ['backend', 'frontend', 'unit-test', 'integration-test', 'e2e-test', 'e2e-suite']
  for (const file of ['gate.mjs', 'node-reporter.mjs']) {
    const implementations = paths.map(skill => readFileSync(new URL('../skills/ae-' + skill + '/scripts/' + file, import.meta.url), 'utf8'))
    implementations.forEach(value => assert.equal(value, implementations[0]))
  }
})

test('lint reports keep the actual invocation, scope and missing prerequisite', t => {
  const { set, run } = fixture(t)
  const invocation = { command: process.execPath, args: ['--version'] }
  set([
    { id: 'tool', kind: 'command', required: true, lintScope: 'runtime', ...invocation },
    { id: 'analyzer', kind: 'blocked', required: true, lintScope: 'app.cs', detail: 'missing SDK' },
  ])
  const report = run()
  assert.equal(report.status, 'blocked')
  assert.deepEqual(report.checks[0].lint, { scope: 'runtime', cwd: '.', ...invocation })
  assert.deepEqual(report.checks[1].lint, { scope: 'app.cs', detail: 'missing SDK' })
})

test('Node check counts actual cases and fails on filtered or empty runs despite Node success', t => {
  const { set, run, write } = fixture(t)
  write('unit.test.mjs', "import test from 'node:test'; test('real case', () => {})\n")
  const check = { id: 'unit', required: true, kind: 'test', command: 'node', format: 'node' }
  set([{ ...check, args: ['--test', 'unit.test.mjs'] }])
  assert.deepEqual(run().checks[0].counts, { passed: 1, failed: 0, skipped: 0, collected: 1 })
  set([{ ...check, args: ['--test', '--test-name-pattern=absent', 'unit.test.mjs'] }])
  const filtered = run()
  assert.equal(filtered.status, 'failed')
  assert.equal(filtered.checks[0].reason, 'incomplete-tests')
  assert.equal(filtered.checks[0].counts.passed, 0)

  write('unit.test.mjs', '// No test cases\n')
  set([{ ...check, args: ['--test', 'unit.test.mjs'] }])
  const zero = run()
  assert.equal(zero.status, 'failed')
  assert.equal(zero.checks[0].counts.collected, 0)
})

test('skips, stale or inconsistent reports and blocked requirements cannot pass', t => {
  const { set, run, write, root } = fixture(t)
  const check = { id: 'unit', required: true, kind: 'test', command: process.execPath, format: 'junit', report: 'junit.xml',
    args: ['test-report.mjs', '{evidence}'] }
  write('test-report.mjs', [
    "import { writeFileSync } from 'node:fs'",
    "import { join } from 'node:path'",
    "writeFileSync(join(process.argv[2], 'junit.xml'), JSON.parse(process.env.FIXTURE_XML ?? 'null') ?? '<testsuite tests=\"3\"><testcase name=\"a\"/><testcase><failure/></testcase><testcase><skipped/>untested</testcase></testsuite>')",
  ].join('\n'))
  set([check, { id: 'db', required: true, kind: 'blocked' }])
  const first = run()
  assert.equal(first.status, 'failed')
  assert.deepEqual(first.checks[0].counts, { passed: 1, failed: 1, skipped: 1, collected: 3 })
  assert.equal(first.checks[1].status, 'blocked')
  const reportPath = join(root, first.checks[0].evidence, '..', 'junit.xml')
  assert.doesNotMatch(readFileSync(reportPath, 'utf8'), /untested/)
  write('test-report.mjs', "import { writeFileSync } from 'node:fs'; writeFileSync(process.argv[2]+'/junit.xml','<testsuite tests=\"3\"><testcase name=\"only\"/></testsuite>')")
  assert.equal(run().checks[0].status, 'blocked')
  write('test-report.mjs', "process.exitCode = 0")
  assert.equal(run().checks[0].reason, 'missing-test-evidence')
})

test('lint violations fail, unverifiable scope blocks and unrelated command exits keep their meaning', t => {
  const { set, run } = fixture(t)
  const command = { id: 'lint', kind: 'command', required: true, command: process.execPath, lintScope: 'src' }
  set([{ ...command, args: ['-e', 'process.exit(2)'] }])
  const blocked = run()
  assert.equal(blocked.status, 'blocked')
  assert.equal(blocked.checks[0].reason, 'lint-unverified')
  assert.equal(blocked.checks[0].lint.scope, 'src')
  assert.ok(blocked.checks[0].lint.detail)
  set([
    { ...command, args: ['-e', 'process.exit(1)'] },
    { ...command, id: 'build', lintScope: undefined, args: ['-e', 'process.exit(2)'] },
  ])
  const failed = run()
  assert.equal(failed.status, 'failed')
  assert.deepEqual(failed.checks.map(check => check.status), ['failed', 'failed'])
})

test('a third repair can verify a changed input without discarding previous failures', t => {
  const { set, run, write } = fixture(t, 'repair')
  set([{ id: 'check', required: true, kind: 'command', command: process.execPath, args: ['command.mjs'], category: 'source' }])
  write('command.mjs', 'process.exitCode = 1')
  const first = run()
  write('repairs.json', JSON.stringify([{ check: 'check', rootCause: 'bug', category: 'source' }]))
  const options = { previousPath: 'out/gate-report.json', repairsPath: 'repairs.json' }
  const second = run(options)
  assert.notEqual(second.runId, first.runId)
  assert.equal(second.repairHistory[0].round, 1)
  const third = run(options)
  assert.equal(third.repairHistory[1].round, 2)
  assert.equal(third.status, 'failed')
  write('input.txt', 'revision 2')
  write('command.mjs', 'process.exitCode = 0')
  const passed = run(options)
  assert.equal(passed.status, 'passed')
  assert.deepEqual(passed.repairHistory.map(item => item.round), [1, 2, 3])
  assert.equal(passed.previousRun, third.runId)
  assert.notEqual(passed.workspace.fingerprint, first.workspace.fingerprint)
  assert.throws(() => run(options), /Invalid repair record/)
})

test('repair records require authorized mode and one entry per unresolved root cause', t => {
  const repair = { check: 'check', rootCause: 'bug', category: 'source' }
  const options = { previousPath: 'out/gate-report.json', repairsPath: 'repairs.json' }
  for (const mode of ['read-only', 'repair']) {
    const { set, run, write } = fixture(t, mode)
    set([{ id: 'check', required: true, kind: 'blocked' }])
    run()
    write('repairs.json', JSON.stringify(mode === 'repair' ? [repair, repair] : [repair]))
    assert.throws(() => run(options), mode === 'repair' ? /Invalid repair record/ : /repair mode/)
  }
})
