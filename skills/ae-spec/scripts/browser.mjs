import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, rmSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

function npmBin(name, explicit) {
  const directories = (process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':')
  const candidates = explicit ? [explicit] : directories.filter(isAbsolute).flatMap(dir => [
    name === 'slipwing' ? join(dir, 'node_modules', name, 'bin', 'workflow.js')
      : join(dir, 'node_modules', '@playwright', 'cli', 'playwright-cli.js'),
    ...(process.platform === 'win32' ? [] : [join(dir, name)]),
  ])
  for (const path of candidates) {
    if (isAbsolute(path) && existsSync(path) && lstatSync(path).isFile()) return realpathSync(path)
    if (isAbsolute(path) && existsSync(path) && lstatSync(path).isSymbolicLink()) return realpathSync(path)
  }
  return null
}

function call(executable, args, cwd) {
  const isJS = /\.(?:m?js|cjs)$/.test(executable)
  const result = spawnSync(isJS ? process.execPath : executable, isJS ? [executable, ...args] : args, {
    cwd, windowsHide: true, timeout: 30_000, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024,
  })
  if (result.status !== 0) throw Error('Browser command failed')
  return result.stdout
}

export function slipwing({ platform = process.platform, arch = process.arch, nodeVersion = process.versions.node, executable, invoke = call } = {}) {
  const [major, minor] = nodeVersion.split('.').map(Number)
  if (platform !== 'win32' || arch !== 'x64' || major < 22 || (major === 22 && minor < 13)) return null
  const path = npmBin('slipwing', executable ?? process.env.AE_SLIPWING_BIN)
  if (!path) return null
  try {
    if (JSON.parse(invoke(path, ['--version'])).data?.version !== '0.5.0') return null
  } catch {
    return null
  }
  const session = 'browser-check-' + randomUUID()
  const cli = (...args) => {
    const result = JSON.parse(invoke(path, ['browser', '--session', session, '--json', ...args]))
    if (!result.success) throw Error('Slipwing operation failed')
    return result.data
  }
  return {
    name: 'slipwing', version: '0.5.0', open: url => cli('open', url),
    snapshot: () => cli('snapshot').snapshot, click: selector => cli('click', selector),
    fill: (selector, value) => cli('fill', selector, value), screenshot: path => cli('screenshot', path), close: () => cli('close'),
  }
}

export function playwrightCli({ executable, invoke = call } = {}) {
  const path = npmBin('playwright-cli', executable ?? process.env.AE_PLAYWRIGHT_CLI_BIN)
  if (!path) return null
  let version
  try {
    version = invoke(path, ['--version']).match(/\b\d+\.\d+\.\d+\b/)?.[0]
    if (!version) return null
  } catch {
    return null
  }
  const session = '-s=browser-check-' + randomUUID()
  let dir
  const cli = (...args) => invoke(path, [session, ...args], dir)
  const fullPath = item => resolve(dir, item)
  return {
    name: 'playwright', version,
    open: url => {
      if (new URL(url).protocol === 'file:') throw Error('Use the project browser runner for file URLs')
      dir = mkdtempSync(join(tmpdir(), 'prototype-browser-'))
      return cli('open', url)
    },
    snapshot: () => {
      const result = cli('snapshot', '--raw')
      const match = result.match(/\[Snapshot\]\(([^)]+)\)/)
      return match && existsSync(fullPath(match[1])) ? readFileSync(fullPath(match[1]), 'utf8') : result
    },
    click: selector => cli('click', selector), fill: (selector, value) => cli('fill', selector, value),
    screenshot: path => cli('screenshot', '--filename=' + path),
    close: () => {
      if (!dir) return
      cli('close')
      rmSync(dir, { recursive: true })
      dir = null
    },
  }
}

function urlFor(input, allowRemote) {
  const url = new URL(input)
  if (url.username || url.password || url.search || !['file:', 'http:', 'https:'].includes(url.protocol)) throw Error('Use a local fixture URL without credentials or query parameters')
  if (url.protocol === 'file:') {
    if (url.hostname || !lstatSync(fileURLToPath(url)).isFile()) throw Error('Use a local fixture file')
  } else if (!allowRemote && !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)) {
    throw Error('Remote browser target needs explicit authorization and isolation')
  }
  return url.href
}

