import { readFileSync } from 'node:fs'
import { isMain } from '../../tools/files.mjs'

const conditions = ['id', 'model', 'effort', 'taskHash', 'environment', 'budget']
const counters = ['input', 'cached', 'net', 'output', 'reasoning', 'actions', 'failed', 'elapsed']
const nonempty = value => typeof value === 'string' && value.trim() !== ''
const count = value => Number.isSafeInteger(value) && value >= 0

function groupRows(rows) {
  if (!Array.isArray(rows)) throw new Error('Expected an array of runs')
  const groups = new Map()
  for (const row of rows) {
    if (!nonempty(row?.pair) || !['before', 'after'].includes(row.arm)) {
      throw new Error('Each run needs a pair identifier and a before/after arm')
    }
    if (!['complete', 'timeout', 'blocked', 'invalid'].includes(row.status)) {
      throw new Error(`Unknown status: ${row.pair}/${row.arm}`)
    }
    const group = groups.get(row.pair) ?? {}
    if (group[row.arm]) throw new Error(`Duplicate run: ${row.pair}/${row.arm}`)
    group[row.arm] = row
    groups.set(row.pair, group)
  }
  return groups
}

function issue(row) {
  if (!row) return 'missing'
  if (row.status !== 'complete') return row.status
  if (row.loaded !== true) return 'unconfirmed load'
  if (!conditions.slice(0, -1).every(key => nonempty(row[key]))) return 'missing conditions'
  if (!Number.isFinite(row.budget) || row.budget <= 0) return 'invalid budget'
  if (!Number.isFinite(row.elapsed) || row.elapsed < 0) return 'invalid elapsed time'
  if (!count(row.actions) || !count(row.failed) || row.failed > row.actions) return 'invalid actions'
  return usageIssue(row.usage)
}

function usageIssue(usage) {
  const { input_tokens: input, cached_input_tokens: cached, output_tokens: output,
    reasoning_output_tokens: reasoning } = usage ?? {}
  if ([input, cached, output].some(value => value == null)) return 'missing usage'
  if (![input, cached, output].every(count) || cached > input) return 'invalid usage'
  if (reasoning != null && (!count(reasoning) || reasoning > output)) return 'invalid reasoning'
}

function metrics({ usage, actions, failed, elapsed }) {
  const { input_tokens: input, cached_input_tokens: cached, output_tokens: output,
    reasoning_output_tokens: reasoning } = usage
  return { input, cached, net: input - cached, output, reasoning: reasoning ?? null, actions, failed, elapsed }
}

function totals(pairs, arm) {
  if (!pairs.length) return null
  const sums = {}
  for (const key of counters) {
    const values = pairs.map(pair => pair[arm][key])
    sums[key] = values.includes(null) ? null : values.reduce((a, b) => a + b, 0)
  }
  return sums
}

function change(before, after) {
  return before === 0 ? null : 100 * (after - before) / before
}

function summarize(pairs) {
  const samples = {}
  const medianChangePct = {}
  for (const key of ['net', 'output']) {
    const values = pairs.map(row => row.changePct[key]).filter(value => value !== null).sort((a, b) => a - b)
    samples[key] = values.length
    const middle = Math.floor(values.length / 2)
    medianChangePct[key] = values.length ? (values[middle] + values[values.length - middle - 1]) / 2 : null
  }
  return { count: pairs.length, before: totals(pairs, 'before'), after: totals(pairs, 'after'), medianChangePct, samples }
}

function summarizeByEffort(pairs) {
  const groups = new Map()
  for (const pair of pairs) {
    const key = JSON.stringify([pair.model, pair.effort])
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(pair)
  }
  return Array.from(groups.values(), group => ({
    model: group[0].model,
    effort: group[0].effort,
    tasks: [...new Set(group.map(pair => pair.id))].sort(),
    summary: summarize(group),
  }))
}

// Match runs before computing either arm's totals. Missing counters never become zero.
export function compareUsage(rows) {
  const pairs = []
  const excluded = []
  for (const [pair, group] of groupRows(rows)) {
    const reasons = ['before', 'after'].flatMap(arm => {
      const error = issue(group[arm])
      return error ? [`${arm}: ${error}`] : []
    })
    if (!reasons.length) {
      const mismatches = conditions.filter(key => group.before[key] !== group.after[key])
      if (mismatches.length) reasons.push(`mismatch: ${mismatches.join(', ')}`)
    }
    if (reasons.length) {
      excluded.push({ pair, reason: reasons.join('; ') })
      continue
    }
    const { id, model, effort } = group.before
    const before = metrics(group.before)
    const after = metrics(group.after)
    const changePct = { net: change(before.net, after.net), output: change(before.output, after.output) }
    pairs.push({ pair, id, model, effort, before, after, changePct })
  }
  return { pairs, excluded, summary: summarize(pairs), byEffort: summarizeByEffort(pairs) }
}

if (isMain(import.meta.url)) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node tests/skill-evals/usage.mjs <runs.json>')
    const result = compareUsage(JSON.parse(readFileSync(process.argv[2], 'utf8')))
    console.log(JSON.stringify(result, null, 2))
    if (!result.pairs.length) process.exitCode = 1
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}
