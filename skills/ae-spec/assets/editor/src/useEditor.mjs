import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { clone, expandGrouping, newId, resizeBox, selectionBounds } from '../core/model.mjs'

const pageTypes = { page: '页面', modal: '弹窗', 'left-drawer': '左抽屉', 'right-drawer': '右抽屉' }
const request = async (route, value) => {
  const response = await fetch('/prototype-api/' + route, value === undefined ? {} : {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-prototype-editor': '1' }, body: JSON.stringify(value),
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error)
  return data
}

export function useEditor() {
  const spec = ref(null), catalogue = ref([]), extensions = ref([]), assetError = ref('')
  const pageId = ref(''), selection = ref([]), panel = ref('properties'), search = ref('')
  const canvas = ref(null), marquee = ref(null), guides = ref([]), zoom = ref(1)
  const previous = ref([]), future = ref([]), error = ref(''), saveError = ref(''), saving = ref(false), dirty = ref(false)
  const page = computed(() => spec.value?.pages.find(item => item.id === pageId.value) ?? spec.value?.pages[0])
  const element = computed(() => page.value?.elements.find(item => selection.value.length === 1 && item.id === selection.value[0]))
  const html = ref({})
  let persistentRevision = null, saveTimer, renderTimer, renderGeneration = 0, stateGeneration = 0, gesture, clipboard

  async function refresh() {
    try {
      const { spec: loaded, catalogue: items, statuses, assetError: message } = await request('workspace')
      catalogue.value = items
      extensions.value = statuses
      assetError.value = message ?? ''
      if (spec.value === null) {
        spec.value = loaded
        pageId.value = loaded.startPage
        persistentRevision = loaded.revision
      }
      scheduleRender()
    } catch (failure) {
      error.value = failure.message
    }
  }

  function scheduleRender() {
    clearTimeout(renderTimer)
    const generation = ++renderGeneration
    renderTimer = setTimeout(async () => {
      if (!page.value) return
      const elements = page.value.elements.map(({ id, component, props }) => ({ id, component, props }))
      try {
        const result = await request('render', { elements })
        if (generation !== renderGeneration) return
        html.value = Object.fromEntries(result.map(item => [item.id, item]))
      } catch (failure) {
        error.value = failure.message
      }
    }, 120)
  }

  async function save() {
    clearTimeout(saveTimer)
    if (!dirty.value || saving.value) return
    saving.value = true
    const version = stateGeneration
    try {
      const saved = await request('save', { ...clone(spec.value), revision: persistentRevision })
      persistentRevision = saved.revision
      spec.value.revision = saved.revision
      saveError.value = ''
      dirty.value = version !== stateGeneration
    } catch (failure) {
      saveError.value = failure.message
    } finally {
      saving.value = false
      if (dirty.value && !saveError.value) scheduleSave()
    }
  }

  function scheduleSave() {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(save, 500)
  }

  function modified() {
    stateGeneration++
    dirty.value = true
    scheduleRender()
    scheduleSave()
  }

  function remember(snapshot) {
    previous.value = [...previous.value.slice(-39), snapshot]
    future.value = []
    modified()
  }

  function change(mutate) {
    const before = clone(spec.value)
    mutate()
    if (JSON.stringify(before) !== JSON.stringify(spec.value)) remember(before)
  }

  function restore(from, to) {
    if (!from.value.length) return
    to.value.push(clone(spec.value))
    spec.value = from.value.pop()
    spec.value.revision = persistentRevision
    selection.value = []
    modified()
  }

  function selectPage(id) {
    pageId.value = id
    selection.value = []
    error.value = ''
    scheduleRender()
  }

  function addPage(type) {
    const item = { id: newId(), name: pageTypes[type] + ' ' + (spec.value.pages.length + 1), type, width: type === 'page' ? 1280 : 460,
      height: type === 'page' ? 800 : 500, elements: [] }
    change(() => spec.value.pages.push(item))
    selectPage(item.id)
  }

  function removePage() {
    if (!page.value || page.value.id === spec.value.startPage) return
    const id = page.value.id
    change(() => {
      spec.value.pages = spec.value.pages.filter(item => item.id !== id)
      for (const doc of spec.value.pages) {
        for (const item of doc.elements) item.hotspots = item.hotspots.filter(spot => spot.target !== id)
      }
    })
    selectPage(spec.value.startPage)
  }

  function addElement(component, point) {
    const id = newId()
    change(() => page.value.elements.push({
      id, component: component.id, x: Math.round(point?.x ?? 30), y: Math.round(point?.y ?? 30),
      width: component.id.startsWith('chart-') || component.id === 'comp-rule' ? 380 : 240,
      height: component.id.startsWith('chart-') || component.id === 'comp-rule' ? 230 : 88,
      props: clone(component.props ?? {}), hotspots: [], group: null,
    }))
    selection.value = [id]
  }

  const coordinates = event => {
    const rect = canvas.value.getBoundingClientRect()
    return { x: (event.clientX - rect.left) / zoom.value, y: (event.clientY - rect.top) / zoom.value }
  }
  function drop(event) {
    const id = event.dataTransfer.getData('text/plain')
    const item = catalogue.value.find(entry => entry.id === id)
    if (item) addElement(item, coordinates(event))
  }

  function pick(id, multiple = false) {
    const group = expandGrouping(page.value.elements, [id])
    selection.value = multiple ? (group.every(key => selection.value.includes(key))
      ? selection.value.filter(key => !group.includes(key))
      : [...new Set([...selection.value, ...group])]) : group
  }

  function pointerDown(event, id, handle) {
    if (event.button !== 0 || event.target.closest('input,textarea')) return
    if (id && (event.shiftKey || event.ctrlKey || event.metaKey)) {
      pick(id, true)
      return
    }
    if (id && !selection.value.includes(id)) pick(id)
    if (!id) selection.value = []
    const start = coordinates(event)
    const boxes = id ? page.value.elements.filter(item => selection.value.includes(item.id)).map(clone) : []
    const bounds = boxes.length ? selectionBounds(boxes) : null
    gesture = { start, boxes, bounds, handle, before: id ? clone(spec.value) : null, moved: false }
    if (!id) marquee.value = { x: start.x, y: start.y, width: 0, height: 0 }
    document.addEventListener('pointermove', pointerMove)
    document.addEventListener('pointerup', pointerEnd, { once: true })
    document.addEventListener('pointercancel', pointerEnd, { once: true })
  }

  function snapAxis(elements, property, size, start, delta, limit) {
    const candidates = [0, limit / 2, limit, ...elements.flatMap(item => [
      item[property], item[property] + item[size] / 2, item[property] + item[size],
    ])]
    let correction = Infinity, guide
    for (const shift of [0, start[size] / 2, start[size]]) {
      for (const candidate of candidates) {
        const distance = candidate - start[property] - shift - delta
        if (Math.abs(distance) < Math.abs(correction)) {
          correction = distance
          guide = candidate
        }
      }
    }
    return Math.abs(correction) <= 5 / zoom.value ? [Math.round(delta + correction), guide] : [Math.round(delta)]
  }

  function pointerMove(event) {
    if (!gesture) return
    const point = coordinates(event)
    const { start, boxes, bounds, handle } = gesture
    let dx = point.x - start.x, dy = point.y - start.y
    if (!gesture.moved && Math.abs(dx) + Math.abs(dy) < 3 / zoom.value) return
    gesture.moved = true
    if (!boxes.length) {
      marquee.value = { x: Math.min(start.x, point.x), y: Math.min(start.y, point.y), width: Math.abs(dx), height: Math.abs(dy) }
      return
    }
    if (!handle && !event.altKey) {
      const outsiders = page.value.elements.filter(item => !selection.value.includes(item.id))
      const [snapX, x] = snapAxis(outsiders, 'x', 'width', bounds, dx, page.value.width)
      const [snapY, y] = snapAxis(outsiders, 'y', 'height', bounds, dy, page.value.height)
      dx = snapX
      dy = snapY
      guides.value = [...(x === undefined ? [] : [{ axis: 'x', value: x }]), ...(y === undefined ? [] : [{ axis: 'y', value: y }])]
    }
    for (const box of boxes) {
      const item = page.value.elements.find(item => item.id === box.id)
      const position = handle ? resizeBox(box, handle, Math.round(dx), Math.round(dy)) : { x: box.x + Math.round(dx), y: box.y + Math.round(dy) }
      if (item) Object.assign(item, position)
    }
  }

  function pointerEnd(event) {
    document.removeEventListener('pointermove', pointerMove)
    document.removeEventListener('pointerup', pointerEnd)
    document.removeEventListener('pointercancel', pointerEnd)
    if (!gesture) return
    if (event?.type === 'pointercancel' && gesture.before) spec.value = gesture.before
    else if (marquee.value && gesture.moved) {
      const { x, y, width, height } = marquee.value
      selection.value = expandGrouping(page.value.elements, page.value.elements.filter(item =>
        item.x < x + width && item.x + item.width > x && item.y < y + height && item.y + item.height > y).map(item => item.id))
    } else if (gesture.before && gesture.moved) remember(gesture.before)
    gesture = null
    marquee.value = null
    guides.value = []
  }

  function group(value) {
    if (value && selection.value.length < 2) return
    const groupId = value ? newId() : null
    change(() => page.value.elements.filter(item => selection.value.includes(item.id)).forEach(item => { item.group = groupId }))
  }

  function layer(direction) {
    if (!element.value) return
    const elements = page.value.elements
    const i = elements.indexOf(element.value), target = i + direction
    if (target < 0 || target >= elements.length) return
    change(() => { [elements[i], elements[target]] = [elements[target], elements[i]] })
  }

  function erase() {
    if (!selection.value.length) return
    change(() => { page.value.elements = page.value.elements.filter(item => !selection.value.includes(item.id)) })
    selection.value = []
  }

  function shortcut(event) {
    if (!spec.value || event.target.closest('input,textarea,select,[contenteditable]')) return
    const command = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()
    if ((event.key === 'Delete' || event.key === 'Backspace') && selection.value.length) erase()
    else if (command && (key === 'z' || key === 'y')) event.shiftKey || key === 'y' ? restore(future, previous) : restore(previous, future)
    else if (command && key === 'g') group(!event.shiftKey)
    else if (command && key === 'a') selection.value = page.value.elements.map(item => item.id)
    else if (command && key === 'c') clipboard = clone(page.value.elements.filter(item => selection.value.includes(item.id)))
    else if (command && key === 'v' && clipboard?.length) {
      const groups = new Map()
      const copy = clipboard.map(item => {
        if (item.group && !groups.has(item.group)) groups.set(item.group, newId())
        return { ...clone(item), id: newId(), x: item.x + 16, y: item.y + 16, group: groups.get(item.group) ?? null }
      })
      change(() => page.value.elements.push(...copy))
      selection.value = copy.map(item => item.id)
    } else return
    event.preventDefault()
  }

  async function trust(file) {
    if (!window.confirm('确认信任并运行该文件的当前版本？\n' + file.name + '\n' + file.digest)) return
    try {
      await request('trust', { name: file.name, digest: file.digest })
      await refresh()
    } catch (failure) {
      error.value = failure.message
    }
  }

  const protect = event => {
    if (dirty.value) event.preventDefault()
  }
  onMounted(() => {
    document.addEventListener('keydown', shortcut)
    window.addEventListener('beforeunload', protect)
    refresh()
  })
  onUnmounted(() => {
    document.removeEventListener('keydown', shortcut)
    window.removeEventListener('beforeunload', protect)
    pointerEnd()
    clearTimeout(saveTimer)
    clearTimeout(renderTimer)
  })
  watch(page, current => {
    if (current && pageId.value !== current.id) selectPage(current.id)
  })

  return { spec, catalogue, extensions, assetError, page, element, pageId, pageTypes, selection, panel, search, canvas, marquee, guides,
    zoom, previous, future, error, saveError, saving, dirty, html, refresh, save, change, addPage, removePage, selectPage, addElement,
    drop, pick, pointerDown, erase, layer, group, trust, undo: () => restore(previous, future), redo: () => restore(future, previous) }
}
