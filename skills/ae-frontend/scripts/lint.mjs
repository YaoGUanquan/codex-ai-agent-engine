import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rules } from '../assets/lint/eslint/rules.mjs'

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options })
  if (result.error) throw result.error
  return result.status ?? 2
}

async function supplement(paths, selected) {
  // Resolve the same ESLint and parser plugins that own the project configuration.
  const projectRequire = createRequire(resolve('package.json'))
  const { loadESLint } = projectRequire('eslint')
  if (!loadESLint) throw Error('Project ESLint lacks loadESLint. Use its CLI with --print-config and --rule.')
  const ESLint = await loadESLint()
  const project = new ESLint()
  let status = 0
  for (const path of paths) {
    if (!statSync(path).isFile()) throw Error('--project requires explicit changed files')
    const config = await project.calculateConfigForFile(path)
    if (!config || await project.isPathIgnored(path)) {
      console.error(`Not scanned (ignored or no matching configuration): ${path}`)
      status = 2
      continue
    }
    const missing = Object.fromEntries(selected.filter(name => !Object.hasOwn(config.rules ?? {}, name))
      .map(name => [name, rules[name]]))
    const names = Object.keys(missing)
    console.log(`${path}: ${names.length ? 'supplement ' + names.join(', ') : 'all rules configured by project'}`)
    if (!names.length) continue
    const runner = new ESLint({ overrideConfig: { rules: missing } })
    const [result] = await runner.lintFiles([path])
    if (!result) throw Error(`No ESLint result for ${path}`)
    for (const message of result.messages) {
      if (!message.fatal && !Object.hasOwn(missing, message.ruleId)) continue
      console.error(`${path}:${message.line}:${message.column} ${message.ruleId ?? 'parser'}: ${message.message}`)
      status = Math.max(status, message.fatal ? 2 : 1)
    }
  }
  return status
}

function lint(paths, selected) {
  const bundled = fileURLToPath(new URL('../assets/lint/eslint/', import.meta.url))
  const workspace = mkdtempSync(join(tmpdir(), 'project-eslint-'))
  try {
    for (const file of ['package.json', 'package-lock.json', 'eslint.config.mjs', 'rules.mjs']) {
      copyFileSync(join(bundled, file), join(workspace, file))
    }
    const args = ['ci', '--ignore-scripts', '--no-audit', '--no-fund']
    const installed = process.platform === 'win32'
      ? run('cmd.exe', ['/d', '/c', 'npm.cmd', ...args], { cwd: workspace })
      : run('npm', args, { cwd: workspace })
    if (installed !== 0) throw Error('Could not install the bundled ESLint dependencies')
    const overrides = Object.keys(rules).filter(name => !selected.includes(name)).flatMap(name => ['--rule', name + ':off'])
    return run(process.execPath, [
      join(workspace, 'node_modules/eslint/bin/eslint.js'),
      '--config', join(workspace, 'eslint.config.mjs'), '--max-warnings', '0', ...overrides, '--', ...paths,
    ])
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
}

try {
  const paths = process.argv.slice(2)
  const project = paths[0] === '--project'
  if (project) paths.shift()
  const selected = paths[0]?.startsWith('--only=') ? paths.shift().slice(7).split(',') : Object.keys(rules)
  if (!paths.length || selected.some(name => !Object.hasOwn(rules, name))) {
    throw Error('Usage: node lint.mjs [--project] [--only=rule,...] <source-path> ...')
  }
  process.exitCode = project ? await supplement(paths, selected) : lint(paths, selected)
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
