export function mountPrototype(root, { startPage }) {
  const pages = new Map([...root.querySelectorAll('[data-prototype-page]')].map(el => [el.dataset.prototypePage, el]))
  let base = startPage
  const history = []
  const overlays = []

  function update(focus) {
    const active = overlays.at(-1) ?? base
    root.querySelectorAll('[data-select-page]').forEach(button => {
      button.setAttribute('aria-current', String(button.dataset.selectPage === base))
    })
    for (const [id, page] of pages) {
      const visible = id === base || overlays.includes(id)
      page.hidden = !visible
      page.inert = id !== active
      const depth = overlays.indexOf(id)
      if (depth >= 0) page.style.zIndex = String(2 + depth)
    }
    if (focus) pages.get(active)?.querySelector('[data-page-title]')?.focus()
  }

  function navigate(id) {
    const target = pages.get(id)
    if (!target) return
    if (target.dataset.presentation === 'page') {
      if (base !== id) history.push(base)
      base = id
      overlays.length = 0
    } else if (!overlays.includes(id)) {
      overlays.push(id)
    }
    update(true)
  }

  function back(closeOnly = false) {
    if (overlays.length) overlays.pop()
    else if (!closeOnly && history.length) base = history.pop()
    update(true)
  }

  function onClick(event) {
    const control = event.target.closest('[data-nav],[data-select-page],[data-sign-clear]')
    if (!control || !root.contains(control)) return
    const { nav, target, selectPage, signClear } = control.dataset
    if (selectPage || nav === 'navigate') navigate(selectPage ?? target)
    else if (nav === 'back' || nav === 'close') back(nav === 'close')
    else if (signClear !== undefined) {
      const canvas = control.closest('[data-signature]').querySelector('canvas')
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
    }
  }

  function onKey(event) {
    if (event.key === 'Escape' && overlays.length) back(true)
  }

  let drawing = null
  function draw(event) {
    if (event.type === 'pointerdown') {
      if (!event.target.matches('[data-signature] canvas')) return
      drawing = event.target
      drawing.setPointerCapture(event.pointerId)
      drawing.getContext('2d').beginPath()
    }
    if (!drawing) return
    if (event.type === 'pointerup' || event.type === 'pointercancel') {
      drawing = null
      return
    }
    const { left, top, width, height } = drawing.getBoundingClientRect()
    const x = (event.clientX - left) * drawing.width / width
    const y = (event.clientY - top) * drawing.height / height
    const ink = drawing.getContext('2d')
    ink.lineWidth = 2
    if (event.type === 'pointerdown') ink.moveTo(x, y)
    else {
      ink.lineTo(x, y)
      ink.stroke()
    }
  }

  const events = [['click', onClick], ['keydown', onKey], ...['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].map(name => [name, draw])]
  for (const [name, handler] of events) root.addEventListener(name, handler)
  update(false)
  return () => events.forEach(([name, handler]) => root.removeEventListener(name, handler))
}
