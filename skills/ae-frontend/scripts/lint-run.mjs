import { readFileSync, realpathSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { inside, readInputs } from './lint-data-inputs.mjs'
import { incremental } from './lint-engine.mjs'
import { hash, diagnostic, summarize, output } from './lint-report.mjs'

const list = { type: 'string', multiple: true, default: [] }
const text = { type: 'string' }
const flag = { type: 'boolean' }
const modes = ['base', 'baseline', 'save-baseline', 'full']
export const split = values => [...new Set(values.flatMap(value => value.split(',')))].sort()

function parse(args) {
  const { values, positionals, tokens } = parseArgs({ args, allowPositionals: true, tokens: true, options: {
    base: text, baseline: text, 'save-baseline': text, full: flag, source: text, design: flag, project: flag,
    config: text, 'report-dir': text, json: flag, engine: text, 'no-cache': flag, 'cache-stats': flag, 'sql-engine': text, 'sql-dialect': text, context: list, exclude: list, only: list, skip: list,
  } })
  const selected = tokens.filter(t => modes.includes(t.name))
  if (selected.length > 1 || !positionals.length || selected[0]?.value === '') throw Error('Expected input paths and at most one baseline mode.')
  const config = values.config ? JSON.parse(readFileSync(values.config, 'utf8')) : {}
  if (!config || Array.isArray(config) || typeof config !== 'object') throw Error('Expected a JSON configuration object.')
  return { ...values, config, paths: positionals, mode: selected[0]?.name ?? 'report', baseline: selected[0]?.value,
    reportDir: values['report-dir'], only: split(values.only), skip: split(values.skip) }
}

function engineVersion() {
  const dir = fileURLToPath(new URL('.', import.meta.url))
  return hash(readdirSync(dir).filter(name => name.startsWith('lint') && name.endsWith('.mjs')).sort()
    .map(name => hash(readFileSync(join(dir, name)))).join(''))
}

function loadSnapshot(path, header) {
  const saved = JSON.parse(readFileSync(path, 'utf8'))
  if (JSON.stringify(header) !== JSON.stringify(saved.header) || !Array.isArray(saved.findings) || !saved.files)
    throw Error('Baseline does not match project, rules, scope or engine. Recreate it from the original inputs.')
  for (const item of saved.findings) {
    if (!['review', 'error', 'gap'].includes(item.level) || !/^[\w-]{43,64}$/.test(item.identity) || !Array.isArray(item.dependencies))
      throw Error('Invalid baseline diagnostic.')
  }
  return saved
}

function scopeError(inputs, saved) {
  const observed = [...inputs.current.keys(), ...(inputs.previous?.keys() ?? []), ...Object.keys(saved?.files ?? {})]
  const missing = [...inputs.primary, ...inputs.auxiliary].filter(scope => !observed.some(path => inside(path, [scope])))
  return missing.length ? `No supported input in ${missing.join(', ')}.` : null
}

export async function runDesign(args, adapter) {
  const options = parse(args)
  const choice = options.engine ?? 'auto'
  if (!['auto', 'rust', 'node'].includes(choice)) throw Error('Expected --engine auto, rust or node.')
  if (options['sql-engine'] !== undefined && (!adapter.sql || options['sql-engine'] !== 'compare')) {
    throw Error('Only data-access lint supports --sql-engine compare.')
  }
  if (options['sql-dialect'] !== undefined && options['sql-engine'] !== 'compare') throw Error('SQL dialect requires --sql-engine compare.')
  // End-to-end benchmarks did not clear the automatic rollout gate.
  const engine = choice === 'rust' ? incremental() : undefined
  return run(options, adapter, engine)
}

function filesDigest(keys) {
  return hash(JSON.stringify(Object.entries(keys).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)))
}

function fingerprint(files) {
  return Object.fromEntries([...files].map(([name, bytes]) => [name, hash(bytes)]))
}

