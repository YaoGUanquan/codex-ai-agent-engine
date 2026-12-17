import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { blocked, cached, hash } from './lint-report.mjs'
import { runDesign } from './lint-run.mjs'
import { createSqlComparison } from './lint-sql-compare.mjs'
import { analyzeSql } from './lint-sql.mjs'

const assets = fileURLToPath(new URL('../assets/lint/data-access/', import.meta.url))
const groups = { DB: 'java-access', MEM: 'collections', WRITE: 'sql-write', DDL: 'migration', SQL: 'sql-read', ARCH: 'architecture' }
const counts = { DB: 11, MEM: 4, SQL: 16, WRITE: 10, DDL: 10, ARCH: 2 }
const limits = { offset: 10000, listItems: 1000, binds: 16000, indexColumns: 6, indexCount: 8,
  joinCount: 4, cteCount: 3, architectureRiskKinds: 3, sharedRiskConsumers: 2, maxSqlSamples: 32 }
const group = rule => groups[rule.replace(/\d+$/, '')]
const method = /^[\w$]+(?:\.[\w$]+)+$/
function validateAccess(entry) {
  if (!method.test(entry.old) || !method.test(entry.recommended)) throw Error('Specify qualified old and recommended methods.')
  for (const key of ['fallback', 'guards', 'reconcile']) {
    const names = entry[key] ?? []
    if (!Array.isArray(names) || names.some(name => !/^!?[\w$.]+$/.test(name))) throw Error('Invalid read model exception.')
  }
}
function validate(options) {
  if (options.source && !/^\d+$/.test(options.source)) throw Error('Invalid Java source version')
  for (const id of [...options.only, ...options.skip]) {
    const parts = /^([A-Z]+)(\d{3})$/.exec(id)
    if (Object.values(groups).includes(id) && !options.skip.includes(id)) continue
    if (!parts || !(Number(parts[2]) > 0 && Number(parts[2]) <= counts[parts[1]])) throw Error('Invalid rule or group')
  }
  return thresholds(options.config)
}
function thresholds(config) {
  const { readModels = [], ...values } = config
  if (!Array.isArray(readModels)) throw Error('Expected readModels list')
  readModels.forEach(validateAccess)
  for (const [key, value] of Object.entries(values)) {
    if (!Object.hasOwn(limits, key) || !Number.isSafeInteger(value) || value < 1 || (key === 'maxSqlSamples' && value > 32))
      throw Error(`Invalid SQL threshold: ${key}`)
  }
  return { ...limits, ...values, readModels }
}
function compile(version) {
  return cached(version, cwd => {
    cpSync(join(assets, 'pom.xml'), join(cwd, 'pom.xml'))
    cpSync(join(assets, 'src'), join(cwd, 'src'), { recursive: true })
    const [cmd, ...prefix] = process.platform === 'win32' ? ['cmd.exe', '/d', '/c', 'mvn.cmd'] : ['mvn']
    const result = spawnSync(cmd, [...prefix, '-B', '-ntp', '-q', '-f', 'pom.xml', 'compile', 'exec:exec'], {
      cwd, timeout: 180000, windowsHide: true, env: { ...process.env, MAVEN_ARGS: '', MAVEN_SKIP_RC: 'true' },
    })
    if (result.status !== 0) throw Error('Analyzer build failed. Check JDK 11+, Maven and the pinned dependencies.')
  }, dir => existsSync(join(dir, 'target/classes/DataLint.class')) && existsSync(join(dir, 'parser-path')) &&
    existsSync(readFileSync(join(dir, 'parser-path'), 'utf8')))
}
function execute(cwd, files, config, classpath, source, comparison, label) {
  for (const [path, bytes] of files) {
    const target = join(cwd, 'current', path)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, bytes, { flag: 'wx' })
  }
  writeFileSync(join(cwd, 'source-version'), source ?? '')
  const result = spawnSync('java', ['-Xmx512m', `-DcompareSql=${Boolean(comparison)}`, `-Dsamples=${config.maxSqlSamples}`, `-Doffset=${config.offset}`, '-cp', classpath, 'DataLint'],
    { cwd, timeout: 180000, windowsHide: true })
  if (result.status !== 0) throw Error('Analyzer could not complete. Verify Java source level, dependencies and memory limits.')
  if (comparison) comparison.accept(readFileSync(join(cwd, 'current.sql-samples'), 'utf8'), label)
  const data = readFileSync(join(cwd, 'current.findings'), 'utf8')
  return data.split(/\r?\n/).filter(Boolean).map(line => {
    const [level, rule, path, row, member, identity, message, calls, extra = ''] = line.split('\t').map(field => Buffer.from(field, 'base64').toString('utf8'))
    const dependencies = calls.split('\0').filter(Boolean)
    return { level, rule, path, line: Number(row), member, identity, message, dependencies, extra }
  })
}
function prepare(options) {
  const config = validate(options)
  const comparison = options['sql-engine'] === 'compare' ? createSqlComparison(options['sql-dialect']) : null
  const src = join(assets, 'src/main/java')
  const sources = [join(assets, 'pom.xml'), ...readdirSync(src).sort().map(file => join(src, file))]
  const java = spawnSync('java', ['-version'], { windowsHide: true, encoding: 'utf8' })
  if (java.status !== 0) throw Error('Java unavailable')
  const version = hash(java.stderr + sources.map(path => hash(readFileSync(path))).join(''))
  const engine = compile(version)
  const classpath = [join(engine, 'target/classes'), readFileSync(join(engine, 'parser-path'), 'utf8')].join(delimiter)
  function scan(files, label) {
    if (!files.size) return []
    const cwd = mkdtempSync(join(tmpdir(), 'data-access-lint-'))
    try {
      return analyzeSql(execute(cwd, files, config, classpath, options.source, comparison, label), config)
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  }
  return { version, group, scan, sqlComparison: () => comparison.report() }
}
try {
  process.exitCode = await runDesign(process.argv.slice(2), { sql: true, prepare })
} catch (error) {
  process.exitCode = blocked(error)
}
