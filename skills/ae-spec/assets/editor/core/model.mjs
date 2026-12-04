const identifier = /^[a-z0-9][a-z0-9-]{0,79}$/
const pageTypes = ['page', 'modal', 'left-drawer', 'right-drawer']
const limits = { pages: 60, elements: 400, annotations: 1000 }
export const ruleKeys = ['interaction', 'validation', 'state', 'permission', 'data']
export const annotationTypes = ['issue', 'suggestion', 'confirmation', 'todo']
export const severities = ['low', 'medium', 'high', 'critical']
export const newId = () => globalThis.crypto.randomUUID()
export const clone = value => JSON.parse(JSON.stringify(value))
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
))

export function newSpec(title) {
  return {
    schemaVersion: 1, revision: 0, title, startPage: 'home', assets: {}, annotations: [],
    pages: [{ id: 'home', name: '首页', type: 'page', width: 1280, height: 800, elements: [] }],
  }
}

export function assetPath(value) {
  return typeof value === 'string' && /^assets\/[a-z0-9_-][a-z0-9_.-]*\.(png|jpe?g|webp|gif|mp4|webm|mp3|ogg|wav)$/i.test(value)
}

function claim(ids, value, message) {
  if (!identifier.test(value ?? '') || ids.has(value)) throw Error(message)
  ids.add(value)
}

function size(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
}

export function validateSpec(spec) {
  if (!object(spec) || spec.schemaVersion !== 1 || !Number.isSafeInteger(spec.revision) || spec.revision < 0
    || typeof spec.title !== 'string' || !spec.title.trim() || spec.title.length > 200
    || !Array.isArray(spec.pages) || !spec.pages.length || spec.pages.length > limits.pages
    || !object(spec.assets) || !Array.isArray(spec.annotations) || spec.annotations.length > limits.annotations) {
    throw Error('规格文件格式不正确')
  }
  if (Object.entries(spec.assets).some(([key, value]) => !identifier.test(key) || !assetPath(value))) throw Error('素材须使用工作区内的受支持文件')
  const pageIds = new Set()
  const elementIds = new Set()
  const links = []
  for (const page of spec.pages) {
    claim(pageIds, page.id, '页面 ID 不合法或重复')
    if (!pageTypes.includes(page.type) || typeof page.name !== 'string' || !page.name.trim()
      || !size(page.width, 100, 3840) || !size(page.height, 100, 3840)
      || !Array.isArray(page.elements) || page.elements.length > limits.elements) throw Error('页面定义无效')
    for (const element of page.elements) {
      claim(elementIds, element.id, '组件 ID 不合法或重复')
      if (!identifier.test(element.component ?? '') || !object(element.props)
        || !size(element.x, -3840, 7680) || !size(element.y, -3840, 7680)
        || !size(element.width, 12, 7680) || !size(element.height, 12, 7680)
        || (element.group != null && !identifier.test(element.group))
        || !Array.isArray(element.hotspots) || element.hotspots.length > 24) throw Error('组件定义无效')
      const hotspots = new Set()
      for (const hotspot of element.hotspots) {
        claim(hotspots, hotspot.id, '热区 ID 不合法或重复')
        if (typeof hotspot.label !== 'string' || !hotspot.label.trim()
          || !['navigate', 'back', 'close'].includes(hotspot.action)
          || !size(hotspot.x, 0, 100) || !size(hotspot.y, 0, 100)
          || !size(hotspot.width, 1, 100) || !size(hotspot.height, 1, 100)
          || hotspot.x + hotspot.width > 100 || hotspot.y + hotspot.height > 100) throw Error('热区定义无效')
        if (hotspot.action === 'navigate') links.push(hotspot.target)
      }
    }
  }
  if (!spec.pages.some(page => page.id === spec.startPage && page.type === 'page')
    || links.some(id => !pageIds.has(id))) throw Error('起始页或跳转目标无效')
  const annotationIds = new Set()
  for (const item of spec.annotations) {
    claim(annotationIds, item.id, '批注 ID 不合法或重复')
    if (!identifier.test(item.pageId ?? '') || (item.elementId != null && !identifier.test(item.elementId))
      || !annotationTypes.includes(item.type) || !severities.includes(item.severity)
      || !['open', 'closed'].includes(item.status) || typeof item.text !== 'string' || !item.text.trim()
      || item.text.length > 2000) throw Error('批注定义无效')
  }
  return spec
}

export function annotationTarget(spec, item) {
  const page = spec.pages.find(page => page.id === item.pageId)
  return { page, element: page?.elements.find(el => el.id === item.elementId),
    orphan: !page || (!!item.elementId && !page.elements.some(el => el.id === item.elementId)) }
}

export function resizeBox(box, handle, dx, dy, minimum = 12) {
  if (handle.includes('w')) dx = Math.min(dx, box.width - minimum)
  if (handle.includes('n')) dy = Math.min(dy, box.height - minimum)
  if (handle.includes('e')) dx = Math.max(dx, minimum - box.width)
  if (handle.includes('s')) dy = Math.max(dy, minimum - box.height)
  return {
    x: box.x + (handle.includes('w') ? dx : 0),
    y: box.y + (handle.includes('n') ? dy : 0),
    width: box.width + (handle.includes('e') ? dx : handle.includes('w') ? -dx : 0),
    height: box.height + (handle.includes('s') ? dy : handle.includes('n') ? -dy : 0),
  }
}

export function selectionBounds(elements) {
  const x = Math.min(...elements.map(el => el.x))
  const y = Math.min(...elements.map(el => el.y))
  return { x, y, width: Math.max(...elements.map(el => el.x + el.width)) - x,
    height: Math.max(...elements.map(el => el.y + el.height)) - y }
}

export function expandGrouping(elements, ids) {
  const groups = new Set(elements.filter(el => ids.includes(el.id) && el.group).map(el => el.group))
  return elements.filter(el => ids.includes(el.id) || groups.has(el.group)).map(el => el.id)
}
