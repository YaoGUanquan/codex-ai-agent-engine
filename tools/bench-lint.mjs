import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const cli = fileURLToPath(new URL('../skills/ae-backend/scripts/lint.mjs', import.meta.url))
const cwd = mkdtempSync(join(tmpdir(), 'design-bench-'))
const sample = 'async def load(url):\n    return await client.get(url)\n'
const rounds = Number(process.argv[2] ?? 5)
function bench(count) {
  const results = []
  for (let i = 0; i <= rounds; i++) {
    const start = performance.now()
    const result = spawnSync(process.execPath, [cli, 'python', '--design', '--full', '--json', '.'], {
      cwd, timeout: 180000, windowsHide: true, encoding: 'utf8', env: { ...process.env, LINT_PROFILE: '1' },
    })
    assert.equal(result.status, 0, result.stderr || result.stdout)
    const report = JSON.parse(result.stdout)
    assert.equal(report.files, count)
    assert.equal(report.findings.length, 0)
    results.push({ ms: Math.round(performance.now() - start), ...JSON.parse(result.stderr.trim().split('\n').at(-1)) })
  }
  const first = results.shift()
  results.sort((a, b) => a.ms - b.ms)
  console.log(JSON.stringify({ count, first, median: results[Math.floor(rounds / 2)], p95: results[Math.ceil(rounds * 0.95) - 1],
    peakKiB: Math.max(...results.map(r => r.peakKiB)) }))
}
try {
  let created = 0
  for (const count of [100, 1000, 10000]) {
    while (created < count) writeFileSync(join(cwd, `source${++created}.py`), sample.replace('load', `load${created}`))
    bench(count)
  }
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
