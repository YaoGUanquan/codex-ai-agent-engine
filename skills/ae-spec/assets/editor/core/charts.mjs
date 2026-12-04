import { escapeHtml as text } from './model.mjs'

const colors = ['#1c7d74', '#3469b1', '#e19d48', '#aa5d82', '#7c8db5', '#68954d']
const palette = i => colors[i % colors.length]
const number = value => Math.max(0, Math.min(1e9, Number(value) || 0))
const list = value => Array.isArray(value) ? value.slice(0, 32) : []
const polar = (cx, cy, r, a) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r]
const svg = body => '<svg viewBox="0 0 320 170" width="100%" height="100%" role="img">' + body + '</svg>'
const polygon = (points, fill, stroke) => '<polygon points="' + points.map(p => p.join(',')).join(' ') + '" fill="' + fill + '" stroke="' + stroke + '"/>'
const label = (x, y, t, anchor = 'middle') => '<text x="' + x + '" y="' + y + '" font-size="9" text-anchor="' + anchor + '" fill="#465568">' + text(t) + '</text>'
const rectangle = (x, y, w, h, color) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + color + '"/>'

export function renderChart(type, props) {
  const original = list(props.series)
  const series = original.length ? original.map(item => list(item?.values).map(number)) : [list(props.values).length
    ? list(props.values).map(number) : [18, 32, 24, 49, 41, 58]]
  const primary = series[0]
  const categories = list(props.categories)
  const max = Math.max(1, ...series.flat())
  const axis = '<path d="M28 12V140H302" fill="none" stroke="#c9d4df"/>'
  const count = Math.max(1, ...series.map(row => row.length))
  const step = 268 / count
  const x = i => 29 + (i + 0.5) * step
  const y = val => 140 - (val / max) * 113
  const labels = () => Array.from({ length: count }, (_, i) => label(x(i), 156, categories[i] ?? i + 1)).join('')
  if (['line', 'area', 'sparkline'].includes(type)) {
    return svg((type === 'sparkline' ? '' : axis + labels()) + series.map((values, i) => {
      const points = values.map((v, j) => [x(j), y(v)])
      if (!points.length) return ''
      return (type === 'area' ? polygon([[points[0][0], 140], ...points, [points.at(-1)[0], 140]], palette(i) + '33', 'none') : '')
        + '<polyline points="' + points.map(p => p.join(',')).join(' ') + '" fill="none" stroke="' + palette(i) + '" stroke-width="3"/>'
    }).join(''))
  }
  if (type === 'bar' || type === 'stacked-bar') {
    const stacked = type === 'stacked-bar'
    const bucket = Array.from({ length: count }, (_, i) => series.reduce((sum, row) => sum + (row[i] ?? 0), 0))
    const scale = 112 / (stacked ? Math.max(1, ...bucket) : max)
    const width = 0.72 * step / (stacked ? 1 : series.length)
    return svg(axis + labels() + Array.from({ length: count }, (_, i) => {
      let base = 140
      return series.map((row, j) => {
        const height = (row[i] ?? 0) * scale
        const result = rectangle(x(i) - 0.36 * step + (stacked ? 0 : j * width), (stacked ? base : 140) - height, width, height, palette(j))
        base -= height
        return result
      }).join('')
    }).join(''))
  }
  if (type === 'hbar' || type === 'funnel') {
    const size = 125 / Math.max(1, primary.length)
    return svg(primary.map((v, i) => {
      const w = 196 * v / max, y = 12 + i * size
      return rectangle(type === 'funnel' ? 160 - w / 2 : 67, y, w, size * 0.77, palette(i))
        + label(type === 'funnel' ? 160 : 61, y + size * 0.55, categories[i] ?? v, type === 'funnel' ? 'middle' : 'end')
    }).join(''))
  }
  if (type === 'pie' || type === 'donut') {
    const items = list(props.items)
    const values = items.length ? items.map(item => number(item?.value)) : primary.slice(0, 5)
    const total = values.reduce((sum, item) => sum + item, 0) || 1
    let angle = -Math.PI / 2
    const regions = values.map((v, i) => {
      const delta = 2 * Math.PI * v / total
      const start = polar(118, 84, 61, angle)
      angle += delta
      const end = polar(118, 84, 61, angle)
      if (delta >= 2 * Math.PI - 0.0001) return '<circle cx="118" cy="84" r="61" fill="' + palette(i) + '"/>'
      return '<path fill="' + palette(i) + '" d="M118 84L' + start.join(' ') + 'A61 61 0 ' + (delta > Math.PI ? 1 : 0) + ' 1 ' + end.join(' ') + 'Z"/>'
    }).join('')
    return svg(regions + (type === 'donut' ? '<circle cx="118" cy="84" r="34" fill="white"/>' : '')
      + values.slice(0, 8).map((_, i) => rectangle(205, 21 + i * 16, 8, 8, palette(i)) + label(220, 28 + i * 16, items[i]?.name ?? categories[i] ?? i + 1, 'start')).join(''))
  }
  if (type === 'gauge') {
    const value = number(props.value ?? 68)
    const ratio = Math.min(1, value / (number(props.max ?? 100) || 1))
    const end = polar(162, 120, 67, Math.PI + ratio * Math.PI)
    return svg('<path d="M95 120A67 67 0 0 1 229 120" fill="none" stroke="#e5edf1" stroke-width="13"/>'
      + '<path d="M95 120A67 67 0 0 1 ' + end.join(' ') + '" fill="none" stroke="' + colors[0] + '" stroke-width="13"/>'
      + label(162, 107, value) + label(162, 136, props.name ?? '当前值'))
  }
  if (type === 'radar') {
    const n = Math.max(3, primary.length)
    const ring = r => Array.from({ length: n }, (_, i) => polar(160, 83, r, i * Math.PI * 2 / n - Math.PI / 2))
    return svg([65, 49, 32, 16].map(r => polygon(ring(r), 'none', '#d4e0e7')).join('')
      + series.map((row, j) => polygon(ring(65).map((_, i) => polar(160, 83, 65 * (row[i] ?? 0) / max, i * Math.PI * 2 / n - Math.PI / 2)), palette(j) + '44', palette(j))).join(''))
  }
  if (type === 'scatter') {
    const points = list(props.points).length ? list(props.points) : primary.map((v, i) => [i + 1, v])
    const maxX = Math.max(1, ...points.map(p => number(p?.[0])))
    const maxY = Math.max(1, ...points.map(p => number(p?.[1])))
    return svg(axis + points.map((p, i) => '<circle cx="' + (30 + number(p?.[0]) / maxX * 267)
      + '" cy="' + (140 - number(p?.[1]) / maxY * 113) + '" r="5" fill="' + palette(i) + '"/>').join(''))
  }
  const matrix = list(props.values).some(Array.isArray) ? list(props.values).map(list) : [primary, primary.slice().reverse(), primary]
  const columnWidth = 260 / Math.max(1, ...matrix.map(row => row.length))
  const rowHeight = 126 / Math.max(1, matrix.length)
  const heatMax = Math.max(1, ...matrix.flat().map(number))
  return svg(matrix.map((row, i) => row.map((n, j) => rectangle(32 + j * columnWidth, 10 + i * rowHeight,
    columnWidth - 1, rowHeight - 1, 'rgba(28,125,116,' + (0.12 + number(n) / heatMax * 0.86) + ')')).join('')).join(''))
}
