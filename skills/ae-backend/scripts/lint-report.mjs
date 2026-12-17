import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

export const hash = value => createHash('sha256').update(value).digest('hex')

// Publish a complete, immutable build. Concurrent invocations may finish in either order.
export function cached(key, build, valid = () => true) {
  const root = join(homedir(), '.cache', 'design-lint')
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const target = join(root, hash(key))
  const ready = () => existsSync(join(target, '.ready')) && valid(target)
  if (ready()) return target
  if (existsSync(target)) {
    if (key.endsWith('/recovered')) throw Error('Damaged lint cache. Clear the affected cache entry before retrying.')
    return cached(`${key}/recovered`, build, valid)
  }
  const work = mkdtempSync(join(root, 'build-'))
  try {
    build(work)
    if (!valid(work)) throw Error('Incomplete analyzer build.')
    writeFileSync(join(work, '.ready'), hash(key))
    try {
      renameSync(work, target)
    } catch (error) {
      if (!ready()) throw error
    }
    return target
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

export function dependencies(assets) {
  const files = ['package.json', 'package-lock.json'].map(name => [name, readFileSync(join(assets, name))])
  const key = ['npm', process.version, process.platform, process.arch, ...files.map(([, bytes]) => hash(bytes))]
  const names = Object.keys(JSON.parse(files[0][1]).dependencies ?? JSON.parse(files[0][1]).devDependencies)
  return cached(key.join('/'), cwd => {
    for (const [name, bytes] of files) writeFileSync(join(cwd, name), bytes)
    const [command, ...args] = process.platform === 'win32' ? ['cmd.exe', '/d', '/c', 'npm.cmd'] : ['npm']
    const install = spawnSync(command, [...args, 'ci', '--ignore-scripts', '--no-audit', '--no-fund'],
      { cwd, timeout: 150000, windowsHide: true })
    if (install.status !== 0) throw Error('Could not prepare locked lint dependencies. Check npm and registry access.')
  }, dir => names.every(name => existsSync(join(dir, 'node_modules', name, 'package.json'))))
}

const high = /^(?:DB011|SQL0(?:01|05|06|07|11|12|1[3-6])|WRITE0(?:03|0[5-8]|10)|FE0(?:01|02|05|09|1[0-4])|TX|ASYNC|RES|PERF00[125])/
function priority(item) {
  if (item.level !== 'review') return item.level
  if (item.rule.startsWith('ARCH')) return 'architecture'
  return high.test(item.rule) ? 'high' : item.level
}
const categories = { DB001: 'PERF001', DB011: 'PERF001', DB009: 'PERF003', DB007: 'PERF006',
  FE001: 'PERF002', FE002: 'PERF005', FE003: 'PERF006', FE005: 'PERF003', FE006: 'PERF004', FE016: 'RES001' }

export function diagnostic(item) {
  const { shape, ...details } = item
  const identity = item.identity ?? hash(JSON.stringify([item.path, item.member, item.rule, shape]))
  return { priority: priority(item), confidence: item.level === 'error' ? 'high' : 'review',
    category: categories[item.rule] ?? (item.rule.startsWith('MEM') ? 'PERF004' : item.rule),
    dependencies: [], evidence: {}, recommendation: item.message, ...details, identity }
}

function worse(now, old) {
  if (now.level === 'error' && old.level !== 'error') return true
  const metrics = now.metrics ?? {}
  return Object.keys(metrics).some(key => metrics[key] > (old.metrics?.[key] ?? 0))
}

export function compare(current, previous) {
  const byKey = new Map()
  for (const item of previous) {
    if (!byKey.has(item.identity)) byKey.set(item.identity, [])
    byKey.get(item.identity).push(item)
  }
  for (const entries of byKey.values()) entries.reverse()
  const findings = current.map(item => {
    const prior = byKey.get(item.identity)?.pop()
    if (!prior) return { ...item, state: 'new' }
    return { ...item, state: worse(item, prior) ? 'worsened' : 'history' }
  })
  const resolved = [...byKey.values()].flat().filter(item => item.level !== 'blocked')
    .map(item => ({ ...item, state: 'resolved' }))
  return { findings, resolved }
}

function rank(item) {
  if (item.state === 'history') return 6
  return ['blocked', 'error', 'architecture', 'high', 'review', 'gap'].indexOf(item.priority)
}

export function summarize(mode, files, current, previous, reason, scope = () => true, diff = compare) {
  const { findings, resolved } = diff(current, previous ?? [])
  const active = findings.filter(scope)
  if (!previous) active.forEach(item => { item.state = 'current' })
  for (const item of previous ?? []) if (item.level === 'blocked') active.push({ ...item, state: 'baseline' })
  active.sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path) || a.line - b.line || a.rule.localeCompare(b.rule))
  const blocked = Boolean(reason) || active.some(item => item.level === 'blocked')
  const failed = active.some(item => item.level === 'error' && (mode === 'full' || ['new', 'worsened'].includes(item.state)))
  const gaps = active.filter(item => item.level === 'gap').length
  const status = previous || mode === 'full' ? 'verified' : 'report'
  return { status: blocked ? 'blocked' : failed ? 'failed' : status, files, mode, baseline: Boolean(previous),
    history: active.filter(item => item.state === 'history').length, findings: active,
    resolved: resolved.filter(scope), coverage: { complete: !blocked && !gaps, gaps }, reason }
}

