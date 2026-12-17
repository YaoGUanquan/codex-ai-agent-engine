import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { cached, hash } from './lint-report.mjs'

export class EngineError extends Error {}
const assets = fileURLToPath(new URL('../assets/lint/', import.meta.url))
const names = { incremental: 'design-lint-incremental', 'sql-compare': 'design-lint-sql-compare' }
const cacheRoot = join(homedir(), '.cache', 'design-lint')

function binary(name) {
  const source = join(assets, name)
  const stamp = hash([name, process.platform, process.arch, ...['Cargo.toml', 'Cargo.lock', 'src/main.rs']
    .map(file => hash(readFileSync(join(source, file))))].join('/'))
  const executable = names[name] + (process.platform === 'win32' ? '.exe' : '')
  const relative = join('target', 'release', executable)
  return { source, stamp, relative, path: join(cacheRoot, hash(stamp), relative) }
}

export function buildEngine(name) {
  if (!Object.hasOwn(names, name)) throw new EngineError('Build incremental or sql-compare.')
  const { source, stamp, relative } = binary(name)
  const destination = cached(stamp, cwd => {
    cpSync(source, cwd, { recursive: true, filter: path => path !== join(source, 'target') })
    const result = spawnSync('cargo', ['build', '--release', '--locked', '--target-dir', join(cwd, 'target')],
      { cwd, stdio: 'inherit', timeout: 240_000, windowsHide: true })
    if (result.status !== 0) throw new EngineError('Rust engine build failed. Check Cargo, compiler and registry access.')
  }, dir => existsSync(join(dir, relative)))
  const path = join(destination, relative)
  if (!existsSync(path)) throw new EngineError('Rust build did not produce the expected executable.')
  return path
}

export function rustEngine(name) {
  const { path, stamp, relative } = binary(name)
  const executable = existsSync(path) ? path : join(cacheRoot, hash(`${stamp}/recovered`), relative)
  if (!existsSync(executable)) throw new EngineError(`Rust ${name} is unavailable. Build it with lint-engine.mjs build ${name}.`)
  call(executable, ['--protocol'], null, 1024, 'protocol', '1')
  return executable
}

function call(path, args, input, maxBuffer, operation, expected) {
  const result = spawnSync(path, args, { input, maxBuffer, timeout: 35_000, windowsHide: true })
  if (result.error || result.status !== 0 || (expected && result.stdout.toString().trim() !== expected)) {
    throw new EngineError(`Rust ${operation} failed.`)
  }
  return result.stdout
}

export function rustRequest(path, request, buffers = [], rawLimit) {
  const header = Buffer.from(JSON.stringify(request) + '\n')
  const input = buffers.length ? Buffer.concat([header, ...buffers]) : header
  const output = call(path, [], input, rawLimit ?? 64 * 1024 * 1024, request.op)
  if (rawLimit) return output
  try { return JSON.parse(output) } catch { throw new EngineError(`Rust ${request.op} returned invalid data.`) }
}

export function incremental() {
  const path = rustEngine('incremental')
  const request = (value, buffers, limit) => rustRequest(path, value, buffers, limit)
  return {
    stamp: binary('incremental').stamp,
    git(root, args, input = '') {
      const limit = input ? 104 * 1024 * 1024 + 128 : 16 * 1024 * 1024
      const output = request({ op: 'git', root, args, input }, [], limit)
      const boundary = output.indexOf(10)
      if (boundary < 0) throw new EngineError('Rust Git returned invalid data.')
      const code = output.toString('ascii', 0, boundary).trim()
      return { status: code === 'null' ? null : Number(code), stdout: output.subarray(boundary + 1),
        error: code === 'null' ? { code: 'ENOENT' } : undefined }
    },
    fingerprints(files) {
      if (files.gitObjects) return Object.fromEntries([...files.gitObjects].map(([name, id]) => [name, `git:${id}`]))
      if (!files.size) return {}
      const buffers = [...files.values()]
      const keys = request({ op: 'fingerprint', lengths: buffers.map(buffer => buffer.length) }, buffers)
      if (!Array.isArray(keys) || keys.length !== files.size || keys.some(key => !/^[a-f0-9]{64}$/.test(key))) {
        throw new EngineError('Rust fingerprints returned invalid data.')
      }
      return Object.fromEntries([...files.keys()].map((name, index) => [name, keys[index]]))
    },
    inventory: (current, previous) => request({ op: 'inventory', current, previous }),
    load: slot => request({ op: 'load', dir: join(cacheRoot, 'results-v1'), slot }),
    save: (slot, entries) => request({ op: 'save', dir: join(cacheRoot, 'results-v1'), slot, entries }),
    compare(current, previous) {
      const shape = ({ identity, level, metrics }) => ({ identity, level, metrics })
      const { states, resolved } = request({ op: 'compare', current: current.map(shape), previous: previous.map(shape) })
      if (states?.length !== current.length || states.some(state => !['new', 'worsened', 'history'].includes(state)) ||
          !Array.isArray(resolved) || resolved.some(i => !Number.isInteger(i) || i < 0 || i >= previous.length)) {
        throw new EngineError('Rust comparison returned invalid data.')
      }
      return { findings: current.map((item, index) => ({ ...item, state: states[index] })),
        resolved: resolved.map(i => ({ ...previous[i], state: 'resolved' })) }
    },
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (process.argv.length !== 4 || process.argv[2] !== 'build') throw new EngineError('Usage: node lint-engine.mjs build incremental|sql-compare')
    console.log(buildEngine(process.argv[3]))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}
