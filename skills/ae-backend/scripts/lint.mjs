import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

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
    return run('cargo', [
      'clippy', '--manifest-path', manifest, '--locked', '--all-targets',
      '--target-dir', target, '--', '--no-deps', '-Dunknown_lints',
      '-Dclippy::cognitive_complexity', '-Dclippy::excessive_nesting',
    ], { ...process.env, CLIPPY_CONF_DIR: configDir })
  } finally {
    rmSync(target, { recursive: true, force: true })
  }
}

const [language, ...paths] = process.argv.slice(2)
try {
  if (language === 'python') {
    const config = fileURLToPath(new URL('../assets/lint/python/ruff.toml', import.meta.url))
    process.exitCode = run('ruff', ['check', '--no-cache', '--config', config, '--', ...(paths.length ? paths : ['.'])])
  } else if (language === 'go') {
    const config = fileURLToPath(new URL('../assets/lint/go/golangci.yml', import.meta.url))
    process.exitCode = run('golangci-lint', ['run', '--config', config, '--', ...(paths.length ? paths : ['./...'])])
  } else if (language === 'rust') {
    process.exitCode = lintRust(paths)
  } else {
    throw Error('Usage: node lint.mjs <python|go|rust> [source-path or package]')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
