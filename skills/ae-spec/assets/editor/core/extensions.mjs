import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseFragment, serialize } from 'parse5'

const allowed = new Set(('div span p strong em small b i section article header footer h1 h2 h3 h4 ul ol li dl dt dd br hr ' +
  'table thead tbody tr th td button label input textarea select option details summary img ' +
  'svg g path rect circle ellipse line text tspan polygon polyline title desc').split(' '))
const attrs = new Set(('class role title alt type value name open checked selected disabled placeholder tabindex ' +
  'width height viewBox d fill stroke stroke-width fill-rule transform points cx cy r rx ry x y x1 y1 x2 y2 text-anchor font-size').split(' '))
const digest = data => createHash('sha256').update(data).digest('hex')

export function sanitize(source) {
  const root = parseFragment(source)
  function scrub(parent) {
    parent.childNodes = (parent.childNodes ?? []).filter(node => node.nodeName === '#text' || allowed.has(node.nodeName))
    for (const node of parent.childNodes) {
      if (!node.tagName) continue
      node.attrs = node.attrs.filter(attr => !attr.namespace && (
        /^aria-[a-z-]+$/.test(attr.name)
        || (attrs.has(attr.name) && (!['fill', 'stroke'].includes(attr.name) || !/[()\\]/.test(attr.value)))
        || (node.tagName === 'img' && attr.name === 'src' && /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(attr.value))
      ))
      scrub(node)
    }
  }
  scrub(root)
  return serialize(root)
}

export function inventory(root) {
  const dir = join(root, 'catalog')
  if (!existsSync(dir)) return []
  if (!lstatSync(dir).isDirectory()) throw Error('目录扩展位置无效')
  const files = readdirSync(dir).filter(name => /^[a-z0-9-]+\.js$/.test(name)).sort()
  if (files.length > 48) throw Error('目录扩展数量超出限制')
  return files.map(name => {
    const path = join(dir, name)
    const item = lstatSync(path)
    if (!item.isFile() || item.size > 64 * 1024) throw Error('目录扩展文件无效：' + name)
    const source = readFileSync(path)
    return { name, digest: digest(source), source }
  })
}

export function loadTrust(root) {
  const file = join(root, '.catalog-trust.json')
  if (!existsSync(file)) return {}
  if (!lstatSync(file).isFile()) throw Error('目录信任记录无效')
  return JSON.parse(readFileSync(file, 'utf8'))
}

export function executeExtension(entry, props = null, assets = {}) {
  // The digest approval is the trust boundary. The child deadline bounds rendering, not the permissions of trusted code.
  const moduleHref = JSON.stringify('data:text/javascript;base64,' + entry.source.toString('base64'))
  const script = `import extension from ${moduleHref};\n` + worker
  // Feed the module through stdin to avoid command-line limits on Windows.
  const result = spawnSync(process.execPath, ['--input-type=module', '-'], {
    cwd: process.cwd(), input: script.replace('/*REQUEST*/', () => JSON.stringify({ props, assets })),
    encoding: 'utf8', timeout: 2000, maxBuffer: 384 * 1024, windowsHide: true,
  })
  if (result.status !== 0 || result.error) throw Error('目录扩展运行失败：' + entry.name)
  let data
  try {
    data = JSON.parse(result.stdout)
  } catch {
    throw Error('目录扩展结果无效：' + entry.name)
  }
  if (props === null) {
    if (!/^(?:comp|chart)-[a-z0-9-]+$/.test(data.id) || typeof data.label !== 'string' || !data.label.trim()
      || !data.props || typeof data.props !== 'object' || Array.isArray(data.props)) {
      throw Error('目录扩展定义无效：' + entry.name)
    }
    return { id: data.id, label: data.label.slice(0, 80), props: data.props }
  }
  if (typeof data.html !== 'string') throw Error('render() 必须返回 HTML 或 SVG 字符串：' + entry.name)
  const safe = sanitize(data.html)
  if (!safe.trim()) throw Error('扩展没有可渲染的内容：' + entry.name)
  return safe
}

// Kept as a source string so only the child loads the approved module.
const worker = [
  'const request=/*REQUEST*/;',
  'if (!extension || typeof extension.render !== "function") throw Error("Expected render function");',
  'const {id,label,props={}} = extension;',
  'const html = request.props === null ? null : await extension.render(request.props,{asset: key => Object.hasOwn(request.assets,key) ? request.assets[key] : null});',
  'process.stdout.write(JSON.stringify(request.props === null ? {id,label,props} : {html}));',
].join('\n')
