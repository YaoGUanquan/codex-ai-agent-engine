import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { design } from './lint-design.mjs'
import { blocked } from './lint-report.mjs'

function run(tool, args, env = process.env) {
  const result = spawnSync(tool, args, { stdio: 'inherit', env })
  if (result.error?.code === 'ENOENT') throw Error(`Install ${tool} and make it available on PATH.`)
  if (result.error) throw result.error
  return result.status ?? 2
}

function lintRust(paths) {
  if (paths.length > 1) throw Error('Usage: node lint.mjs rust [path-to-Cargo.toml]')
  const manifest = paths[0] ?? 'Cargo.toml'
  const configDir = fileURLToPath(new URL('../assets/lint/rust/', import.meta.url))
  const target = mkdtempSync(join(tmpdir(), 'backend-clippy-'))
  try {
    const result = spawnSync('cargo', [
      'clippy', '--manifest-path', manifest, '--locked', '--all-targets',
      '--target-dir', target, '--message-format=json', '--', '--no-deps', '-Dunknown_lints',
      '-Dclippy::cognitive_complexity', '-Dclippy::excessive_nesting',
    ], { env: { ...process.env, CLIPPY_CONF_DIR: configDir }, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
    if (result.error) throw result.error
    if (result.stderr) process.stderr.write(result.stderr)
    return cargoStatus(result)
  } finally {
    rmSync(target, { recursive: true, force: true })
  }
}

function cargoStatus(result) {
  let violations = 0
  let blocked = false
  for (const line of result.stdout.split(/\r?\n/).filter(Boolean)) {
    const { reason, message } = JSON.parse(line)
    if (reason !== 'compiler-message') continue
    if (message.rendered) process.stderr.write(message.rendered)
    if (message.level !== 'error') continue
    if (message.code?.code?.startsWith('clippy::')) violations++
    else blocked = true
  }
  if (blocked || (result.status !== 0 && !violations)) return 2
  return violations ? 1 : 0
}

const [language, ...paths] = process.argv.slice(2)
try {
  if (paths.includes('--design')) {
    process.exitCode = await design(language, paths)
  } else if (language === 'python') {
    const config = fileURLToPath(new URL('../assets/lint/python/ruff.toml', import.meta.url))
    process.exitCode = run('ruff', ['check', '--no-cache', '--config', config, '--', ...(paths.length ? paths : ['.'])])
  } else if (language === 'go') {
    const config = fileURLToPath(new URL('../assets/lint/go/golangci.yml', import.meta.url))
    process.exitCode = Math.min(2, run('golangci-lint', ['run', '--config', config, '--', ...(paths.length ? paths : ['./...'])]))
  } else if (language === 'rust') {
    process.exitCode = lintRust(paths)
  } else {
    throw Error('Usage: node lint.mjs <python|go|rust> [source-path or package]')
  }
} catch (error) {
  if (paths.includes('--design')) process.exitCode = blocked(error)
  else {
    console.error(error.message)
    process.exitCode = 2
  }
}
