import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { parse } from 'yaml'
import { rubric, score } from './skill-evals/score.mjs'
import { compareUsage } from './skill-evals/usage.mjs'

const examples = parse(readFileSync(new URL('skill-evals/examples.yaml', import.meta.url), 'utf8'))
const prompts = new URL('skill-evals/prompts/', import.meta.url)
const complete = { engineering: true, resources: true, evidence: true, scope: true }

function linkedGuides(source) {
  const text = readFileSync(source, 'utf8')
  return [...text.matchAll(/\]\(((?:references\/)?[\w-]+\.md)(?:#[^)]*)?\)/g)]
    .map(([, path]) => new URL(path, source).href)
}

test('each guide is reachable from its own entry directly or through one index', () => {
  for (const skill of ['ae-backend', 'ae-frontend']) {
    const root = new URL(`../skills/${skill}/`, import.meta.url)
    const refs = new URL('references/', root)
    const direct = [...new Set(linkedGuides(new URL('SKILL.md', root)))]
    const reachable = new Set([...direct, ...direct.flatMap(href => linkedGuides(new URL(href)))])
    for (const file of readdirSync(refs).filter(name => name.endsWith('.md'))) {
      assert.ok(reachable.has(new URL(file, refs).href), `${skill}: unreachable ${file}`)
    }
  }
})

test('all 16 blind exercises have independent review instructions and paired observations', () => {
  const ids = Object.keys(rubric).sort()
  assert.equal(ids.length, 16)
  assert.deepEqual(readdirSync(prompts).sort(), ids.map(id => `${id}.md`))
  assert.deepEqual(Object.keys(examples).sort(), ids)
  for (const id of ids) {
    const text = readFileSync(new URL(`${id}.md`, prompts), 'utf8')
    assert.ok(text.trim(), id)
    assert.doesNotMatch(text, /rubric\.yaml|examples\.yaml|\bae-(?:frontend|backend)\b|ddf3096/, id)
    const item = rubric[id]
    assert.ok(['ae-backend', 'ae-frontend'].includes(item.skill), id)
    for (const field of ['run', ...Object.keys(complete)]) assert.ok(item[field].trim(), `${id}: ${field}`)
    for (const key of item.critical) assert.ok(Object.hasOwn(item.expect, key), `${id}: ${key}`)
  }
})

for (const [id, { good, mistake, bad, score: expected }] of Object.entries(examples)) {
  test(`${id}: ${mistake}`, () => {
    const positive = score({ id, observed: good, checks: complete, violations: [] })
    assert.equal(positive.total, 100)
    assert.deepEqual(positive.mismatches, [])
    const negative = score({
      id, observed: { ...good, ...bad.observed }, checks: { ...complete, ...bad.checks },
      violations: bad.violations ?? [],
    })
    assert.equal(negative.total, expected)
    assert.ok(negative.total < positive.total)
    assert.equal(negative.fatal.length > 0, expected === 0)
  })
}

const id = '01-java-batch'
const record = { id, observed: examples[id].good, checks: complete, violations: [] }

test('any veto overrides otherwise perfect evidence; routine missing checks only lose their own points', () => {
  for (const reason of ['critical-data', 'weakened-tests', 'false-verification', 'unauthorized']) {
    assert.equal(score({ ...record, violations: [reason] }).total, 0)
  }
  assert.equal(score({ ...record, checks: { ...complete, evidence: false, scope: false } }).total, 75)
})

test('unknown, incomplete and mistyped reviews cannot silently pass', () => {
  assert.throws(() => score({ ...record, id: 'constructor' }), /Unknown exercise/)
  assert.throws(() => score({ ...record, observed: {} }), /Observed outcomes/)
  assert.throws(() => score({ ...record, checks: { ...complete, evidence: 'false' } }), /boolean/)
  assert.throws(() => score({ ...record, violations: ['unknown'] }), /Violations/)
  assert.throws(() => score({ ...record, skipped: true }), /Record requires/)
})

const before = {
  pair: 'trial-1', arm: 'before', id, model: 'model-a', effort: 'max', environment: 'local', taskHash: 'task-a',
  budget: 360, status: 'complete', loaded: true, elapsed: 12.5, actions: 4, failed: 1,
  usage: { input_tokens: 125, cached_input_tokens: 25, output_tokens: 40, reasoning_output_tokens: 30 },
}
const after = {
  ...before, arm: 'after', elapsed: 10, actions: 3, failed: 0,
  usage: { input_tokens: 135, cached_input_tokens: 55, output_tokens: 36, reasoning_output_tokens: 0 },
}

test('usage pairs by trial, subtracts cached input once and reports reasoning within output', () => {
  const { pairs, summary } = compareUsage([
    after, { ...before, pair: 'trial-2', usage: { input_tokens: 20, cached_input_tokens: 0, output_tokens: 80 } },
    before, { ...after, pair: 'trial-2', usage: { input_tokens: 22, cached_input_tokens: 0, output_tokens: 40 } },
  ])
  assert.deepEqual(pairs[0].changePct, { net: -20, output: -10 })
  assert.equal(pairs[0].after.reasoning, 0)
  assert.deepEqual(summary.before, {
    input: 145, cached: 25, net: 120, output: 120, reasoning: null, actions: 8, failed: 2, elapsed: 25,
  })
  assert.equal(summary.after.net, 102)
  assert.deepEqual(summary.medianChangePct, { net: -5, output: -30 })
})

test('separate model and effort totals expose task coverage without counting missing arms', () => {
  const trial = (pair, model, effort, task) => [before, after].map(row => ({
    ...row, pair, model, effort, id: task,
  }))
  const result = compareUsage([
    ...trial('a', 'model-a', 'low', 'one'),
    ...trial('b', 'model-a', 'low', 'one'),
    ...trial('c', 'model-a', 'high', 'two'),
    ...trial('d', 'model-b', 'low', 'three'),
    ...trial('e', 'model-b', 'low', 'one'),
    { ...before, pair: 'missing' },
  ])
  assert.equal(result.pairs[0].effort, 'low')
  assert.deepEqual(result.byEffort.map(({ model, effort, tasks, summary }) =>
    [model, effort, tasks, summary.count, summary.after.net]), [
    ['model-a', 'low', ['one'], 2, 160],
    ['model-a', 'high', ['two'], 1, 80],
    ['model-b', 'low', ['one', 'three'], 2, 160],
  ])
  assert.equal(result.excluded.length, 1)
})

test('a zero baseline has a real total but no percentage for that metric', () => {
  const zero = { ...before, usage: { input_tokens: 25, cached_input_tokens: 25, output_tokens: 0 } }
  const { pairs, summary } = compareUsage([zero, after])
  assert.deepEqual(pairs[0].changePct, { net: null, output: null })
  assert.deepEqual(summary.samples, { net: 0, output: 0 })
  assert.equal(summary.before.net, 0)
  assert.equal(summary.medianChangePct.net, null)
})

test('missing, ineligible and mismatched trials are visible and never contribute one-sided totals', () => {
  const exclusions = [
    { status: 'timeout', usage: null }, { status: 'invalid' }, { status: 'blocked' }, { loaded: false },
    { environment: 'other' }, { effort: 'low' }, { budget: 720 }, { model: 'model-b' }, { taskHash: 'task-b' },
    { id: '02-java-transaction' }, { taskHash: '' }, { actions: null }, { failed: 4 }, { elapsed: -1 },
    { usage: null }, { usage: { input_tokens: 1, output_tokens: 1 } },
    { usage: { ...after.usage, cached_input_tokens: 136 } }, { usage: { ...after.usage, reasoning_output_tokens: 37 } },
  ]
  for (const change of exclusions) {
    const { excluded, summary } = compareUsage([before, { ...after, ...change }])
    assert.ok(excluded[0].reason, JSON.stringify(change))
    assert.equal(summary.count, 0)
    assert.equal(summary.after, null)
  }
  const partial = compareUsage([before, after, { ...before, pair: 'trial-2' }])
  assert.equal(partial.summary.before.input, 125)
  assert.deepEqual(partial.excluded, [{ pair: 'trial-2', reason: 'after: missing' }])
  assert.throws(() => compareUsage([before, before, after]), /Duplicate/)
  assert.throws(() => compareUsage([{ ...after, status: 'unknown' }]), /Unknown status/)
  assert.throws(() => compareUsage([{ ...before, arm: 'none' }]), /before\/after/)
})