async function run(options, adapter, engine) {
  const start = performance.now()
  const stats = { engine: engine ? 'rust' : 'node', hits: 0, misses: 0, invalidated: 0, parsedFiles: 0 }
  const sqlCompare = options['sql-engine'] === 'compare'
  const cwd = realpathSync.native(process.cwd())
  const revision = options.mode === 'base' ? options.baseline : undefined
  const inputs = readInputs(cwd, options.paths, options.context, options.exclude, revision, adapter.supported, engine)
  const { root, primary, auxiliary, excludes } = inputs
  const inputsReady = performance.now()
  const tools = await adapter.prepare(options, inputs)
  const header = { version: 2, root, primary, auxiliary, excludes, engine: engineVersion(), tools: tools.version,
    config: hash(JSON.stringify(options.config)), only: options.only, skip: options.skip, source: options.source, project: options.project }
  const saved = options.mode === 'baseline' ? loadSnapshot(options.baseline, header) : null
  const { inspect, keys } = inspector({ options, tools, engine, header, stats, sqlCompare })
  const ready = performance.now()
  const current = await inspect(inputs.current, 'current')
  const previous = inputs.previous ? await inspect(inputs.previous, 'previous') : saved?.findings
  const scanned = performance.now()
  const inScope = i => i.level === 'blocked' || inside(i.path, primary) || i.dependencies.some(path => inside(path, primary))
  const report = summarize(options.mode, inputs.current.size, current, previous, scopeError(inputs, saved), inScope,
    previous && engine ? engine.compare : undefined)
  if (options.mode === 'save-baseline' && report.status !== 'blocked') {
    const files = Object.fromEntries([...inputs.current].map(([path, bytes]) => [path, hash(bytes)]))
    writeFileSync(options.baseline, JSON.stringify({ header, files, findings: current }) + '\n', { flag: 'wx', mode: 0o600 })
  }
  if (options['cache-stats']) printStats(stats, inputs, keys, engine, start)
  if (sqlCompare) report.sqlComparison = tools.sqlComparison()
  const status = output(report, options, adapter.sql)
  if (process.env.LINT_PROFILE === '1') console.error(JSON.stringify({
    inputsMs: Math.round(inputsReady - start), prepareMs: Math.round(ready - inputsReady), scanMs: Math.round(scanned - ready),
    reportMs: Math.round(performance.now() - scanned), peakKiB: process.resourceUsage().maxRSS,
  }))
  return status
}

function inspector({ options, tools, engine, header, stats, sqlCompare }) {
  const keep = item => ['gap', 'blocked'].includes(item.level) || (!options.skip.includes(item.rule) &&
    (!options.only.length || options.only.includes(item.rule) || options.only.includes(tools.group?.(item.rule))))
  const canCache = Boolean(engine) && !options['no-cache'] && !options.project && !sqlCompare
  let currentKeys
  let previousKeys
  const keys = (files, label) => {
    const get = () => engine ? engine.fingerprints(files) : fingerprint(files)
    return label === 'current' ? currentKeys ??= get() : previousKeys ??= get()
  }
  const inspect = async (files, label) => {
    const entries = Object.create(null)
    const slot = canCache ? hash(JSON.stringify([engine.stamp, header, label === 'current' ? label : filesDigest(keys(files, label))])) : null
    const existing = slot ? engine.load(slot) : {}
    let changed = false
    const reuse = async (name, key, count, scan) => {
      const prior = Object.hasOwn(existing, name) ? existing[name] : undefined
      if (prior?.[0] === key && slot) {
        stats.hits += count
        entries[name] = prior
        return JSON.parse(prior[1])
      }
      if (prior) stats.invalidated += count
      stats.misses += count
      stats.parsedFiles += count
      const result = await scan()
      if (slot && result.findings.every(item => item.level !== 'blocked')) entries[name] = [key, JSON.stringify(result)]
      changed = true
      return result
    }
    let findings
    if (slot && tools.unit) {
      const hashes = keys(files, label)
      const units = []
      for (const [path, content] of files) {
        units.push(await reuse(path, hashes[path], 1, async () => {
          const unit = await tools.unit(path, content)
          return { ...unit, findings: unit.findings.map(diagnostic) }
        }))
      }
      findings = tools.combine ? tools.combine(units) : units.flatMap(unit => unit.findings)
    } else {
      const result = await reuse('.', slot ? filesDigest(keys(files, label)) : '', files.size,
        async () => ({ findings: (await tools.scan(files, label)).map(diagnostic) }))
      findings = result.findings
    }
    const removed = Object.keys(existing).filter(path => !files.has(path) && path !== '.').length
    stats.invalidated += removed
    if (slot && (changed || removed)) engine.save(slot, entries)
    return findings.filter(keep)
  }
  return { inspect, keys }
}

function printStats(stats, inputs, keys, engine, start) {
  if (inputs.previous) {
    // Compare bytes for inventory because Git object IDs and worktree SHA-256 are different representations.
    const currentFiles = keys(inputs.current, 'current')
    const previousFiles = fingerprint(inputs.previous)
    stats.changes = engine ? engine.inventory(currentFiles, previousFiles) : inventory(currentFiles, previousFiles)
  }
  stats.hitRate = stats.hits / (stats.hits + stats.misses || 1)
  stats.elapsedMs = Math.round(performance.now() - start)
  console.error(JSON.stringify(stats))
}

function inventory(current, previous) {
  let added = 0, edited = 0, removed = 0
  for (const [path, digest] of Object.entries(current)) {
    if (!Object.hasOwn(previous, path)) added++
    else if (previous[path] !== digest) edited++
  }
  for (const path of Object.keys(previous)) if (!Object.hasOwn(current, path)) removed++
  return { added, edited, removed }
}
