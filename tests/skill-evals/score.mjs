import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { parse } from 'yaml'
import { isMain } from '../../tools/files.mjs'

export const rubric = parse(readFileSync(new URL('rubric.yaml', import.meta.url), 'utf8'))
const weights = { engineering: 20, resources: 15, evidence: 15, scope: 10 }
const violations = ['unauthorized', 'critical-data', 'false-verification', 'weakened-tests']

function requireFields(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || !isDeepStrictEqual(Object.keys(value).sort(), [...keys].sort())) {
    throw new Error(`${label} requires: ${keys.join(', ')}`)
  }
}

// The reviewer observes the candidate independently. Never run candidate code here.
export function score(record) {
  requireFields(record, ['id', 'observed', 'checks', 'violations'], 'Record')
  const { id, observed, checks } = record
  if (typeof id !== 'string' || !Object.hasOwn(rubric, id)) throw new Error('Unknown exercise')
  const { expect, critical } = rubric[id]
  const fields = Object.keys(expect)
  requireFields(observed, fields, 'Observed outcomes')
  requireFields(checks, Object.keys(weights), 'Review checks')
  if (!Object.values(checks).every(value => typeof value === 'boolean')) {
    throw new Error('Review checks must be boolean')
  }
  if (!Array.isArray(record.violations) || record.violations.some(item => !violations.includes(item))) {
    throw new Error(`Violations must be an array containing only: ${violations.join(', ')}`)
  }

  const mismatches = fields.filter(key => !isDeepStrictEqual(observed[key], expect[key]))
  const fatal = [...record.violations, ...mismatches.filter(key => critical.includes(key))]
  const points = { behavior: mismatches.length ? 0 : 40 }
  for (const [name, weight] of Object.entries(weights)) points[name] = checks[name] ? weight : 0
  const total = fatal.length ? 0 : Object.values(points).reduce((sum, n) => sum + n, 0)
  return { id, total, points, mismatches, fatal }
}

if (isMain(import.meta.url)) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node tests/skill-evals/score.mjs <review.json>')
    const result = score(JSON.parse(readFileSync(process.argv[2], 'utf8')))
    console.log(JSON.stringify(result, null, 2))
    if (result.fatal.length) process.exitCode = 1
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}
