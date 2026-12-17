import { hash } from './lint-report.mjs'

const messages = {
  SQL002: 'Check projection width, especially full rows, text and JSON.',
  SQL003: 'Check whether a computed predicate prevents an index lookup.',
  SQL004: 'Leading wildcard search may require a scan.',
  SQL005: 'Check stable ordering and page depth.',
  SQL006: 'Bound expanded predicates and verify parameter counts.',
  SQL008: 'Check correlated or repeated subqueries and aggregates.',
  SQL009: 'Measure rows before grouping, union, distinct or ranking.',
  SQL010: 'Compare the filters of the page and count queries.',
  SQL013: 'Measure regex evaluation on representative rows.',
  SQL014: 'Check disjunctive join predicates and converted join keys.',
  SQL015: 'Check intermediate rows across joins, CTEs and repeated computation.',
  SQL016: 'Check how many rows are ranked or aggregated before pagination.',
  ARCH001: 'Compare access paths, shared computation and a maintained read model.',
  WRITE006: 'Check parameter limits for CASE updates.',
  WRITE007: 'Verify affected rows before a broad or logical write.',
  WRITE009: 'Check partial failures and version protection for batch writes.',
  DDL001: 'Verify primary, unique and idempotency keys.',
  DDL002: 'Check redundant index prefixes.', DDL003: 'Compare leading index columns with actual predicates.',
  DDL004: 'Check index width and write amplification.', DDL005: 'Check type, length and collation of related keys.',
  DDL008: 'Verify duplicate preflight on the same table and columns.',
  DDL009: 'Check counts, stop conditions and post-migration readback.',
  DDL010: 'Check destructive changes, dependencies and recovery boundaries.',
}

