import { escapeHtml as text, ruleKeys } from './model.mjs'
import { renderChart } from './charts.mjs'

const choices = ['选项一', '选项二', '选项三']
const items = (value, fallback = choices) => Array.isArray(value) ? value.slice(0, 36) : fallback
const cells = value => items(value, ['名称', '状态']).map(item => '<th>' + text(item) + '</th>').join('')
const button = value => '<button type="button">' + text(value) + '</button>'
const controls = (values, def) => items(values, def).map(button).join(' ')
const heading = value => '<strong>' + text(value) + '</strong>'
const list = (values, tag = 'li') => items(values).map(item => '<' + tag + '>' + text(item?.text ?? item) + '</' + tag + '>').join('')
const control = (kind, title) => '<label><input type="' + kind + '"> ' + text(title) + '</label>'
const bar = value => '<progress max="100" value="' + Math.max(0, Math.min(100, Number(value ?? 60) || 0)) + '"></progress>'
const select = values => '<select aria-label="选择">' + list(values, 'option') + '</select>'
const tag = name => '<span class="widget-tag">' + text(name) + '</span>'
const ring = value => '<svg viewBox="0 0 100 100" width="100%" height="100%"><circle cx="50" cy="50" r="39" fill="none" stroke="#dbe6ea" stroke-width="9"/><circle cx="50" cy="50" r="39" fill="none" stroke="#217d74" stroke-width="9" pathLength="100" stroke-dasharray="' + Math.max(0, Math.min(100, Number(value ?? 60) || 0)) + ' 100" transform="rotate(-90 50 50)"/></svg>'

function table(p) {
  const rows = items(p.rows, [['示例记录', '已完成'], ['另一条记录', '处理中']])
  return '<table><thead><tr>' + cells(p.columns) + '</tr></thead><tbody>' + rows.map(row => '<tr>' + (
    Array.isArray(row) ? row.slice(0, 20) : [row]
  ).map(value => '<td>' + text(value) + '</td>').join('') + '</tr>').join('') + '</tbody></table>'
}

function media(kind, value, context, title) {
  const asset = typeof value === 'string' && context.asset ? context.asset(value) : null
  if (!asset) return '<div class="widget-media" aria-label="' + text(title) + '">▷ ' + text(title) + '</div>'
  return '<' + kind + ' controls preload="metadata" aria-label="' + text(title) + '" src="' + text(asset) + '"></' + kind + '>'
}

function form(p) {
  const fields = items(p.fields, [{ label: '名称', type: 'text' }, { label: '日期', type: 'date' }])
  return '<div class="widget-fields">' + fields.map(item => {
    if (typeof item !== 'object' || item === null) item = { label: item, type: 'text' }
    const type = ['number', 'email', 'date', 'checkbox', 'radio', 'file', 'password'].includes(item.type) ? item.type : 'text'
    return '<label>' + text(item.label) + (item.type === 'select' ? select(item.options)
      : item.type === 'textarea' ? '<textarea></textarea>' : '<input type="' + type + '">') + '</label>'
  }).join('') + '</div>' + controls(p.buttons, ['保存', '取消'])
}

