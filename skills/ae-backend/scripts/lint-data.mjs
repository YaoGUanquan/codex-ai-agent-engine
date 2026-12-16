import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { inside, readInputs } from './lint-data-inputs.mjs'

const assets = fileURLToPath(new URL('../assets/lint/data-access/', import.meta.url))
const groups = new Set(['java-access', 'collections', 'sql-read', 'sql-write', 'migration'])
const usage = 'Usage: node lint-data.mjs [--base REV | --baseline FILE | --save-baseline FILE | --full] '
  + '[--source VERSION] [--context PATH] [--exclude PATH] [--only GROUP,...] [--skip RULE,...] [--json] <path...>'

function options(args) {
  const text = { type: 'string' }
  const paths = { type: 'string', multiple: true, default: [] }
  const flag = { type: 'boolean' }
  const { values, positionals, tokens } = parseArgs({
    args, allowPositionals: true, tokens: true, options: {
      base: text, baseline: text, 'save-baseline': text, source: text, only: text, skip: paths,
      context: paths, exclude: paths, full: flag, json: flag,
    },
  })
  const modes = tokens.filter(token => ['base', 'baseline', 'save-baseline', 'full'].includes(token.name))
  if (modes.length > 1 || !positionals.length || modes[0]?.value === '') throw Error(usage)
  const enabled = [...new Set(values.only?.split(',') ?? groups)].sort()
  const skip = [...new Set(values.skip.flatMap(list => list.split(',')))].sort()
  if (enabled.some(group => !groups.has(group))) throw Error(usage)
  if (skip.some(rule => !/^(?:DB|MEM|SQL|WRITE|DDL)0[0-9]{2}$/.test(rule))) throw Error('Invalid rule ID')
  if (values.source !== undefined && !/^[1-9][0-9]?$/.test(values.source)) throw Error('Invalid Java source version')
  return {
    paths: positionals, context: values.context, exclude: values.exclude, source: values.source ?? '',
    groups: enabled, skip, mode: modes[0]?.name ?? 'report', baseline: modes[0]?.value, json: values.json,
  }
}

function hash(content) {
  return createHash('sha256').update(content).digest('hex')
}

function fingerprints(inputs) {
  return Object.fromEntries([...inputs].map(([path, bytes]) => [path, hash(bytes)]))
}

function engineVersion() {
  const sources = join(assets, 'src', 'main', 'java')
  const files = [join(assets, 'pom.xml'), ...readdirSync(sources).sort().map(file => join(sources, file))]
  return hash(files.map(path => hash(readFileSync(path))).join(''))
}

function materialize(work, version, inputs) {
  const root = join(work, version)
  mkdirSync(root)
  for (const [path, bytes] of inputs) {
    const target = join(root, path)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, bytes, { flag: 'wx' })
  }
}

function runEngine(work, source) {
  const args = ['-B', '-ntp', '-q', '-f', 'pom.xml', 'compile', 'exec:exec']
  const env = { ...process.env, MAVEN_ARGS: '', MAVEN_SKIP_RC: 'true' }
  const opts = { cwd: work, env, timeout: 180_000, windowsHide: true, maxBuffer: 1024 * 1024, encoding: 'utf8' }
  writeFileSync(join(work, 'source-version'), source)
  const result = process.platform === 'win32'
    ? spawnSync('cmd.exe', ['/d', '/c', 'mvn.cmd', ...args], opts)
    : spawnSync('mvn', args, opts)
  if (result.error || result.status !== 0)
    throw Error(`Analyzer could not complete. Check the JDK 11+ toolchain, Maven, dependency access and source version ${source || '(JDK default)'}.`)
}

function groupOf(rule) {
  if (rule.startsWith('DB')) return 'java-access'
  if (rule.startsWith('MEM')) return 'collections'
  if (rule.startsWith('WRITE')) return 'sql-write'
  if (rule.startsWith('DDL')) return 'migration'
  return 'sql-read'
}

function findings(work, version, config) {
  return readFileSync(join(work, `${version}.findings`), 'utf8').split(/\r?\n/).filter(Boolean).map(line => {
    const [level, rule, path, row, member, identity, message, calls] = line.split('\t').map(field => Buffer.from(field, 'base64').toString('utf8'))
    return { level, rule, path, line: Number(row), member, identity, message, dependencies: calls.split('\0').filter(Boolean) }
  }).filter(item => ['blocked', 'gap'].includes(item.level)
    || config.groups.includes(groupOf(item.rule)) && !config.skip.includes(item.rule))
}

