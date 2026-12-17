import { spawnSync } from 'node:child_process'
import { statSync, existsSync, readFileSync, cpSync, copyFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dependencies, blocked, cached, hash } from './lint-report.mjs'
import { design } from './lint-design.mjs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rules } from '../assets/lint/eslint/rules.mjs'

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options })
  if (result.error) throw result.error
  return result.status ?? 2
}

async function checkGroup(ESLint, { names, files }) {
  const missing = Object.fromEntries(names.map(name => [name, rules[name]]))
  const runner = new ESLint({ globInputPaths: false, overrideConfig: { rules: missing } })
  const pending = new Set(files)
  let status = 0
  for (const result of await runner.lintFiles(files)) {
    pending.delete(result.filePath)
    for (const message of result.messages) {
      if (!message.fatal && !Object.hasOwn(missing, message.ruleId)) continue
      console.error(`${relative(process.cwd(), result.filePath)}:${message.line}:${message.column} ${message.ruleId ?? 'parser'}: ${message.message}`)
      status = Math.max(status, message.fatal ? 2 : 1)
    }
  }
  if (pending.size) throw Error(`No ESLint result for ${[...pending].join(', ')}`)
  return status
}

async function supplement(paths, selected) {
  // Resolve the same ESLint and parser plugins that own the project configuration.
  const projectRequire = createRequire(resolve('package.json'))
  const { loadESLint } = projectRequire('eslint')
  if (!loadESLint) throw Error('Project ESLint lacks loadESLint. Use its CLI with --print-config and --rule.')
  const ESLint = await loadESLint()
  const project = new ESLint()
  const groups = new Map()
  let status = 0
  for (const path of new Set(paths.map(file => resolve(file)))) {
    if (!statSync(path).isFile()) throw Error('--project requires explicit changed files')
    const config = await project.calculateConfigForFile(path)
    if (!config || await project.isPathIgnored(path)) {
      console.error(`Not scanned (ignored or no matching configuration): ${path}`)
      status = 2
      continue
    }
    const names = selected.filter(name => !Object.hasOwn(config.rules ?? {}, name))
    console.log(`${relative(process.cwd(), path)}: ${names.length ? 'supplement ' + names.join(', ') : 'all rules configured by project'}`)
    if (!names.length) continue
    const key = names.join(',')
    if (!groups.has(key)) groups.set(key, { names, files: [] })
    groups.get(key).files.push(path)
  }
  for (const group of groups.values()) status = Math.max(status, await checkGroup(ESLint, group))
  return status
}

function lint(paths, selected) {
  const bundled = fileURLToPath(new URL('../assets/lint/eslint/', import.meta.url))
  const installed = dependencies(bundled)
  const config = ['eslint.config.mjs', 'rules.mjs']
  const workspace = cached(installed + config.map(file => hash(readFileSync(join(bundled, file)))).join(''), cwd => {
    for (const file of config) copyFileSync(join(bundled, file), join(cwd, file))
    cpSync(join(installed, 'node_modules'), join(cwd, 'node_modules'), { recursive: true })
  }, dir => existsSync(join(dir, 'node_modules/eslint/bin/eslint.js')) && config.every(name => existsSync(join(dir, name))))
  const overrides = Object.keys(rules).filter(name => !selected.includes(name)).flatMap(name => ['--rule', name + ':off'])
  return run(process.execPath, [
    join(workspace, 'node_modules/eslint/bin/eslint.js'),
    '--config', join(workspace, 'eslint.config.mjs'), '--exit-on-fatal-error', '--max-warnings', '0', ...overrides, '--', ...paths,
  ])
}

function structural(paths) {
  const project = paths[0] === '--project'
  if (project) paths.shift()
  const selected = paths[0]?.startsWith('--only=') ? paths.shift().slice(7).split(',') : Object.keys(rules)
  if (!paths.length || selected.some(name => !Object.hasOwn(rules, name))) {
    throw Error('Usage: node lint.mjs [--project] [--only=rule,...] <source-path> ...')
  }
  return project ? supplement(paths, selected) : lint(paths, selected)
}

const args = process.argv.slice(2)
try {
  process.exitCode = args.includes('--design') ? await design(args) : await structural(args)
} catch (error) {
  if (args.includes('--design')) process.exitCode = blocked(error)
  else {
    console.error(error.message)
    process.exitCode = 2
  }
}
