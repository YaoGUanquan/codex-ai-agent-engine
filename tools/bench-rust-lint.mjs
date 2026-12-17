import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const cli = fileURLToPath(new URL('../skills/ae-backend/scripts/lint.mjs', import.meta.url))
const rounds = Number(process.argv[2] ?? 10)
if (!Number.isInteger(rounds) || rounds < 1) throw Error('Repeat count must be a positive integer.')
const counts = (process.argv[3] ?? '100,1000,10000').split(',').map(Number)
const modes = ['node', 'rust']
const scenarios = ['cold', 'warm', 'one', '1%', '10%']

function summarize(results) {
  const samples = results.map(item => item.ms).sort((a, b) => a - b)
  const rank = q => samples[Math.ceil(samples.length * q) - 1]
  return { median: rank(.5), p95: rank(.95), peakNodeKiB: Math.max(...results.map(item => item.peakKiB)),
    hitRate: Math.min(...results.map(item => item.hitRate)), parsedFiles: Math.max(...results.map(item => item.parsedFiles)) }
}

function source(revision) {
  return `# revision ${revision}\nasync def load():\n    return requests.get(url)\n`
}

function bench(cwd, count) {
  const paths = Array.from({ length: count }, (_, index) => join(cwd, `source${index}.py`))
  const mutate = (number, rev) => paths.slice(0, number).forEach(path => writeFileSync(path, source(rev)))
  mutate(count, 0)
  let proof
  function run(engine, cold) {
    const start = performance.now()
    const args = [cli, 'python', '--design', '--full', '--json', '--engine', engine, '--cache-stats', '.']
    if (cold !== undefined) args.push('--exclude', `.benchmark-${cold}`)
    const proc = spawnSync(process.execPath, args, { cwd, timeout: 180000, windowsHide: true,
      encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, env: { ...process.env, LINT_PROFILE: '1' } })
    const ms = Math.round(performance.now() - start)
    assert.equal(proc.status, 0, proc.stderr || proc.stdout)
    if (proof === undefined) {
      const report = JSON.parse(proc.stdout)
      assert.equal(report.files, count)
      assert.equal(report.findings.length, count)
      proof = proc.stdout
    } else {
      assert.ok(proof === proc.stdout, 'Rust and Node reports differed')
    }
    const [stats, profile] = proc.stderr.trim().split(/\r?\n/).slice(-2).map(line => JSON.parse(line))
    return { ms, ...profile, ...stats }
  }
  run('rust')
  run('node')
  let revision = 0
  for (const scenario of scenarios) {
    const results = { node: [], rust: [] }
    for (let i = 0; i < rounds; i++) {
      if (scenario === 'one') mutate(1, ++revision)
      if (scenario === '1%') mutate(Math.ceil(count * .01), ++revision)
      if (scenario === '10%') mutate(Math.ceil(count * .10), ++revision)
      for (const engine of i % 2 ? [...modes].reverse() : modes) results[engine].push(run(engine, scenario === 'cold' ? i : undefined))
    }
    console.log(JSON.stringify({ count, scenario, rounds, node: summarize(results.node), rust: summarize(results.rust) }))
  }
}

for (const count of counts) {
  const cwd = mkdtempSync(join(tmpdir(), 'design-bench-rust-'))
  try { bench(cwd, count) } finally { rmSync(cwd, { recursive: true, force: true }) }
}