function scan(inputs, config) {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'data-access-lint-')))
  try {
    cpSync(assets, work, { recursive: true })
    materialize(work, 'current', inputs.current)
    if (inputs.previous) materialize(work, 'previous', inputs.previous)
    runEngine(work, config.source)
    return {
      current: findings(work, 'current', config),
      previous: inputs.previous ? findings(work, 'previous', config) : [],
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

function signature(item) {
  return `${item.level}:${item.identity}`
}

function compare(current, previous) {
  const history = new Map()
  for (const item of previous) {
    const key = signature(item)
    history.set(key, (history.get(key) ?? 0) + 1)
  }
  return current.map(item => {
    const key = signature(item)
    const count = history.get(key) ?? 0
    if (count) history.set(key, count - 1)
    return { ...item, state: count ? 'history' : 'new' }
  })
}

function snapshotHeader(inputs, config) {
  return {
    version: 1, engine: engineVersion(), root: inputs.root, source: config.source, groups: config.groups, skip: config.skip,
    primary: inputs.primary, auxiliary: inputs.auxiliary, excludes: inputs.excludes,
  }
}

function readSnapshot(path, expected) {
  let snapshot
  try {
    snapshot = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    throw Error('The saved baseline could not be read')
  }
  if (JSON.stringify(snapshot.header) !== JSON.stringify(expected) || !Array.isArray(snapshot.findings)
      || !snapshot.files || typeof snapshot.files !== 'object')
    throw Error('The saved baseline does not match the project, scope, rule groups or analyzer')
  const valid = snapshot.findings.every(item => item && /^[-\w]{43}$/.test(item.identity) && ['review', 'error', 'gap'].includes(item.level))
  if (!valid) throw Error('The saved baseline contains invalid findings')
  return snapshot
}

function isInScope(item, primary) {
  return inside(item.path, primary) || item.dependencies.some(path => inside(path, primary))
}

function statusFor(current, priorBlocked, missing, mode, hasBase) {
  if (current.some(item => item.level === 'blocked') || priorBlocked.length || missing.length) return 'blocked'
  if (current.some(item => item.level === 'error' && (mode === 'full' || item.state === 'new'))) return 'failed'
  return hasBase || mode === 'full' ? 'verified' : 'report'
}

function resultFor(inputs, config, inspected, saved, files) {
  const hasBase = Boolean(inputs.previous || saved)
  const previous = saved?.findings ?? inspected.previous
  const current = compare(inspected.current, previous).filter(item => isInScope(item, inputs.primary) || item.level === 'blocked')
  if (!hasBase) current.forEach(item => { item.state = 'current' })
  const observed = [...inputs.current.keys(), ...(inputs.previous?.keys() ?? []), ...Object.keys(saved?.files ?? {})]
  const missing = [...inputs.primary, ...inputs.auxiliary].filter(scope => !observed.some(path => inside(path, [scope])))
  const priorBlocked = previous.filter(item => item.level === 'blocked').map(item => ({ ...item, state: 'baseline' }))
  return {
    status: statusFor(current, priorBlocked, missing, config.mode, hasBase),
    mode: config.mode, baseline: hasBase, files: Object.keys(files).length,
    history: current.filter(item => item.state === 'history').length, findings: [...current, ...priorBlocked],
    reason: missing.length ? `No supported input in ${missing.map(path => JSON.stringify(path || '.')).join(', ')}.` : null,
  }
}

function output(report, json) {
  if (json) return console.log(JSON.stringify(report))
  console.log(`Data lint ${report.status}. Scanned ${report.files} file(s). Historical findings: ${report.history}.`)
  if (report.reason) console.log(report.reason)
  for (const item of report.findings) {
    if (item.state === 'history' && item.level !== 'blocked') continue
    const clean = value => value.replace(/[\u0000-\u001f\u007f]/g, ' ')
    console.log(`${clean(item.path)}:${item.line} ${item.rule} ${item.state}/${item.level} ${clean(item.member)} ${item.message}`)
  }
}

function main(config, cwd) {
  const inputs = readInputs(cwd, config.paths, config.context, config.exclude, config.mode === 'base' ? config.baseline : undefined)
  const files = fingerprints(inputs.current)
  const header = snapshotHeader(inputs, config)
  const saved = config.mode === 'baseline' ? readSnapshot(resolve(cwd, config.baseline), header) : null
  const inspected = scan(inputs, config)
  const report = resultFor(inputs, config, inspected, saved, files)
  if (config.mode === 'save-baseline' && report.status !== 'blocked')
    writeFileSync(resolve(cwd, config.baseline), JSON.stringify({ header, files, findings: inspected.current }) + '\n', { flag: 'wx' })
  output(report, config.json)
  return { verified: 0, report: 0, failed: 1, blocked: 2 }[report.status]
}

try {
  process.exitCode = main(options(process.argv.slice(2)), realpathSync.native(process.cwd()))
} catch (error) {
  const reason = error.code ? 'Input, temporary workspace or baseline could not be read or written.' : error.message
  output({ status: 'blocked', files: 0, history: 0, findings: [], reason }, process.argv.includes('--json'))
  process.exitCode = 2
}
