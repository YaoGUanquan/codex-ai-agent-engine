import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const sources = ['environment', 'source', 'test-assets']
const formats = ['node', 'junit', 'playwright', 'vitest', 'counts']
const id = /^[a-z0-9][a-z0-9-]{0,63}$/
const hash = value => createHash('sha256').update(value).digest('hex')

function within(root, name) {
  if (typeof name !== 'string' || isAbsolute(name) || name.split(/[/\\]/).includes('..')) throw Error('Expected a relative work directory path')
  const path = resolve(root, name)
  let parent = path
  while (!existsSync(parent)) parent = dirname(parent)
  const rel = relative(root, realpathSync(parent))
  if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) throw Error('Path escapes work directory')
  return path
}

function read(path) {
  const info = lstatSync(path)
  if (!info.isFile() || info.size > 8 * 1024 * 1024) throw Error('Expected a bounded file')
  return readFileSync(path, 'utf8')
}

function execute(command, args, options) {
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(command)) {
    const tokens = [command, ...args]
    if (tokens.some(token => /["%!\r\n\x00]/.test(token))) return { error: { code: 'UNSUPPORTED_WINDOWS_ARGUMENT' } }
    const line = '"' + tokens.map(token => '"' + token + '"').join(' ') + '"'
    return spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/v:off', '/s', '/c', line], {
      ...options, windowsVerbatimArguments: true,
    })
  }
  return spawnSync(command, args, options)
}

function fingerprint(root, inputs) {
  const git = args => {
    const result = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 10_000, maxBuffer: 16 * 1024 * 1024, windowsHide: true })
    return result.status === 0 ? result.stdout : null
  }
  const head = git(['rev-parse', 'HEAD'])?.trim() ?? null
  const diff = head ? git(['diff', '--no-ext-diff', '--binary', 'HEAD', '--']) : null
  if (diff === null && !inputs.length) throw Error('Declare input files when a Git fingerprint is unavailable')
  const files = Object.fromEntries(inputs.map(name => [name, hash(read(within(root, name)))]))
  const version = { head, tracked: diff === null ? null : hash(diff), files }
  return { ...version, fingerprint: hash(JSON.stringify(version)) }
}

function validate(manifest) {
  if (manifest.schemaVersion !== 1 || !['read-only', 'repair'].includes(manifest.mode)
      || !Array.isArray(manifest.checks) || !Array.isArray(manifest.inputs ?? [])) throw Error('Invalid gate manifest')
  const ids = new Set()
  for (const check of manifest.checks) {
    if (!id.test(check.id) || ids.has(check.id) || typeof check.required !== 'boolean'
      || !['blocked', 'command', 'test'].includes(check.kind)
      || (check.kind !== 'blocked' && (!check.command || typeof check.command !== 'string'
        || !Array.isArray(check.args) || check.args.some(arg => typeof arg !== 'string')))
      || (check.kind === 'test' && (!formats.includes(check.format) || (check.format !== 'node' && typeof check.report !== 'string')))
      || (check.category && !sources.includes(check.category))
      || (check.timeoutMs != null && (!Number.isInteger(check.timeoutMs) || check.timeoutMs < 1 || check.timeoutMs > 600_000))) {
      throw Error('Invalid check entry')
    }
    if (check.lintScope !== undefined && (typeof check.lintScope !== 'string' || !check.lintScope.trim()
      || check.kind === 'test' || (check.kind === 'blocked' && (typeof check.detail !== 'string' || !check.detail.trim())))) {
      throw Error('Lint checks require a scope and blocked lint checks require a reason')
    }
    ids.add(check.id)
  }
}

