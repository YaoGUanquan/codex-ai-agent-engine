import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import qrcode from 'qrcode-generator'
import { assetPath, escapeHtml, validateSpec } from './model.mjs'
import { executeExtension, inventory, loadTrust } from './extensions.mjs'
import { renderBuiltin } from './catalog.mjs'

const builtins = JSON.parse(readFileSync(new URL('./catalog-index.json', import.meta.url), 'utf8'))
const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' }
const hash = data => createHash('sha256').update(data).digest('hex')
qrcode.stringToBytes = text => Array.from(Buffer.from(text))

function renderQRCode(value, label) {
  const input = String(value)
  if (!input || Buffer.byteLength(input) > 1024) throw Error('二维码内容须为 1 到 1024 个 UTF-8 字节')
  const code = qrcode(0, 'M')
  code.addData(input, 'Byte')
  code.make()
  const size = code.getModuleCount()
  let path = ''
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (code.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1Z`
    }
  }
  return `<svg role="img" aria-label="${escapeHtml(label)}" viewBox="0 0 ${size + 8} ${size + 8}" width="100%" height="100%"><rect width="100%" height="100%" fill="white"/><path d="${path}" fill="black" shape-rendering="crispEdges"/></svg>`
}

export function atomicWrite(file, data) {
  const temp = file + '.' + randomUUID()
  writeFileSync(temp, data, { flag: 'wx' })
  renameSync(temp, file)
}

export const toJSON = value => JSON.stringify(value, null, 2) + '\n'
export const writeJSON = (file, value) => atomicWrite(file, toJSON(value))

export function readSpec(root) {
  const path = join(root, 'spec.json')
  const info = lstatSync(path)
  if (!info.isFile() || info.size > 2 * 1024 * 1024) throw Error('规格文件不可读或超过 2 MiB')
  return validateSpec(JSON.parse(readFileSync(path, 'utf8')))
}

export function saveSpec(root, next) {
  const current = readSpec(root)
  if (next.revision !== current.revision) {
    const error = Error('有另一处编辑已保存。请保留本地修改后重新加载。')
    error.status = 409
    throw error
  }
  const spec = validateSpec({ ...next, revision: current.revision + 1 })
  const data = toJSON(spec)
  if (Buffer.byteLength(data) > 2 * 1024 * 1024) throw Error('规格文件超过 2 MiB')
  atomicWrite(join(root, 'spec.json'), data)
  return spec
}

export function assetsFor(root, spec) {
  const files = Object.create(null)
  const urls = Object.create(null)
  let bytes = 0
  for (const [id, name] of Object.entries(spec.assets)) {
    if (!assetPath(name)) throw Error('素材路径不受支持')
    const file = join(root, name)
    if (realpathSync(file) !== resolve(file) || !lstatSync(file).isFile()) throw Error('素材须为工作区内的普通文件')
    bytes += lstatSync(file).size
    if (bytes > 32 * 1024 * 1024) throw Error('素材总大小超过 32 MiB')
    const data = readFileSync(file)
    files[name] = data
    urls[id] = 'data:' + mime[extname(name).toLowerCase()] + ';base64,' + data.toString('base64')
  }
  return { files, urls }
}

export function workspace(root, { strict = false } = {}) {
  const spec = readSpec(root)
  const trust = loadTrust(root)
  const extensions = inventory(root)
  const entries = new Map(builtins.map(entry => [entry.id, { ...entry, props: {} }]))
  const statuses = []
  const active = new Set()
  for (const file of extensions) {
    const approved = trust[file.name] === file.digest
    const info = { name: file.name, digest: file.digest, status: approved ? 'ready' : 'requires-trust' }
    statuses.push(info)
    if (!approved) continue
    try {
      const data = executeExtension(file)
      if (active.has(data.id)) throw Error('自定义组件 ID 重复')
      active.add(data.id)
      entries.set(data.id, { ...data, file })
    } catch (error) {
      info.status = 'failed'
      info.message = error.message
      if (strict) throw error
    }
  }
  if (strict && statuses.some(item => item.status !== 'ready')) throw Error('完成所有目录扩展的确认或移除后再导出')
  let assets
  try {
    assets = assetsFor(root, spec)
  } catch (error) {
    if (strict) throw error
    assets = { files: {}, urls: {}, error: '检查素材映射和工作区中的文件' }
  }
  const fingerprint = hash(toJSON({
    spec, assets: Object.entries(assets.files).map(([name, data]) => [name, hash(data)]),
    extensions: statuses.map(({ name, digest, status }) => [name, digest, status]),
  }))
  const catalogue = [...entries.values()].map(({ file: _, ...entry }) => entry)
  function render(element, assetOverride) {
    const entry = entries.get(element.component)
    if (!entry) throw Error('无法找到组件：' + element.component)
    const props = { ...entry.props, ...element.props }
    const urls = assetOverride ?? assets.urls
    return entry.file ? executeExtension(entry.file, props, urls)
      : renderBuiltin(entry, props, { asset: id => urls[id], qrcode: renderQRCode })
  }
  return { spec, catalogue, statuses, assets, fingerprint, render }
}

export function approveExtension(root, name, fingerprint) {
  const entry = inventory(root).find(file => file.name === name && file.digest === fingerprint)
  if (!entry) throw Error('扩展已变更，请重新查看当前摘要')
  // Refuse the digest unless the operator specifically selected this exact source.
  executeExtension(entry)
  writeJSON(join(root, '.catalog-trust.json'), { ...loadTrust(root), [name]: fingerprint })
  return name
}
