import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { readFileSync, realpathSync } from 'node:fs'
import { diagnostic, dependencies, hash } from './lint-report.mjs'
import { runDesign } from './lint-run.mjs'
import { inspect, messages } from './lint-ui.mjs'

const assets = fileURLToPath(new URL('../assets/lint/eslint/', import.meta.url))
const equivalents = { REACT006: 'react/no-array-index-key', VUE003: 'vue/no-side-effects-in-computed-properties',
  REACT003: 'react-hooks/set-state-in-render', VUE004: 'vue/no-setup-props-reactivity-loss' }
const plugin = { rules: {} }
const cache = new WeakMap()
for (const id of Object.keys(messages)) {
  plugin.rules[id] = {
    meta: { type: 'problem', schema: [] },
    create(context) {
      const source = context.sourceCode
      return { 'Program:exit'(program) {
        if (!cache.has(source)) cache.set(source, inspect(program, source, context.filename))
        for (const hit of cache.get(source).get(id) ?? []) {
          context.report({ node: hit.node, message: messages[id] })
        }
      } }
    },
  }
}
function standalone(load) {
  const script = load('@typescript-eslint/parser')
  const vue = load('vue-eslint-parser')
  return { overrideConfigFile: true, ignore: false, overrideConfig: [
    { files: ['**/*.{js,cjs,mjs,jsx}'], languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } },
    { files: ['**/*.{ts,tsx,mts,cts}'], languageOptions: { parser: script } },
    { files: ['**/*.vue'], languageOptions: { parser: vue, parserOptions: { parser: { js: 'espree', ts: script, tsx: script } } } },
  ] }
}
function selected(ids, rules) {
  return ids.filter(id => !Object.hasOwn(rules, `design/${id}`) && !Object.hasOwn(rules, equivalents[id]))
}
function normalize(result, path, text) {
  const lines = text.split(/\r?\n/)
  const hits = result.messages.filter(m => m.fatal || m.ruleId?.startsWith('design/'))
  return hits.map(m => {
    const rule = m.fatal ? 'PARSER000' : m.ruleId.slice(7)
    const line = m.line ?? 1
    return diagnostic({ rule, level: m.fatal ? 'blocked' : 'review', path, line, member: 'script',
      shape: lines[line - 1]?.trim(), message: m.fatal ? 'The project parser could not analyze this file.' : messages[rule],
      evidence: { column: m.column, endLine: m.endLine } })
  })
}
async function prepare(options, inputs) {
  const { disabled = [] } = options.config
  if (!Array.isArray(disabled) || Object.keys(options.config).some(k => k !== 'disabled')) throw Error('Expected disabled rule list.')
  for (const rule of [...options.only, ...options.skip, ...disabled]) if (!Object.hasOwn(messages, rule)) throw Error('Unknown design rule')
  const ids = (options.only.length ? options.only : Object.keys(messages)).filter(id => ![...disabled, ...options.skip].includes(id))
  const cwd = realpathSync.native(process.cwd())
  const load = createRequire(join(options.project ? cwd : dependencies(assets), 'package.json'))
  const ESLint = await load('eslint').loadESLint({ useFlatConfig: true })
  const config = { cwd, ...(options.project ? {} : standalone(load)) }
  const base = new ESLint(config)
  const groups = new Map()
  const settings = new Map()
  async function runner(path) {
    const filePath = join(inputs.root, path)
    const effective = await base.calculateConfigForFile(filePath)
    if (!effective || await base.isPathIgnored(filePath)) throw Error(`Not scanned by ESLint: ${path}`)
    const missing = selected(ids, effective.rules ?? {})
    settings.set(path, hash(JSON.stringify([effective.rules, effective.languageOptions?.parser?.meta])))
    const key = `${Boolean(effective.plugins?.design)}:${missing.join(',')}`
    if (!groups.has(key)) {
      const rules = Object.fromEntries(missing.map(id => [`design/${id}`, 'warn']))
      if (missing.length && effective.plugins?.design) throw Error(`Conflicting ESLint plugin namespace for ${path}`)
      const plugins = missing.length ? { design: plugin } : {}
      const overrideConfig = [...config.overrideConfig ?? [], { plugins, rules }]
      groups.set(key, new ESLint({ ...config, overrideConfig }))
    }
    return { runner: groups.get(key), missing }
  }
  const runners = new Map()
  for (const path of new Set([...inputs.current.keys(), ...inputs.previous?.keys() ?? []])) runners.set(path, await runner(path))
  async function unit(path, bytes) {
    const text = bytes.toString('utf8')
    const { runner, missing } = runners.get(path)
    const [result] = await runner.lintText(text, { filePath: join(inputs.root, path), warnIgnored: false })
    if (!result) throw Error(`Missing ESLint result for ${path}`)
    return { findings: normalize(result, path, text).filter(hit => hit.level === 'blocked' || missing.includes(hit.rule)) }
  }
  async function scan(files) {
    const findings = []
    for (const [path, bytes] of files) findings.push(...(await unit(path, bytes)).findings)
    return findings
  }
  const version = [ESLint.version, hash(readFileSync(join(assets, 'package-lock.json'))), [...new Set(settings.values())].sort()]
  return { scan, unit, version }
}
export function design(args) {
  return runDesign(args, { supported: /\.(?:[cm]?[jt]s|[jt]sx|vue)$/, prepare })
}