function counts(format, value) {
  let passed, failed, skipped, total
  if (format === 'junit') {
    const suites = [...value.matchAll(/<testsuites?\b[^>]*>/g)]
    if (!suites.length) throw Error('Invalid JUnit report')
    passed = failed = skipped = 0
    for (const match of value.matchAll(/<testcase\b[^>]*?(?:\/>|>([\s\S]*?)<\/testcase\s*>)/g)) {
      if (/<(?:error|failure)\b/.test(match[1] ?? '')) failed++
      else if (/<skipped\b/.test(match[1] ?? '')) skipped++
      else passed++
    }
    const aggregates = suites.filter(item => item[0].startsWith('<testsuites'))
    const declared = (aggregates.length && /\btests="\d+"/.test(aggregates[0][0]) ? aggregates : suites.filter(item => item[0].startsWith('<testsuite ')))
      .map(item => /\btests="(\d+)"/.exec(item[0])?.[1])
    if (!declared.length || declared.some(n => n === undefined)) throw Error('JUnit is missing declared totals')
    total = declared.reduce((sum, n) => sum + Number(n), 0)
  } else {
    const data = JSON.parse(value)
    if (format === 'playwright') {
      if (data.errors?.length) throw Error('Playwright reported a runner error')
      const stats = data.stats ?? {}
      ;[passed, failed, skipped] = [stats.expected, stats.unexpected + stats.flaky, stats.skipped]
    } else if (format === 'vitest') {
      ;[passed, failed, skipped, total] = [data.numPassedTests, data.numFailedTests, data.numPendingTests + (data.numTodoTests ?? 0), data.numTotalTests]
    } else {
      ;({ passed, failed, skipped } = data)
    }
  }
  const collected = passed + failed + skipped
  if (![passed, failed, skipped, collected].every(n => Number.isSafeInteger(n) && n >= 0)
    || (total !== undefined && total !== collected)) throw Error('Invalid test counts')
  return { passed, failed, skipped, collected }
}

function runCheck(root, evidence, check) {
  const entry = { id: check.id, kind: check.kind, required: check.required, exitCode: null, counts: null }
  if (check.lintScope) {
    entry.lint = check.kind === 'blocked'
      ? { scope: check.lintScope, detail: check.detail }
      : { scope: check.lintScope, cwd: check.cwd ?? '.', command: check.command, args: check.args }
  }
  const finish = (status, reason, category = null) => ({ ...entry, status, reason, category })
  if (check.kind === 'blocked') return finish('blocked', 'prerequisite', check.category ?? 'environment')
  const cwd = within(root, check.cwd ?? '.')
  const dir = join(evidence, check.id)
  mkdirSync(dir)
  const reportFile = check.report ? within(dir, check.report) : null
  if (reportFile && resolve(reportFile) === join(dir, 'result.json')) throw Error('Reserved evidence name')
  const args = check.args.map(arg => arg.replaceAll('{evidence}', dir))
  let command = check.command
  if (check.kind === 'test' && check.format === 'node') {
    if (!/^(?:node|node\.exe)$/.test(command) || args[0] !== '--test'
      || args.some(arg => arg.startsWith('--test-reporter'))) throw Error('Node format requires node --test without a reporter option')
    const reporter = fileURLToPath(new URL('./node-reporter.mjs', import.meta.url))
    command = process.execPath
    args.splice(1, 0, '--test-reporter=' + pathToFileURL(reporter).href)
  }
  const env = { ...process.env, AE_GATE_EVIDENCE_DIR: dir }
  if (check.format === 'node') delete env.NODE_TEST_CONTEXT
  const child = execute(command, args, {
    cwd, env, encoding: 'utf8', windowsHide: true,
    timeout: check.timeoutMs ?? 120_000, maxBuffer: 4 * 1024 * 1024,
  })
  entry.exitCode = child.status ?? null
  entry.evidence = relative(root, join(dir, 'result.json')).split(sep).join('/')
  if (check.kind === 'test') {
    try {
      entry.counts = counts(check.format, check.format === 'node' ? child.stdout ?? '' : read(within(dir, check.report)))
    } catch {
      entry.counts = null
    }
  }
  let result
  if (child.error || child.signal) result = finish('blocked', child.error?.code === 'ETIMEDOUT' ? 'timeout' : 'runner-unavailable', 'environment')
  else if (check.lintScope && child.status === 2) {
    entry.lint.detail = 'Lint could not verify its scope; inspect tool, configuration, parser and file coverage.'
    result = finish('blocked', 'lint-unverified', 'environment')
  }
  else if (child.status !== 0 || entry.counts?.failed) result = finish('failed', 'runner-failed', check.category)
  else if (check.kind === 'test' && !entry.counts) result = finish('blocked', 'missing-test-evidence', 'test-assets')
  else if (entry.counts?.skipped || entry.counts?.collected === 0) result = finish('failed', 'incomplete-tests', 'test-assets')
  else result = finish('passed', 'verified')
  // Replace the runner report with counts because it may include credentials or fixture data.
  if (reportFile && existsSync(reportFile) && lstatSync(within(dir, check.report)).isFile()) {
    const sanitized = join(dir, randomUUID() + '.sanitized')
    writeFileSync(sanitized, JSON.stringify({ counts: entry.counts }), { flag: 'wx' })
    renameSync(sanitized, reportFile)
  }
  writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
  return result
}

