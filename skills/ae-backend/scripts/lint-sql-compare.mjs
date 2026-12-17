import { EngineError, rustEngine, rustRequest } from './lint-engine.mjs'

const dialects = ['generic', 'mysql', 'postgresql', 'sqlserver', 'sqlite']
const counts = () => ({ samples: 0, javaParsed: 0, rustParsed: 0, javaOnly: 0, rustOnly: 0,
  bothFailed: 0, structuralDifferences: 0, positionDifferences: 0, missingHighRisk: 0, extraHighRisk: 0, omitted: 0, javaParseMs: 0, rustParseMs: 0,
  wallMs: 0, differences: [], omittedDifferences: 0 })

function writeSignals(facts, path, dynamic, optional) {
  const migration = /(?:^|\/)(?:migrations?|flyway|liquibase|backfill)(?:\/|$)/i.test(path)
  return facts.map(fact => {
    const [kind, unbounded, limit, single] = fact.split(':')
    if (kind !== 'update' && kind !== 'delete') return ''
    if (unbounded === 'true' && limit === 'false' && single === 'true') {
      if (dynamic) return 'WRITE003'
      if (migration) return 'DDL007'
      return kind === 'update' ? 'WRITE001' : 'WRITE002'
    }
    return optional ? 'WRITE003' : migration ? 'DDL007' : ''
  })
}

function decode(line) {
  const fields = line.split('\t').map(value => Buffer.from(value, 'base64').toString('utf8'))
  const [path, row, sql, tree, nanos, dynamic, optional, lines] = fields
  return { path, line: Number(row), sql: Buffer.from(sql), java: tree === 'failed' ? null : (tree ? tree.split(';') : []),
    nanos: Number(nanos), dynamic: dynamic === 'true', optional: optional === 'true', javaLines: lines ? lines.split(',').map(Number) : [] }
}

function difference(results, java, rust, javaLines, rustLines) {
  let reason
  if (!rust) { results.javaOnly++; reason = 'rust-parser-rejected' }
  else if (!java) { results.rustOnly++; reason = 'java-parser-rejected' }
  else if (JSON.stringify(java) !== JSON.stringify(rust)) { results.structuralDifferences++; reason = 'statement-structure' }
  const compareLines = javaLines.length > 0 && rustLines?.length === javaLines.length
  if (compareLines && rustLines.some((row, index) => row && row !== javaLines[index])) {
    results.positionDifferences++
    reason ??= 'statement-position'
  }
  return { reason, positions: compareLines ? { javaLines, rustLines } : {} }
}

function check(results, sample, result, snapshot) {
  const { java, path, line, dynamic, optional } = sample
  const { facts: rust, nanos, lines: rustLines } = result
  results.samples++
  results.javaParseMs += sample.nanos / 1e6
  results.rustParseMs += nanos / 1e6
  if (java) results.javaParsed++
  if (rust) results.rustParsed++
  if (!java && !rust) { results.bothFailed++; return }
  const javaSignals = writeSignals(java ?? [], path, dynamic, optional)
  const rustSignals = writeSignals(rust ?? [], path, dynamic, optional)
  const missing = javaSignals.filter((rule, index) => /^WRITE00[12]$/.test(rule) && rule !== rustSignals[index])
  const extra = rustSignals.filter((rule, index) => /^WRITE00[12]$/.test(rule) && rule !== javaSignals[index])
  results.missingHighRisk += missing.length
  results.extraHighRisk += extra.length
  const { reason, positions } = difference(results, java, rust, sample.javaLines, rustLines)
  if (!reason) return
  if (results.differences.length >= 100) { results.omittedDifferences++; return }
  results.differences.push({ snapshot, path, line, reason, java, rust, javaSignals, rustSignals, ...positions })
}

export function createSqlComparison(dialect = 'generic') {
  if (!dialects.includes(dialect)) throw Error('Expected SQL dialect generic, mysql, postgresql, sqlserver or sqlite.')
  const engine = rustEngine('sql-compare')
  const results = counts()
  return {
    accept(data, snapshot) {
      const [omitted, ...lines] = data.split(/\r?\n/).filter(Boolean)
      results.omitted += Number(omitted)
      const samples = lines.map(decode)
      if (!samples.length) return
      const buffers = samples.map(sample => sample.sql)
      const start = performance.now()
      const parsed = rustRequest(engine, { op: 'sql-compare', dialect, lengths: buffers.map(sql => sql.length) }, buffers)
      results.wallMs += performance.now() - start
      if (!Array.isArray(parsed) || parsed.length !== samples.length || parsed.some(item =>
        !Number.isFinite(item?.nanos) || !(item.facts === null || (Array.isArray(item.facts) && item.facts.every(fact => typeof fact === 'string'))))) {
        throw new EngineError('Invalid Rust SQL comparison response.')
      }
      samples.forEach((sample, index) => check(results, sample, parsed[index], snapshot))
    },
    report() { return { dialect, ...results } },
  }
}