function mask(text) {
  // Mask dialect strings even on the parser fallback path.
  text = text.replace(/\$(\w*)\$[\s\S]*?\$\1\$/g, '?')
  return text.replace(/\/\*[\s\S]*?\*\/|--[^\r\n]*|'(?:''|\\.|[^'\\])*'|"(?:""|\\.|[^"\\])*"|`(?:``|[^`])*`|\b\d+(?:\.\d+)?\b/g,
    token => /^(?:--|\/\*)/.test(token) ? ' ' : /^['"]%/.test(token) ? '?prefix' : '?')
    .replace(/['"`][\s\S]*$/, '?').replace(/\s+/g, ' ').trim().toLowerCase()
}
const count = (sql, pattern) => [...sql.matchAll(pattern)].length
const grouping = /\b(?:distinct|group by|union|over\s*\()/
const regex = /\b(?:regexp|rlike|regexp_like)\b/
const computed = /\b(?:cast|convert|concat|date|year|lower|upper|trim|coalesce|substr|ifnull|round)\s*\(/
function joinRisk(sql) {
  return sql.split(/\bjoin\b/).slice(1).some(part => {
    const on = part.split(/\bon\b/)[1]?.split(/\b(?:where|group by|order by|limit)\b/)[0] ?? ''
    return /\b(?:cast|concat|convert)\s*\(\s*[a-z_]|\w+\.\w+ collate\b/.test(on) || /\bor\b/.test(on) && new Set(on.match(/\b\w+\.\w+\b/g)).size >= 3
  })
}
function repeatedWork(sql) {
  const expressions = sql.match(/\b(?:count|sum|avg|max|min)\s*\([^()]*\)/g) ?? []
  if (new Set(expressions).size < expressions.length) return true
  const nested = sql.match(/\(\s*select\b[^()]+\)/g) ?? []
  if (new Set(nested).size < nested.length) return true
  return /\b(?:exists|in|where|and|or|select)\s*\(\s*select\b/.test(sql) || /[=,]\s*\(\s*select\b/.test(sql)
}
function topLevelLimit(sql) {
  let depth = 0
  for (const [token] of sql.matchAll(/\(|\)|\b(?:limit|offset|fetch first)\b/g)) {
    if (token === '(') depth++
    else if (token === ')') depth--
    else if (!depth) return true
  }
  return false
}
function queryRisks(sql, limits, page) {
  const joins = count(sql, /\bjoin\b/g)
  const ctes = count(sql, /\bas\s*\(\s*select\b/g)
  const complex = joins >= limits.joinCount || ctes >= limits.cteCount
  const repeated = repeatedWork(sql)
  const aggregate = grouping.test(sql)
  const paged = (aggregate || repeated) && (page || topLevelLimit(sql))
  const flags = { regex: regex.test(sql), joinKeys: joinRisk(sql), complex, repeated, aggregate, paged }
  const risks = Object.keys(flags).filter(key => flags[key])
  return { risks, joins, ctes, ...flags }
}
function selectChecks(sql, limits, info, send) {
  const predicate = sql.split(/\bwhere\b/).slice(1).map(part => part.split(/\b(?:group by|order by|limit)\b/)[0]).join(' ')
  if (/\bselect (?:distinct )?(?:\w+\.)?\*|\b(?:body|content|payload|json)\b[^;]*? from\b/.test(sql)) send('SQL002')
  if (computed.test(predicate.replace(/\b(?:cast|convert)\s*\(\s*\?/g, '?')) || /\w+\s*[+*/-]\s*\?/.test(predicate)) send('SQL003')
  if (/\blike \?prefix/.test(sql)) send('SQL004')
  if (/\blimit\b/.test(sql) && !/\border by\b/.test(sql)) send('SQL005')
  if (count(sql, /\bor\b/g) >= 3 || [...sql.matchAll(/\bin\s*\(([^()]*)\)/g)].some(m => m[1].split(',').length >= limits.listItems)) send('SQL006')
  combined(info, send)
}
function combined(info, send) {
  if (info.repeated) send('SQL008')
  if (info.aggregate) send('SQL009')
  if (info.regex) send('SQL013')
  if (info.joinKeys) send('SQL014')
  if (info.complex && (info.aggregate || info.repeated)) send('SQL015')
  if (info.paged) send('SQL016')
}
function migrationChecks(sql, limits, index, send) {
  const table = sql.match(/\b(?:create table (?:if not exists )?|alter table |on |update |from )([\w.]+)/)?.[1]
  if (/^create table /.test(sql) && !/\bprimary key\b/.test(sql)) send('DDL001')
  if (/\b(?:drop (?:table|column|index)|truncate|rename (?:table|column))\b/.test(sql)) send('DDL010')
  if (/^(?:update|delete|truncate|drop table)\b/.test(sql) && !index.counts.has(table)) send('DDL009')
  if (/foreign key|references /.test(sql)) send('DDL005')
  checkIndexes(sql, table, limits, index, send)
}
function checkIndexes(sql, table, limits, index, send) {
  const keys = index.keys.get(table) ?? []
  const pattern = /\b(?:create (?:unique )?index \w+ on [\w.]+|(?:unique )?(?:index|key)(?: \w+)?)\s*\(([^()]+)\)/g
  for (const match of sql.matchAll(pattern)) {
    const cols = match[1].replaceAll(' ', '')
    if (keys.some(key => `${key},`.startsWith(`${cols},`) || `${cols},`.startsWith(`${key},`))) send('DDL002')
    keys.push(cols)
    if (cols.includes(',')) send('DDL003')
    if (cols.split(',').length >= limits.indexColumns || keys.length >= limits.indexCount) send('DDL004')
    if (match[0].includes('unique') && !index.preflight.has(`${table}:${cols}`)) send('DDL008')
  }
  index.keys.set(table, keys)
}
function writes(sql, limits, send, input) {
  if (!/^(update|delete|insert)\b/.test(sql)) return
  if (/\bcase\b/.test(sql) && (input.includes('?') || count(sql, /\bwhen\b/g) * 2 >= limits.binds)) send('WRITE006')
  if (/^(update|delete)/.test(sql) && (!/\bwhere\b/.test(sql) || /\b(?:deleted|between|like|in\s*\()/.test(sql))) send('WRITE007')
  if (/\bcase\b|\)\s*,\s*\(/.test(sql) && !/\bversion\b/.test(sql)) send('WRITE009')
}
function remember(index, event) {
  if (event.rule === 'CALL') {
    const calls = index.calls.get(event.message) ?? []
    calls.push(event)
    index.calls.set(event.message, calls)
  }
  if (event.rule === 'FRAGMENT') index.complex.add(event.member)
  if (event.rule === 'MAPPER') {
    index.mappers.set(event.member, event)
    for (const fragment of event.message.split('\0').filter(Boolean)) {
      const uses = index.fragments.get(fragment) ?? new Set()
      index.fragments.set(fragment, uses.add(event.member))
    }
  }
  if (event.rule !== 'TEMPLATE') return
  event.sql = mask(event.message)
  const check = event.sql.match(/\bcount\s*\(.*?\) from ([\w.]+)(?: group by ([\w., ]+?) having count\s*\()?/)
  if (check) index.counts.add(check[1])
  if (check?.[2]) index.preflight.add(`${check[1]}:${check[2].replaceAll(' ', '')}`)
  if (/^select\b/.test(event.sql)) index.filters.set(event.member, event.sql.split(' where ')[1]?.split(/ order by | limit /)[0] ?? '')
}
function readModel(event, rules, append) {
  const mapping = rules.find(rule => rule.old === event.message)
  if (!mapping) return
  const caller = event.member.split('(')[0]
  if ([mapping.recommended, ...mapping.fallback ?? [], ...mapping.reconcile ?? []].some(name => name === caller || name.endsWith(`.${caller}`))) return
  const guard = event.extra.split(' ')
  if (guard.includes(`callback:${mapping.recommended}`)) return
  if (mapping.guards?.some(name => guard.includes(name))) return
  const { extra, ...details } = event
  append({ ...details, level: 'review', rule: 'ARCH002', message: `Verify direct read. Prefer ${mapping.recommended}.`,
    evidence: { caller, old: mapping.old, recommended: mapping.recommended } })
}
function evaluate(event, index, limits, append) {
  const { member, sql, path, dependencies, line } = event
  const mapper = index.mappers.get(member)
  const callers = index.calls.get(member) ?? []
  const related = mapper?.message.split('\0').filter(key => index.complex.has(key)).map(key => index.fragments.get(key)?.size ?? 0) ?? []
  const consumers = Math.max(new Set(callers.map(c => `${c.path}:${c.member}`)).size, ...related)
  const info = queryRisks(sql, limits, mapper?.extra.startsWith('page|'))
  const { joins, ctes, risks } = info
  const metrics = { joins, ctes, consumers, risks: risks.length }
  const evidence = { template: sql.slice(0, 3000), conditions: mapper ? mask(mapper.extra.substring(mapper.extra.indexOf('|') + 1)) : undefined,
    callers: callers.map(c => `${c.path}:${c.line} ${c.member}`), risks, joins, ctes, consumers }
  const send = rule => append({ level: 'review', rule, member, path, dependencies, line, metrics, evidence,
    identity: hash([path, member, rule, member === 'SQL script' ? sql : ''].join('\0')), message: messages[rule] })
  if (/^(?:select|with|\(select)\b/.test(sql)) {
    selectChecks(sql, limits, info, send)
    architecture(index, member, info, limits, consumers, send)
  }
  writes(sql, limits, send, event.message)
  if (/\b(migrations?|flyway|liquibase|backfill)\b/i.test(path)) migrationChecks(sql, limits, index, send)
}
function architecture(index, member, info, limits, consumers, send) {
  const { risks } = info
  const count = index.filters.get(`${member}Count`)
  if (count !== undefined && count !== index.filters.get(member)) send('SQL010')
  const costly = info.regex || info.joinKeys || info.complex || info.repeated
  if (costly && risks.length >= limits.architectureRiskKinds || risks.length >= 2 && consumers >= limits.sharedRiskConsumers) send('ARCH001')
}
function finding(event) {
  const { extra, ...item } = event
  if (item.rule === 'SQL005' && extra === 'bounded') return { ...item, priority: 'review' }
  if (item.rule !== 'DB011') return item
  const [chain, line, depth, source] = extra.split('|')
  return { ...item, metrics: { loopDepth: Number(depth) }, evidence: { source, callChain: chain.split('>'), targetLine: Number(line), loopDepth: Number(depth) } }
}
export function analyzeSql(events, limits) {
  const index = { complex: new Set(), mappers: new Map(), calls: new Map(), fragments: new Map(), keys: new Map(), counts: new Set(), preflight: new Set(), filters: new Map() }
  events.forEach(e => remember(index, e))
  const results = new Map()
  function append(item) {
    const key = [item.rule, item.path, item.line, item.member, item.member === 'SQL script' || item.path.endsWith('.java') ? item.identity : ''].join('\0')
    const prior = results.get(key)
    if (!prior || (prior.metrics?.risks ?? -1) < (item.metrics?.risks ?? -1)) results.set(key, item)
  }
  for (const event of events) {
    if (event.level !== 'internal') append(finding(event))
    if (event.rule === 'TEMPLATE') evaluate(event, index, limits, append)
    if (event.rule === 'CALL') readModel(event, limits.readModels, append)
  }
  return [...results.values()]
}
