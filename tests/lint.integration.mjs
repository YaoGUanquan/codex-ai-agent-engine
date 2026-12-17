import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { makeTempDir } from './helpers.mjs'

const skills = fileURLToPath(new URL('../skills/', import.meta.url))

function fixture(t) {
  const cwd = makeTempDir('skill-lint-')
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  function run(expected, command, ...args) {
    const result = spawnSync(command, args, { cwd, encoding: 'utf8', timeout: 180_000, windowsHide: true })
    if (result.error) throw result.error
    const text = result.stdout + result.stderr
    assert.equal(result.status, expected, text)
    return text
  }
  const write = (name, content) => writeFileSync(join(cwd, name), content)
  return { cwd, run, write }
}

test('missing project ESLint is a blocked check, not a source violation or a standalone install', t => {
  const { run, write } = fixture(t)
  write('example.js', 'const n = 1')
  const script = join(skills, 'ae-frontend/scripts/lint.mjs')
  const result = run(2, process.execPath, '--no-global-search-paths', script, '--project', 'example.js')
  assert.match(result, /Cannot find module 'eslint'/)
})

test('project ESLint supplements each file once, respecting overrides, ignores and parser errors', t => {
  const { cwd, run, write } = fixture(t)
  const script = join(skills, 'ae-frontend/scripts/lint.mjs')
  const lint = (status, ...files) => run(status, process.execPath, script, '--project', ...files)
  for (const name of ['package.json', 'package-lock.json']) {
    cpSync(join(skills, 'ae-frontend/assets/lint/eslint', name), join(cwd, name))
  }
  const npm = process.platform === 'win32' ? ['cmd.exe', '/d', '/c', 'npm.cmd'] : ['npm']
  run(0, ...npm, 'ci', '--ignore-scripts', '--no-audit', '--no-fund')
  write('eslint.config.mjs', `export default [
    { ignores: ['excluded.js'] },
    { files: ['*.js'], rules: { complexity: ['error', 20] } },
    { files: ['covered.js'], rules: { 'no-unsafe-finally': 'off', 'max-depth': ['error', 5] } },
    { files: ['one.js', 'two.js'], rules: { 'max-depth': 'off' } }
  ]`)
  const unsafe = 'function run() { try { throw Error() } finally { return 1 } }'
  const deep = 'if (a) { if (b) { if (c) { if (d) { work() } } } }'
  write('covered.js', `${unsafe}\n${deep}`)
  write('one.js', unsafe)
  write('two.js', `${unsafe}\n${deep}`)
  write('depth.js', deep)
  write('excluded.js', unsafe)
  write('invalid.js', 'const = ;')
  const report = lint(1, 'one.js', './one.js', 'two.js', 'covered.js', 'depth.js')
  assert.equal(report.match(/one\.js:\d+:\d+ no-unsafe-finally/g)?.length, 1)
  assert.match(report, /two\.js:\d+:\d+ no-unsafe-finally/)
  assert.match(report, /depth\.js:\d+:\d+ max-depth/)
  assert.doesNotMatch(report, /covered\.js:\d+|two\.js:\d+:\d+ max-depth|supplement .*complexity/)
  assert.match(lint(2, 'excluded.js'), /Not scanned.*excluded\.js/)
  assert.match(lint(2, 'invalid.js'), /invalid\.js:\d+:\d+ parser/)
  write('one.js', 'function run() { try { return work() } finally { close() } }')
  assert.match(lint(0, 'one.js', 'covered.js'), /covered\.js: all rules configured/)
  write('one.js', 'Promise.all(rows.map(r => fetch(r.url)))')
  write('two.js', '// eslint-disable-next-line design/FE002\nPromise.all(rows.map(r => fetch(r.url)))')
  const flags = ['--project', '--design', '--only', 'FE002', '--json']
  const design = JSON.parse(run(0, process.execPath, script, ...flags, 'one.js', 'two.js'))
  assert.deepEqual(design.findings.map(hit => hit.path), ['one.js'])
  assert.equal(JSON.parse(run(2, process.execPath, script, ...flags, 'excluded.js')).status, 'blocked')
})

test('Java accepts matrix traversal and rejects a third nested loop or a swallowed exception', t => {
  const { run, write } = fixture(t)
  const script = join(skills, 'ae-backend/scripts/lint-java.mjs')
  const lint = (status, ...args) => run(status, process.execPath, script, ...args, 'Grid.java')
  const grid = body => `class Grid {
    void visit(int[][] rows) {
      for (int[] row : rows) {
        for (int n : row) { ${body} }
      }
    }
  }`
  write('Grid.java', grid('System.out.println(n);'))
  assert.match(lint(0), /Checked 1 Java file/)
  write('Grid.java', grid('for (int other : row) { System.out.println(other); }'))
  assert.match(lint(1), /Grid\.java:\d+:\d+: .*NestedForDepth/)
  assert.match(lint(0, '--only=EmptyCatchBlock'), /Checked 1 Java file/)
  write('Grid.java', grid('try { System.out.println(n); } catch (Exception ex) {}'))
  assert.match(lint(1), /Grid\.java:\d+:\d+: .*EmptyCatchBlock/)
  write('Grid.java', 'class Grid { void broken( }')
  lint(2)
})
