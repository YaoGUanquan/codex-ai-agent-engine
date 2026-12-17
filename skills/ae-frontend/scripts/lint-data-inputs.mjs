import { spawnSync } from 'node:child_process'
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'

const defaults = /\.(?:java|sql|xml)$/
const omit = new Set(['.git', '.gradle', 'node_modules', 'target', 'build'])
const maxFile = 4 * 1024 * 1024
const maxTotal = 96 * 1024 * 1024

export function inside(path, scopes) {
  return scopes.some(scope => !scope || path === scope || path.startsWith(`${scope}/`))
}

export function rootPath(root, path) {
  const name = relative(root, resolve(root, path))
  if (isAbsolute(name) || name === '..' || name.startsWith(`..${sep}`)) throw Error('Input is outside the project root')
  if (name.split(sep).includes('.git')) throw Error('Git metadata cannot be scanned')
  return name.split(sep).join('/')
}

function git(cwd, args, optional = false, input, engine) {
  const result = engine ? engine.git(cwd, args, input) : spawnSync('git', ['--no-optional-locks', ...args], {
    cwd, input, timeout: 30_000, maxBuffer: input ? maxTotal + 8 * 1024 * 1024 : 16 * 1024 * 1024,
  })
  if (!result.error && result.status === 0) return result.stdout
  if (optional && (result.error?.code === 'ENOENT' || result.status === 128)) return null
  throw Error(`Git failed to read ${args[0] === 'rev-parse' ? 'the baseline revision' : 'the scoped inputs'}`)
}

function gitPaths(cwd, scopes, engine) {
  return git(cwd, ['--literal-pathspecs', 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...scopes.map(scope => scope || '.')], false, undefined, engine)
    .toString('utf8').split('\0').filter(Boolean)
}

function walk(root, scopes) {
  const inputs = new Set()
  function visit(path) {
    const absolute = resolve(root, path)
    const stat = lstatSync(absolute, { throwIfNoEntry: false })
    if (!stat) return
    if (stat.isSymbolicLink()) throw Error(`Symbolic link in input scope ${JSON.stringify(path)}`)
    if (!stat.isDirectory()) {
      if (stat.isFile()) inputs.add(path)
      return
    }
    for (const name of readdirSync(absolute)) if (!omit.has(name)) visit([path, name].filter(Boolean).join('/'))
  }
  scopes.forEach(visit)
  return inputs
}

function currentFile(root, path) {
  const absolute = resolve(root, path)
  const stat = lstatSync(absolute, { throwIfNoEntry: false })
  if (!stat) return null
  const canonical = realpathSync(absolute)
  if (!stat.isFile() || canonical !== absolute) throw Error(`Expected a regular input ${JSON.stringify(path)}`)
  if (stat.size > maxFile) throw Error(`Input exceeds size limit ${JSON.stringify(path)}`)
  return readFileSync(absolute)
}

function selected(path, scopes, excludes, supported) {
  return supported.test(path) && inside(path, scopes) && !inside(path, excludes)
}

function gitBlobs(root, ids, engine) {
  if (!ids.length) return new Map()
  const objectIds = [...new Set(ids)]
  const input = `${objectIds.join('\n')}\n`
  const metadata = git(root, ['cat-file', '--batch-check'], false, input, engine).toString('ascii').trimEnd().split('\n')
  let total = 0
  const lengths = metadata.map((line, index) => {
    const [id, type, bytes] = line.split(' ')
    const length = Number(bytes)
    if (id !== objectIds[index] || type !== 'blob' || !Number.isSafeInteger(length)) throw Error('Expected a baseline Git blob')
    total += length
    if (length > maxFile || total > maxTotal) throw Error('Baseline input size limit exceeded')
    return length
  })
  if (lengths.length !== objectIds.length) throw Error('Incomplete baseline Git metadata')
  const data = git(root, ['cat-file', '--batch'], false, input, engine)
  const blobs = new Map()
  let cursor = 0
  for (const [index, id] of objectIds.entries()) {
    const headerEnd = data.indexOf(10, cursor)
    const bodyEnd = headerEnd + 1 + lengths[index]
    if (data.toString('ascii', cursor, headerEnd) !== metadata[index] || data[bodyEnd] !== 10)
      throw Error('Incomplete baseline Git blob')
    blobs.set(id, data.subarray(headerEnd + 1, bodyEnd))
    cursor = bodyEnd + 1
  }
  return blobs
}

function load(root, paths, read) {
  const result = new Map()
  let total = 0
  for (const path of [...new Set(paths)].sort()) {
    if (rootPath(root, path) !== path) throw Error('Invalid input path')
    const content = read(path)
    if (content === null) continue
    total += content.length
    if (content.length > maxFile || total > maxTotal) throw Error('Input size limit exceeded')
    result.set(path, content)
  }
  return result
}

function gitBaseline(root, revision, scopes, excludes, supported, engine) {
  const commit = git(root, ['rev-parse', '--verify', '--end-of-options', `${revision}^{commit}`], false, undefined, engine).toString('utf8').trim()
  if (!/^[a-f0-9]{40,64}$/.test(commit)) throw Error('Invalid baseline revision')
  const treeScopes = scopes.includes('') ? [] : scopes
  const entries = git(root, ['--literal-pathspecs', 'ls-tree', '-rz', commit, '--', ...treeScopes], false, undefined, engine)
    .toString('utf8').split('\0').filter(Boolean)
  const blobs = new Map()
  for (const entry of entries) {
    const boundary = entry.indexOf('\t')
    const path = entry.slice(boundary + 1)
    if (!selected(path, scopes, excludes, supported)) continue
    const header = /^100[67][45][45] blob ([a-f0-9]{40,64})$/.exec(entry.slice(0, boundary))
    if (!header) throw Error(`Expected a regular baseline input ${JSON.stringify(path)}`)
    blobs.set(path, header[1])
  }
  const contents = gitBlobs(root, [...blobs.values()], engine)
  const files = load(root, blobs.keys(), path => contents.get(blobs.get(path)))
  files.gitObjects = blobs
  return files
}

export function readInputs(cwd, paths, context, exclude, revision, supported = defaults, engine) {
  const checkout = git(cwd, ['rev-parse', '--show-toplevel'], true, undefined, engine)
  if (revision && !checkout) throw Error('A Git baseline requires a repository')
  const root = checkout ? realpathSync.native(checkout.toString('utf8').trimEnd()) : cwd
  const resolveScopes = values => [...new Set(values.map(path => rootPath(root, resolve(cwd, path))))].sort()
  const primary = resolveScopes(paths)
  const auxiliary = resolveScopes(context)
  const excludes = resolveScopes(exclude)
  const scopes = [...new Set([...primary, ...auxiliary])]
  const pathsHere = checkout ? gitPaths(root, scopes, engine) : walk(root, scopes)
  const current = load(root, [...pathsHere].filter(path => selected(path, scopes, excludes, supported)), path => currentFile(root, path))
  const previous = revision ? gitBaseline(root, revision, scopes, excludes, supported, engine) : null
  return { root, primary, auxiliary, excludes, current, previous }
}