const clean = value => String(value).replace(/[\u0000-\u001f\u007f]/g, ' ')
const md = value => clean(value).replace(/[\\`<>\[\]*_#|]/g, '\\$&')
function csv(value) {
  const safe = clean(value).replace(/^(?=\s*[=+@-])/, "'")
  return `"${safe.replaceAll('"', '""')}"`
}
function describe(item) {
  return `${clean(item.path)}:${item.line} ${item.rule} ${item.state}/${item.priority} ${clean(item.member)} ${clean(item.message)}`
}
function exportFiles(report, dir, summary, sql) {
  mkdirSync(dir, { recursive: true })
  const items = [...report.findings, ...report.resolved]
  const save = (file, content) => {
    const target = resolve(dir, file)
    const temp = mkdtempSync(join(dir, '.report-'))
    try {
      writeFileSync(join(temp, file), content + '\n', { mode: 0o600 })
      renameSync(join(temp, file), target)
    } finally {
      rmSync(temp, { recursive: true, force: true })
    }
  }
  const entry = i => `- ${md(describe(i))}\n  - ${md(JSON.stringify(i.evidence))}`
  save('report.md', [`# Design lint`, summary, md(report.reason ?? ''), ...items.map(entry)].join('\n\n'))
  const fields = ['path', 'line', 'member', 'rule', 'level', 'priority', 'state', 'message', 'recommendation', 'evidence']
  const row = item => fields.map(field => csv(field === 'evidence' ? JSON.stringify(item.evidence) : item[field])).join(',')
  save('findings.csv', [fields.join(','), ...items.map(row)].join('\r\n'))
  if (sql) save('sql-review.md', ['# SQL review', summary,
    'Verify representative bindings, access paths, rows read and lock duration in isolation.',
    ...items.filter(item => /^(SQL|DDL|WRITE|ARCH|DB011)/.test(item.rule)).map(entry)].join('\n\n'))
}

export function output(report, options, sql = false) {
  const coverage = report.coverage.complete ? 'complete' : 'incomplete'
  const summary = `Lint ${report.status}. Scanned ${report.files} file(s). Historical findings: ${report.history}. Coverage ${coverage}, gaps: ${report.coverage.gaps}.`
  if (options.reportDir) exportFiles(report, options.reportDir, summary, sql)
  if (options.json) console.log(JSON.stringify(report))
  else {
    console.log(summary)
    if (report.sqlComparison) {
      const compare = report.sqlComparison
      console.log(`SQL comparison (${compare.dialect}): ${compare.samples} samples, Java ${compare.javaParsed} parsed, Rust ${compare.rustParsed} parsed, ${compare.structuralDifferences} structural differences, ${compare.missingHighRisk} missing high-risk signals, ${compare.omitted} samples omitted.`)
    }
    if (report.reason) console.log(clean(report.reason))
    for (const item of report.findings.filter(i => i.state !== 'history')) console.log(describe(item))
  }
  return { verified: 0, report: 0, failed: 1, blocked: 2 }[report.status]
}

function failureReason(error) {
  return error.code ? `Unable to read or write lint inputs, dependencies or reports (${error.code}).` : error.message
}

export function blocked(error) {
  const reason = error instanceof SyntaxError ? 'Invalid JSON or unsupported parser syntax.' : failureReason(error)
  return output(summarize('report', 0, [], null, reason), { json: process.argv.includes('--json') })
}
