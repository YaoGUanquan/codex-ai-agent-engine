import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const skills = fileURLToPath(new URL('../skills', import.meta.url))
const env = { ...process.env }
const enabled = process.env.TEST_RUST_LINT === '1'

function command(cwd, title, ...args) {
  return spawnSync(title, args, { cwd, env, encoding: 'utf8', timeout: 180000, maxBuffer: 16 * 1024 * 1024 })
}

function fixture(t, skill, entry = 'lint.mjs') {
  const dir = mkdtempSync(join(tmpdir(), 'lint-rust-integration-'))
  const cwd = join(dir, 'fixture 中文')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(cwd)
  cpSync(join(skills, skill), join(dir, 'skill'), { recursive: true })
  const cli = join(dir, 'skill', 'scripts', entry)
  function run(status, ...args) {
    const result = command(cwd, process.execPath, cli, ...args, '--json')
    assert.equal(result.status, status, result.error?.message ?? result.stderr + result.stdout)
    const stats = args.includes('--cache-stats') ? JSON.parse(result.stderr.trim().split(/\r?\n/).at(-1)) : undefined
    return { report: JSON.parse(result.stdout), stats }
  }
  function git(...args) {
    const result = command(cwd, 'git', '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args)
    assert.equal(result.status, 0, result.error?.message ?? result.stderr)
    return result.stdout.trim()
  }
  return { cwd, run, git, write: (path, value) => writeFileSync(join(cwd, path), value) }
}

test('independent skills carry identical Rust incremental source and locks', () => {
  for (const path of ['scripts/lint-engine.mjs', 'assets/lint/incremental/Cargo.toml', 'assets/lint/incremental/Cargo.lock',
    'assets/lint/incremental/src/main.rs']) {
    assert.deepEqual(readFileSync(join(skills, 'ae-backend', path)), readFileSync(join(skills, 'ae-frontend', path)))
  }
})

test('Rust and Node match Git baselines, saved snapshots and cache invalidation', { skip: !enabled }, t => {
  const { cwd, run, git, write } = fixture(t, 'ae-frontend')
  git('init', '-q')
  const old = 'for(const x of rows) fetch(x.url)'
  write('.gitignore', 'omitted.js\n')
  write('页面.js', old)
  write('delete.js', old)
  write('move.js', old)
  git('add', '--', '.')
  git('-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=.', 'commit', '-qm', 'Synthetic baseline')
  const base = git('rev-parse', 'HEAD')
  write('页面.js', `${old}; ${old}`)
  git('add', '--', '页面.js')
  write('页面.js', `\n${old}; ${old}`)
  rmSync(join(cwd, 'delete.js'))
  git('mv', 'move.js', '移动.js')
  write('new file.js', old)
  write('omitted.js', 'const bad = ;')
  const flags = ['--design', '--base', base, '.']
  const original = run(0, ...flags, '--engine', 'node').report
  assert.deepEqual(run(0, ...flags, '--engine', 'rust', '--no-cache').report, original)
  assert.deepEqual(run(0, ...flags, '--engine', 'rust').report, original)
  const warm = run(0, ...flags, '--engine', 'rust', '--cache-stats')
  assert.deepEqual(warm.report, original)
  assert.deepEqual(warm.stats.changes, { added: 2, edited: 1, removed: 2 })
  assert.equal(warm.stats.hitRate, 1)
  run(0, '--design', '--engine', 'node', '--save-baseline', 'snapshot.json', '.')
  const file = join(cwd, 'new file.js')
  const time = statSync(file)
  write('new file.js', 'fetch(url)'.padEnd(old.length, ' '))
  utimesSync(file, time.atime, time.mtime)
  const changed = run(0, ...flags, '--engine', 'rust', '--cache-stats')
  assert.equal(changed.stats.invalidated, 1)
  assert.equal(changed.stats.parsedFiles, 1)
  assert.deepEqual(changed.report, run(0, ...flags, '--engine', 'node').report)
  assert.ok(run(0, '--design', '--engine', 'rust', '--baseline', 'snapshot.json', '.').report.resolved.length)
})

test('Rust cache replays non-Java cross-file analysis and invalidates Java mapper contexts', { skip: !enabled }, t => {
  const { run, write } = fixture(t, 'ae-backend')
  const body = 'async def load(rows):\n    result = []\n    for row in rows:\n        result.append(requests.get(row.url))\n    result.append(requests.get(rows[0].url))\n    return result\n'
  write('a.py', body)
  write('b.py', body)
  const args = ['python', '--design', '--full', '.']
  const node = () => run(0, ...args, '--engine', 'node').report
  const before = node()
  assert.ok(before.findings.some(item => item.rule === 'ARCH003'))
  assert.deepEqual(run(0, ...args, '--engine', 'rust').report, before)
  assert.equal(run(0, ...args, '--engine', 'rust', '--cache-stats').stats.parsedFiles, 0)
  write('a.py', 'pass\n')
  const after = run(0, ...args, '--engine', 'rust', '--cache-stats')
  assert.equal(after.stats.parsedFiles, 1)
  assert.deepEqual(after.report, node())
  assert.ok(after.report.findings.every(item => item.rule !== 'ARCH003'))

  const java = fixture(t, 'ae-backend', 'lint-data.mjs')
  java.write('mapper.xml', '<mapper namespace="sample.Mapper"><delete id="clear">DELETE FROM records <include refid="filter"/></delete><sql id="filter">WHERE id = #{id}</sql></mapper>')
  const options = ['--full', 'mapper.xml', '--engine', 'rust']
  java.run(0, ...options)
  assert.equal(java.run(0, ...options, '--cache-stats').stats.parsedFiles, 0)
  java.write('mapper.xml', '<mapper namespace="sample.Mapper"><delete id="clear">DELETE FROM records <include refid="filter"/></delete><sql id="filter">WHERE 1 = 1</sql></mapper>')
  const bad = java.run(1, ...options, '--cache-stats')
  assert.ok(bad.report.findings.some(item => item.rule === 'WRITE002'))
  assert.equal(bad.stats.invalidated, 1)
})

test('SQL comparison is isolated from diagnostics and keeps submitted SQL private', { skip: !enabled }, t => {
  const { run, write } = fixture(t, 'ae-backend', 'lint-data.mjs')
  write('sample.sql', "SELECT id FROM records WHERE note = 'example-literal'; DELETE FROM records; UPDATE records SET n=1 WHERE id = 7;")
  write('mapper.xml', '<mapper namespace="sample.Mapper"><select id="find">SELECT id FROM records <where><if test="id != null">id = #{id}</if></where></select></mapper>')
  const original = run(1, '--full', '.').report
  for (const dialect of ['generic', 'mysql', 'postgresql', 'sqlserver', 'sqlite']) {
    const { sqlComparison, ...actual } = run(1, '--full', '.', '--sql-engine', 'compare', '--sql-dialect', dialect).report
    assert.deepEqual(actual, original)
    assert.ok(sqlComparison.samples >= 2)
    assert.equal(sqlComparison.missingHighRisk, 0, JSON.stringify(sqlComparison.differences))
    assert.equal(sqlComparison.omitted, 0)
    assert.ok(sqlComparison.javaParseMs > 0 && sqlComparison.rustParseMs > 0)
    assert.ok(!JSON.stringify(sqlComparison).includes('example-literal'))
  }
  run(2, '--sql-dialect', 'mysql', '.')
})
