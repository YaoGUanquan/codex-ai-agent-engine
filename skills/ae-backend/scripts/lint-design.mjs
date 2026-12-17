import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { runDesign } from './lint-run.mjs'
import { dependencies, diagnostic, hash } from './lint-report.mjs'

const syntax = fileURLToPath(new URL('../assets/lint/syntax/', import.meta.url))
const extensions = { python: /\.py$/, go: /\.go$/, rust: /\.rs$/, c: /\.(c|h)$/, cpp: /\.(cc|cpp|cxx|h|hpp|hh)$/, csharp: /\.cs$/ }
const functions = ['function_definition', 'function_declaration', 'method_declaration', 'function_item', 'local_function_statement']
const calls = ['call', 'call_expression', 'invocation_expression', 'go_statement', 'await_expression', 'lambda_expression', 'member_access_expression']
const loops = ['for_statement', 'for_expression', 'while_statement', 'while_expression', 'foreach_statement', 'for_in_clause', 'for_range_loop']
const rules = {
  PERF001: 'Check for a database round trip per item.', PERF002: 'Check for a remote call per item.',
  PERF003: 'Apply pagination before materializing the result.', PERF004: 'Consider a keyed lookup instead of repeated scanning.',
  PERF005: 'Verify the concurrency limit and backpressure.', PERF006: 'Check repeated enumeration, cloning or computation.',
  ASYNC001: 'Check blocking operations in async work.', ASYNC002: 'Release synchronous locks before awaiting.',
  ASYNC003: 'Check cancellation and reclamation of work.', RES001: 'Verify cleanup on success and failure and resource ownership.',
  TX001: 'Check remote work inside the transaction.', TX002: 'Verify failure handling and rollback across writes.',
  ARCH001: 'Review interacting data, ownership and concurrency risks.', ARCH003: 'Check duplicate assembly paths across modules.',
}
function ancestors(node, stop) {
  const parents = []
  for (let n = node.parent; n && n.id !== stop.id; n = n.parent) parents.push(n)
  return parents
}
const field = (node, key) => node.childForFieldName(key)?.text ?? ''
function nameOf(node) {
  return field(node, 'name') || field(node, 'declarator').split('(')[0] || '<module>'
}
function callee(n) {
  return field(n, 'function') || field(n, 'expression') || n.text.split('(')[0]
}
function inspectCall(n, ctx) {
  const parents = ancestors(n, ctx.fn)
  if (parents.some(p => functions.includes(p.type))) return
  const call = callee(n)
  const loop = parents.filter(p => loops.includes(p.type)).length
  const remote = /\b(?:http|requests|client|session|axios|httpx|reqwest)\.(?:get|Get|post|Post|Do|send|GetAsync)$/.test(call)
  const db = /\.(?:QueryRow(?:Context)?|Query(?:Context)?|execute|fetch_one|FindAsync|FirstOrDefaultAsync|objects\.get|find_by_id|fetch_all)$/.test(call)
  const hit = (rule, native) => ctx.add(rule, n, native, loop)
  if (loop && db) hit('PERF001')
  if (loop && remote) hit('PERF002')
  if (remote && /\b(?:transaction|atomic|BeginTx|BeginTransaction|begin_transaction)\s*\(/i.test(ctx.body)) hit('TX001')
  if (loop && /\.(?:add|insert|save|Exec|ExecuteNonQuery|SaveChanges)$/.test(call) && !/rollback|atomic|transaction/i.test(ctx.body)) hit('TX002')
  if (loop && /\.(?:find|filter|Contains|contains|FirstOrDefault)$/.test(call)) hit('PERF004')
  if (loop && /\.(?:clone|ToList|collect)$/.test(call)) hit('PERF006')
  const inspect = languageChecks[ctx.language]
  inspect({ ...ctx, n, parents, call, loop, hit })
}
function python({ call, body, hit, n, parents }) {
  if (/^async\s+def/.test(body) && /^(?:requests|urllib\.request|httpx)\.(?:get|post|urlopen|request)$/.test(call)
    && !parents.some(p => p.type === 'lambda')) hit('ASYNC001', 'ASYNC210')
  if (/\bgather$/.test(call) && /\*\w|\bfor\b/.test(n.text) && !/Semaphore\(|bounded_gather/.test(body)) hit('PERF005')
  if (/\bgather$/.test(call) && /\bsession\b/.test(n.text) && /for |session.*session/s.test(n.text)) hit('ARCH001')
  pythonLifetime(call, body, hit, n, parents)
}
function pythonLifetime(call, body, hit, n, parents) {
  if (call === 'open' && !parents.some(p => ['with_item', 'return_statement'].includes(p.type)) && !/\.close\(/.test(body)) hit('RES001')
  if (/\.all$/.test(call) && n.parent.type === 'subscript') hit('PERF003')
  if (/create_task$/.test(call) && n.parent.type === 'expression_statement') hit('ASYNC003')
}
function go({ call, body, hit, n, loop, parents }) {
  if (/context\.With(?:Timeout|Cancel|Deadline)$/.test(call) && /,\s*_\s*:?=/.test(n.parent.parent.text)) hit('ASYNC003', 'lostcancel')
  if (n.type === 'go_statement' && loop && !/SetLimit\(|sem\s*<-|Acquire\(/.test(body)) hit('PERF005')
  if (/\.Query(?:Context)?$/.test(call) && n.parent.type !== 'return_statement') {
    const rows = n.parent.parent.text.match(/(\w+)\s*,\s*\w+\s*:?=/)?.[1]
    if (rows && !body.includes(`${rows}.Close(`) && !body.includes(`return ${rows}`)) hit('RES001', 'sqlclosecheck')
  }
  if (loop && parents.some(p => p.type === 'defer_statement' && !parents.some(a => a.type === 'func_literal'))) hit('RES001')
}
function rust({ call, body, hit, n, loop, fn }) {
  if (n.type === 'await_expression') {
    const before = body.slice(0, n.startIndex - fn.startIndex)
    const lock = [...before.matchAll(/let\s+(?:mut\s+)?(\w+)\s*=\s*[^;]*?\.lock\(\)\.(?:unwrap|expect)\(/g)].at(-1)
    if (lock && !before.slice(lock.index).includes(`drop(${lock[1]})`) && !before.slice(lock.index).includes('}')) hit('ASYNC002', 'await_holding_lock')
  }
  if (loop && /::spawn$/.test(call) && !/acquire\(|buffer_unordered\(/.test(body)) hit('PERF005')
  if (call.endsWith('.ok') && n.parent.type === 'expression_statement') hit('TX002')
  if (/^async/.test(body) && /thread::sleep/.test(call)) hit('ASYNC001')
}
function native({ call, body, hit, n, fn }) {
  if (/^(?:malloc|calloc|realloc)$/.test(call)) {
    const variable = n.parent.text.match(/(\w+)\s*=\s*(?:malloc|calloc|realloc)/)?.[1]
    if (variable && !body.includes(`free(${variable})`) && !body.includes(`return ${variable}`)) hit('RES001', 'unix.Malloc')
    if (n.text.includes('*') && !/SIZE_MAX|mul_overflow/.test(body)) hit('RES001', 'unix.MallocSizeof')
  }
  if (call === 'free' && body.slice(0, n.startIndex - fn.startIndex).includes(n.text)) hit('RES001', 'unix.Malloc')
  if (n.type === 'lambda_expression' && /^\[&/.test(n.text) && /async\(|thread\(|return /.test(n.parent.text)) hit('RES001')
  if (/^(?:std::)?(?:string|vector)\b/.test(call) && /\b(?:string_view|span)\b/.test(body)) hit('RES001', 'bugprone-dangling-handle')
}
function csharp({ n, call, body, hit }) {
  if (n.type === 'member_access_expression' && /\.Result$/.test(n.text) && /\basync\b/.test(body)) hit('ASYNC001')
  if (/\.Wait$/.test(call) && /\basync\b/.test(body)) hit('ASYNC001')
  if (/\.(?:Skip|Take|Where)$/.test(call) && /\.To(?:List|Array)\(\)/.test(call)) hit('PERF003')
  if (/WhenAll$/.test(call) && /\b(?:db|context)\./i.test(n.text)) hit('ARCH001')
  if (/\.(?:Count|Any|ToList)$/.test(call) && body.split(`${call.split('.')[0]}.`).length > 2) hit('PERF006', 'CA1851')
}
const languageChecks = { python, go, rust, c: native, cpp: native, csharp }

function inspectFunction(fn, path, language, findings, assemblies) {
  const member = nameOf(fn)
  const found = new Set()
  function add(rule, node, nativeRule, depth = 0) {
    const key = `${rule}/${node.startIndex}`
    if (found.has(key)) return
    found.add(key)
    findings.push({ path, member, rule, line: node.startPosition.row + 1, level: 'review', message: rules[rule],
      shape: node.text.replace(/\s+/g, ' '), evidence: { nativeRule, loopDepth: depth }, metrics: { loopDepth: depth } })
  }
  const body = fn.text
  const ctx = { language, fn, body, add }
  for (const node of fn.descendantsOfType(calls)) inspectCall(node, ctx)
  if (new Set([...found].map(key => key.split('/')[0])).size >= 3) add('ARCH001', fn)
  if (found.size && body.length > 120 && /map|collect|append|Select|extend/.test(body)) {
    const key = hash((fn.childForFieldName('body')?.text ?? body).replace(/\s+/g, ' '))
    const index = findings.length
    add('ARCH003', fn)
    if (findings.length > index) assemblies.push({ key, index, candidate: findings.pop() })
  }
}
function inspectFile(parser, bytes, path, language, findings, assemblies) {
  const tree = parser.parse(bytes.toString('utf8'))
  try {
    const root = tree.rootNode
    if (root.hasError) {
      findings.push({ level: 'blocked', rule: 'PARSER000', member: '', path, line: (root.descendantsOfType('ERROR')[0]?.startPosition.row ?? 0) + 1,
        message: 'Syntax tree incomplete. Check language version and input.' })
    }
    for (const fn of [root, ...root.descendantsOfType(functions)]) inspectFunction(fn, path, language, findings, assemblies)
  } finally {
    tree.delete()
  }
}
async function analyzer(language, options) {
  const { disabled = [] } = options.config
  if (!Array.isArray(disabled) || Object.keys(options.config).some(k => k !== 'disabled')) throw Error('Expected disabled rule list.')
  for (const id of [...options.only, ...options.skip, ...disabled]) if (!Object.hasOwn(rules, id)) throw Error('Unknown design rule')
  const load = createRequire(join(dependencies(syntax), 'package.json'))
  const { Parser, Language } = load('web-tree-sitter')
  await Parser.init()
  const grammar = language === 'csharp' ? 'c_sharp' : language
  const lang = await Language.load(load.resolve(`tree-sitter-wasms/out/tree-sitter-${grammar}.wasm`))
  const version = [language, hash(readFileSync(join(syntax, 'package-lock.json')))]
  function unit(path, bytes, sharedParser) {
    const parser = sharedParser ?? new Parser()
    const findings = []
    const assemblies = []
    try {
      if (!sharedParser) parser.setLanguage(lang)
      inspectFile(parser, bytes, path, language, findings, assemblies)
    } finally {
      if (!sharedParser) parser.delete()
    }
    return { findings: findings.map(diagnostic), assemblies: assemblies.map(item => ({ ...item, candidate: diagnostic(item.candidate) })) }
  }
  function combine(units) {
    const findings = []
    const seen = new Map()
    for (const { findings: local, assemblies } of units) {
      let cursor = 0
      for (const { key, index, candidate } of assemblies) {
        findings.push(...local.slice(cursor, index))
        cursor = index
        const previous = seen.get(key)
        if (previous && candidate.path !== previous) findings.push(candidate)
        seen.set(key, candidate.path)
      }
      findings.push(...local.slice(cursor))
    }
    return findings.filter(item => !disabled.includes(item.rule))
  }
  function scan(files) {
    const parser = new Parser()
    parser.setLanguage(lang)
    try {
      return combine([...files].map(([path, bytes]) => unit(path, bytes, parser)))
    } finally {
      parser.delete()
    }
  }
  return { scan, unit, combine, version }
}
export function design(language, args) {
  if (!Object.hasOwn(extensions, language)) throw Error('Unsupported language')
  return runDesign(args, { supported: extensions[language], prepare: options => analyzer(language, options) })
}