export function renderBuiltin(entry, props = {}, context = {}) {
  const p = props
  const title = p.text ?? entry.label
  const id = entry.id
  if (id.startsWith('chart-')) return renderChart(id.slice(6), p)
  switch (id.slice(5)) {
    case 'title': return '<h2>' + text(title) + '</h2>'
    case 'screen-title': return '<h2 class="widget-screen-title">' + text(title) + '</h2>'
    case 'text': return '<p>' + text(title) + '</p>'
    case 'button': return button(title)
    case 'badge': case 'status': return tag(title)
    case 'icon': return '<span class="widget-icon">' + text(p.icon ?? '✦') + '</span>'
    case 'divider': case 'line': return '<hr>'
    case 'arrow': return '<span class="widget-icon">' + text(p.direction === 'left' ? '←' : '→') + '</span>'
    case 'rect': return '<div class="widget-shape"></div>'
    case 'ellipse': return '<div class="widget-shape widget-ellipse"></div>'
    case 'border': return '<div class="widget-border"></div>'
    case 'glow': return '<div class="widget-glow"></div>'
    case 'input': return '<input aria-label="' + text(title) + '" placeholder="' + text(p.placeholder ?? '输入内容') + '">'
    case 'textarea': return '<textarea aria-label="' + text(title) + '" placeholder="' + text(p.placeholder ?? '输入备注') + '"></textarea>'
    case 'select': return select(p.items)
    case 'radio': return items(p.items).map(item => control('radio', item)).join(' ')
    case 'checkbox': return items(p.items).map(item => control('checkbox', item)).join(' ')
    case 'switch': return '<label><input type="checkbox" role="switch"> ' + text(title) + '</label>'
    case 'date': return '<input type="date" aria-label="' + text(title) + '">'
    case 'stepper': return '<input type="number" min="0" value="' + (Number(p.value ?? 1) || 0) + '" aria-label="' + text(title) + '">'
    case 'upload': return '<label>' + text(title) + ' <input type="file"></label>'
    case 'form': return form(p)
    case 'filelist': return '<ul>' + list(items(p.items, ['规格说明.pdf · 274 KB', '演示图片.png · 等待上传'])) + '</ul>' + button('添加附件')
    case 'signature': return '<div data-signature><canvas width="500" height="140" aria-label="签字画板"></canvas>' + '<button type="button" data-sign-clear>清空</button></div>'
    case 'table': return table(p)
    case 'crud': return '<div class="widget-toolbar">' + controls(p.buttons, ['新增', '筛选']) + '</div>' + table(p)
    case 'tree': return '<details open><summary>' + text(title) + '</summary><ul>' + list(p.items) + '</ul></details>'
    case 'detail': case 'descr': return '<dl>' + items(p.fields, [['名称', '示例'], ['状态', '进行中']]).map(item => '<dt>' + text(item?.[0]) + '</dt><dd>' + text(item?.[1]) + '</dd>').join('') + '</dl>'
    case 'stat': case 'kpi': return '<div class="widget-stat">' + heading(title) + '<b>' + text(p.value ?? '1,248') + '</b><small>' + text(p.note ?? '较上期 +8%') + '</small></div>'
    case 'metrics': case 'statusgrid': return '<div class="widget-grid">' + items(p.items, ['正常', '处理中', '待确认']).map(tag).join('') + '</div>'
    case 'card': return '<article>' + heading(title) + '<p>' + text(p.description ?? '卡片内容') + '</p></article>'
    case 'list': return '<ul>' + list(p.items) + '</ul>'
    case 'timeline': return '<ol class="widget-timeline">' + list(p.items) + '</ol>'
    case 'avatar': return '<span class="widget-avatar">' + text((p.initials ?? '示例').toString().slice(0, 3)) + '</span>'
    case 'taggroup': return items(p.items).map(tag).join(' ')
    case 'progress': return bar(p.value)
    case 'ring': return ring(p.value)
    case 'rating': return '<div aria-label="评分">' + '★'.repeat(Math.max(0, Math.min(5, Math.round(Number(p.value ?? 4) || 0)))) + '☆'.repeat(5 - Math.max(0, Math.min(5, Math.round(Number(p.value ?? 4) || 0)))) + '</div>'
    case 'calendar': return heading(p.month ?? '月份') + '<div class="widget-calendar">' + Array.from({ length: 31 }, (_, i) => tag(i + 1)).join('') + '</div>'
    case 'empty': return '<div class="widget-empty"><strong>∅</strong><p>' + text(p.description ?? '暂无数据') + '</p></div>'
    case 'topbar': return '<header class="widget-toolbar">' + heading(title) + controls(p.items, ['首页', '设置']) + '</header>'
    case 'sidenav': return '<nav class="widget-side" aria-label="' + text(title) + '">' + controls(p.items) + '</nav>'
    case 'breadcrumb': return '<nav aria-label="面包屑">' + items(p.items, ['首页', '列表', '详情']).map(text).join(' / ') + '</nav>'
    case 'tabs': return '<div class="widget-toolbar" aria-label="标签页">' + controls(p.items) + '</div>'
    case 'pagination': return '<nav aria-label="分页">' + controls(p.items, ['上一页', 1, 2, 3, '下一页']) + '</nav>'
    case 'accordion': return items(p.items).map(item => '<details><summary>' + text(item) + '</summary><p>' + text(p.description ?? '展开内容') + '</p></details>').join('')
    case 'modal': case 'drawer': return '<div class="widget-dialog">' + heading(title) + '<p>' + text(p.description ?? '对话内容') + '</p>' + controls(p.buttons, ['确定', '取消']) + '</div>'
    case 'grid': case 'columns': return '<div class="' + (id === 'comp-grid' ? 'widget-grid' : 'widget-fields') + '">' + list(p.items, 'div') + '</div>'
    case 'filter': return '<div class="widget-toolbar">' + select(p.items) + '<input aria-label="查询条件">' + button('筛选') + '</div>'
    case 'toolbar': return '<div class="widget-toolbar">' + controls(p.items, ['新建', '编辑', '更多']) + '</div>'
    case 'steps': return '<ol class="widget-steps">' + list(p.items) + '</ol>'
    case 'alert': case 'toast': return '<p role="' + (id === 'comp-alert' ? 'alert' : 'status') + '" class="widget-alert">' + text(title) + '</p>'
    case 'video': case 'player': return media('video', p.asset, context, title)
    case 'audio': return media('audio', p.asset, context, title)
    case 'videowall': return '<div class="widget-grid">' + items(p.channels, ['通道 1', '通道 2', '通道 3', '通道 4']).map(channel => media('video', channel?.asset, context, channel?.label ?? channel)).join('') + '</div>'
    case 'qrcode': {
      const image = p.asset && context.asset?.(p.asset)
      if (image) return '<img alt="' + text(title) + '" src="' + text(image) + '">'
      return context.qrcode ? context.qrcode(p.value ?? 'AE prototype', title) : '<div class="widget-code" aria-label="二维码">▦</div>'
    }
    case 'clock': return '<time class="widget-clock">' + text(p.time ?? '12:00:00') + '</time>'
    case 'carousel': return '<div class="widget-carousel">' + items(p.items, ['幻灯片 1', '幻灯片 2', '幻灯片 3']).map(item => '<article>' + text(item) + '</article>').join('') + '</div>'
    case 'shell': return '<header>' + heading(title) + '</header><div class="widget-shell"><aside>' + controls(p.items) + '</aside><main>' + text(p.description ?? '页面内容') + '</main></div>'
    case 'rule': {
      const labels = ['交互', '校验', '状态与空态', '权限', '数据口径']
      return '<aside class="widget-rule">' + heading(title) + '<dl>' + ruleKeys.map((key, i) => '<dt>' + labels[i] + '</dt><dd>' + text(p[key] || '待定义') + '</dd>').join('') + '</dl></aside>'
    }
    default: throw Error('Unknown component: ' + id)
  }
}