export async function verifyBrowser(config, providers = { slipwing, playwright: playwrightCli }) {
  const choice = config.tool ?? 'auto'
  if (!['auto', 'slipwing', 'playwright'].includes(choice) || !Array.isArray(config.steps)
    || !config.steps.some(step => step.action === 'expectText')) throw Error('Select a browser and supply an observed page assertion')
  if (config.steps.some(step => !['expectText', 'click', 'fill', 'screenshot'].includes(step.action)
    || (step.action === 'expectText' && (typeof step.text !== 'string' || !step.text))
    || (['click', 'fill'].includes(step.action) && (typeof step.target !== 'string' || !step.target || step.target.startsWith('-')))
    || (step.action === 'fill' && typeof step.value !== 'string')
    || (step.action === 'screenshot' && !/^[a-z0-9-]+\.png$/i.test(step.name ?? '')))) throw Error('Invalid browser check step')
  const url = urlFor(config.url, config.authorizedRemote === true)
  const result = { schemaVersion: 1, status: 'blocked', tool: null, steps: [], startup: [], cleanup: null }
  for (const name of choice === 'auto' ? ['slipwing', 'playwright'] : [choice]) {
    const browser = providers[name]?.()
    if (!browser) {
      result.startup.push({ tool: name, status: 'unavailable' })
      continue
    }
    let started = false
    try {
      await browser.open(url)
      started = true
      result.tool = { name: browser.name, version: browser.version }
      for (const [index, step] of config.steps.entries()) {
        const evidence = { action: step.action, index: index + 1, status: 'failed' }
        result.steps.push(evidence)
        if (step.action === 'expectText') {
          if (!(await browser.snapshot()).includes(step.text)) throw Error('Page assertion failed')
        } else if (step.action === 'click') {
          await browser.click(step.target)
        } else if (step.action === 'fill') {
          await browser.fill(step.target, step.value)
        } else if (step.action === 'screenshot') {
          if (config.syntheticEvidence !== true || !config.outputDir) throw Error('Screenshots require a synthetic fixture and output directory')
          await browser.screenshot(join(config.outputDir, step.name))
          evidence.artifact = basename(step.name)
        }
        evidence.status = 'passed'
      }
      result.status = 'passed'
    } catch {
      if (started) result.status = 'failed'
      else result.startup.push({ tool: name, status: 'launch-failed' })
    } finally {
      try {
        await browser.close()
        result.cleanup = 'passed'
      } catch {
        result.cleanup = 'failed'
        if (result.status === 'passed') result.status = 'blocked'
      }
    }
    if (started || result.cleanup === 'failed') break
  }
  return result
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const [file, output, ...extra] = process.argv.slice(2)
    if (!file || !output || extra.length) throw Error('Usage: node browser.mjs <scenario.json> <browser-report.json>')
    const outputPath = resolve(output)
    const root = realpathSync(process.cwd())
    const outputRelative = relative(root, outputPath)
    if (outputRelative === '..' || outputRelative.startsWith('..' + sep) || isAbsolute(outputRelative)) throw Error('Use an output path inside the current directory')
    mkdirSync(dirname(outputPath), { recursive: true })
    const rel = relative(root, realpathSync(dirname(outputPath)))
    if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) throw Error('Output path escapes the current directory')
    const config = JSON.parse(readFileSync(file, 'utf8'))
    const outputDir = join(dirname(outputPath), 'browser-' + randomUUID())
    mkdirSync(outputDir)
    const report = await verifyBrowser({ ...config, outputDir })
    writeFileSync(outputPath, JSON.stringify({ ...report, evidenceDir: basename(outputDir) }, null, 2) + '\n', { flag: 'wx' })
    console.log(JSON.stringify({ status: report.status, tool: report.tool }))
    process.exitCode = { passed: 0, failed: 1, blocked: 2 }[report.status]
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}