export function runGate({ manifestPath, outputPath, previousPath, repairsPath, root = process.cwd() }) {
  root = realpathSync(root)
  const load = name => JSON.parse(read(within(root, name)))
  const manifest = load(manifestPath)
  validate(manifest)
  const output = within(root, outputPath)
  const manifestHash = hash(JSON.stringify(manifest))
  const previous = previousPath ? load(previousPath) : null
  const repairs = repairsPath ? load(repairsPath) : []
  const runId = randomUUID()
  if (previous && (previous.schemaVersion !== 1 || previous.manifestHash !== manifestHash || !Array.isArray(previous.checks)
    || !Array.isArray(previous.repairHistory))) throw Error('Previous run does not match the manifest')
  if (!Array.isArray(repairs) || (repairs.length && (!previous || manifest.mode !== 'repair'))) throw Error('Repair records require a prior run in repair mode')
  const repairHistory = [...(previous?.repairHistory ?? [])]
  const rounds = new Map()
  for (const item of repairHistory) rounds.set(item.rootCause, (rounds.get(item.rootCause) ?? 0) + 1)
  const unresolved = new Set(previous?.checks.filter(check => ['failed', 'blocked'].includes(check.status)).map(check => check.id))
  const roots = new Set()
  for (const repair of repairs) {
    if (typeof repair.rootCause !== 'string' || !id.test(repair.rootCause) || roots.has(repair.rootCause)
      || !sources.includes(repair.category) || !unresolved.has(repair.check)) throw Error('Invalid repair record')
    roots.add(repair.rootCause)
    const round = (rounds.get(repair.rootCause) ?? 0) + 1
    repairHistory.push({ check: repair.check, rootCause: repair.rootCause, category: repair.category, round, runId })
  }
  const before = fingerprint(root, manifest.inputs ?? [])
  const evidence = join(dirname(output), 'evidence', runId)
  mkdirSync(evidence, { recursive: true })
  const checks = manifest.checks.map(check => {
    try {
      return runCheck(root, evidence, check)
    } catch {
      return { id: check.id, kind: check.kind, required: check.required, status: 'blocked', reason: 'evidence-or-configuration', category: 'environment', exitCode: null, counts: null }
    }
  })
  const workspace = fingerprint(root, manifest.inputs ?? [])
  const required = checks.filter(check => check.required)
  const reason = !required.length ? 'no-required-checks'
    : before.fingerprint !== workspace.fingerprint ? 'workspace-changed'
      : required.some(check => check.status === 'failed') ? 'checks-failed'
        : required.some(check => check.status === 'blocked') ? 'checks-blocked' : 'verified'
  const status = reason === 'verified' ? 'passed' : reason === 'checks-failed' ? 'failed' : 'blocked'
  const report = { schemaVersion: 1, runId, manifestHash, mode: manifest.mode, status, reason, workspace, checks, previousRun: previous?.runId ?? null, repairHistory }
  const temp = output + '.' + runId
  writeFileSync(temp, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
  renameSync(temp, output)
  return report
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const [manifestPath, outputPath, previousPath, repairsPath, ...extra] = process.argv.slice(2)
    if (!manifestPath || !outputPath || extra.length) throw Error('Usage: node gate.mjs <manifest.json> <gate-report.json> [previous.json] [repairs.json]')
    const report = runGate({ manifestPath, outputPath, previousPath, repairsPath })
    console.log(JSON.stringify({ status: report.status, reason: report.reason, runId: report.runId }))
    process.exitCode = { passed: 0, failed: 1, blocked: 2 }[report.status]
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}
