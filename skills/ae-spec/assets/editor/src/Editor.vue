<script setup>
import { computed, nextTick, ref } from 'vue'
import { annotationTarget, assetPath, newId, ruleKeys, severities, annotationTypes } from '../core/model.mjs'
import { useEditor } from './useEditor.mjs'

const {
  spec, catalogue, extensions, assetError, page, element, pageId, pageTypes, selection, panel, search, canvas, marquee, guides,
  zoom, previous, future, error, saveError, saving, dirty, html, refresh, save, change, addPage, removePage, selectPage, addElement,
  drop, pick, pointerDown, erase, layer, group, trust, undo, redo,
} = useEditor()
const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const ruleLabels = ['交互', '校验', '状态与空态', '权限', '数据口径']
const annotationLabels = ['问题', '建议', '确认', '待办']
const severityLabels = ['低', '中', '高', '严重']
const draft = ref(''), draftType = ref('issue'), draftSeverity = ref('medium'), statusFilter = ref(''), severityFilter = ref('')
const allPages = ref(false), addType = ref('page'), editing = ref(null), textDraft = ref('')
const assetName = ref(''), assetFile = ref(''), propsError = ref('')
const activeItems = computed(() => catalogue.value.filter(item => (item.id + ' ' + item.label).toLowerCase().includes(search.value.toLowerCase())))
const annotations = computed(() => spec.value.annotations.filter(item => (allPages.value || item.pageId === pageId.value)
  && (!statusFilter.value || statusFilter.value === item.status) && (!severityFilter.value || severityFilter.value === item.severity)))
const boxStyle = el => ({ left: el.x + 'px', top: el.y + 'px', width: el.width + 'px', height: el.height + 'px' })

function editText(item) {
  if (!item) return
  editing.value = item.id
  textDraft.value = item.props.text ?? catalogue.value.find(entry => entry.id === item.component)?.label ?? ''
  nextTick(() => canvas.value?.querySelector('.inline-text')?.select())
}
function finishText(item) {
  if (editing.value !== item.id) return
  editing.value = null
  change(() => { item.props.text = textDraft.value })
}
function numberEdit(obj, key, event) {
  const value = Number(event.target.value)
  const max = key === 'width' || key === 'height' ? (obj.elements ? 3840 : 7680) : 7680
  const min = key === 'width' || key === 'height' ? (obj.elements ? 100 : 12) : -3840
  if (!event.target.value || !Number.isFinite(value)) return
  change(() => { obj[key] = Math.min(max, Math.max(min, Math.round(value))) })
}
function addHotspot() {
  change(() => element.value.hotspots.push({ id: newId(), label: '新增热区', action: 'navigate',
    target: spec.value.startPage, x: 0, y: 0, width: 35, height: 35 }))
}
function editSpot(spot, key, value) {
  change(() => {
    if (key === 'action') {
      spot.action = value
      spot.target = value === 'navigate' ? spec.value.startPage : null
    } else if (['x', 'y', 'width', 'height'].includes(key)) {
      const max = { x: 100 - spot.width, y: 100 - spot.height, width: 100 - spot.x, height: 100 - spot.y }
      spot[key] = Math.min(max[key], Math.max(['x', 'y'].includes(key) ? 0 : 1, Math.round(Number(value) || 0)))
    } else if (key !== 'label' || value.trim()) spot[key] = value
  })
}
function editProps(event) {
  propsError.value = ''
  try {
    const props = JSON.parse(event.target.value)
    if (!props || typeof props !== 'object' || Array.isArray(props)) throw Error()
    change(() => { element.value.props = props })
  } catch {
    propsError.value = '组件属性须为 JSON 对象'
  }
}
function addAnnotation() {
  if (!draft.value.trim()) return
  change(() => spec.value.annotations.push({ id: newId(), pageId: pageId.value, elementId: element.value?.id ?? null,
    type: draftType.value, severity: draftSeverity.value, status: 'open', text: draft.value.trim() }))
  draft.value = ''
}
function jump(item) {
  const target = annotationTarget(spec.value, item)
  if (!target.page) return
  selectPage(target.page.id)
  if (target.element) {
    pick(target.element.id)
    nextTick(() => canvas.value?.querySelector('[data-element="' + target.element.id + '"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
  }
}
function setAsset() {
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(assetName.value) || !assetPath(assetFile.value)) {
    error.value = '素材使用小写 ID 和 assets/ 下的图片或音视频文件'
    return
  }
  change(() => { spec.value.assets[assetName.value] = assetFile.value })
  assetName.value = assetFile.value = ''
}
async function openPreview() {
  await save()
  if (!saveError.value && !dirty.value) window.open('/prototype-api/preview', '_blank', 'noopener')
}
</script>

<template>
  <main v-if="spec" class="editor">
    <header class="editor-header">
      <input aria-label="规格名称" :value="spec.title" @change="e => e.target.value.trim() && change(() => spec.title = e.target.value)">
      <div class="editor-toolbar">
        <button type="button" :disabled="!previous.length" @click="undo">撤销</button>
        <button type="button" :disabled="!future.length" @click="redo">重做</button>
        <button type="button" :disabled="selection.length < 2" @click="group(true)">组合</button>
        <button type="button" :disabled="!selection.length" @click="group(false)">解组</button>
        <button type="button" :disabled="!selection.length" @click="erase">删除组件</button>
        <button type="button" :disabled="saving" @click="save">保存</button>
        <button type="button" :disabled="saving" class="primary" @click="openPreview">预览</button>
      </div>
      <span class="save-state" aria-live="polite">{{ saveError ? '保存失败' : saving ? '保存中' : dirty ? '待保存' : '已保存 · 修订 ' + spec.revision }}</span>
    </header>
    <p v-if="saveError || error || assetError" role="alert" class="editor-message">{{ saveError || error || assetError }}
      <button v-if="saveError" type="button" @click="save">重试</button>
    </p>
    <div class="editor-layout">
      <aside class="editor-sidebar" aria-label="页面和组件">
        <h2>页面</h2>
        <div class="page-list">
          <button v-for="item in spec.pages" :key="item.id" type="button" :aria-pressed="pageId === item.id"
            @click="selectPage(item.id)">{{ item.name }} <small>{{ pageTypes[item.type] }}</small></button>
        </div>
        <div class="form-row">
          <select v-model="addType" aria-label="新建页面类型"><option v-for="(label, type) in pageTypes" :key="type" :value="type">{{ label }}</option></select>
          <button type="button" @click="addPage(addType)">新建</button>
        </div>
        <h2>组件</h2>
        <input v-model="search" placeholder="搜索组件" aria-label="搜索组件">
        <div class="catalogue">
          <button v-for="entry in activeItems" :key="entry.id" type="button" draggable="true"
            @dragstart="e => e.dataTransfer.setData('text/plain', entry.id)" @click="addElement(entry)">{{ entry.label }}</button>
          <p v-if="!activeItems.length">没有匹配的组件</p>
        </div>
      </aside>

      <section class="editor-center" aria-label="画布工作区">
        <div class="canvas-controls">
          <span>{{ page.name }} · {{ page.width }} × {{ page.height }}</span>
          <label>缩放 <select v-model.number="zoom"><option :value=".25">25%</option><option :value=".5">50%</option><option :value=".75">75%</option><option :value="1">100%</option><option :value="1.25">125%</option></select></label>
        </div>
        <div class="canvas-scroll">
          <div class="canvas-scale" :style="{ width: page.width * zoom + 'px', height: page.height * zoom + 'px' }">
            <div ref="canvas" class="editor-canvas" aria-label="设计画布" :style="{ width: page.width + 'px', height: page.height + 'px', transform: 'scale(' + zoom + ')' }"
              @dragover.prevent @drop.prevent="drop" @pointerdown.self="e => pointerDown(e)">
              <div v-for="item in page.elements" :key="item.id" class="canvas-item" :class="{ selected: selection.includes(item.id) }"
                :style="boxStyle(item)" :data-element="item.id" @pointerdown.stop="e => pointerDown(e, item.id)" @dblclick.stop="editText(item)">
                <div v-if="html[item.id]?.html" class="prototype-element component-content" inert v-html="html[item.id].html"></div>
                <span v-else class="component-placeholder">{{ html[item.id]?.message || catalogue.find(entry => entry.id === item.component)?.label || item.component }}</span>
                <input v-if="editing === item.id" v-model="textDraft" class="inline-text" aria-label="就地编辑文字"
                  @blur="finishText(item)" @keydown.enter="finishText(item)" @keydown.esc="editing = null">
                <button v-for="handle in selection.length === 1 && selection[0] === item.id ? handles : []" :key="handle" type="button"
                  :class="'handle handle-' + handle" :aria-label="'缩放 ' + handle" @pointerdown.stop="e => pointerDown(e, item.id, handle)"></button>
              </div>
              <span v-for="guide in guides" :key="guide.axis" :class="'guide guide-' + guide.axis" :style="guide.axis === 'x' ? { left: guide.value + 'px' } : { top: guide.value + 'px' }"></span>
              <div v-if="marquee" class="marquee" :style="boxStyle(marquee)"></div>
            </div>
          </div>
        </div>
      </section>

      <aside class="editor-sidebar inspector" aria-label="检查面板">
        <div class="inspector-tabs">
          <button v-for="tab in [['properties','属性'],['layers','图层'],['comments','批注'],['assets','素材']]" :key="tab[0]"
            type="button" :aria-pressed="panel === tab[0]" @click="panel = tab[0]">{{ tab[1] }}</button>
        </div>
        <section v-if="panel === 'properties'" class="panel">
          <template v-if="element">
            <h2>{{ catalogue.find(entry => entry.id === element.component)?.label || element.component }}</h2>
            <div class="form-grid">
              <label v-for="key in ['x','y','width','height']" :key="key">{{ {x:'X',y:'Y',width:'宽',height:'高'}[key] }}
                <input type="number" :value="element[key]" @change="e => numberEdit(element, key, e)">
              </label>
            </div>
            <label>文字 <input :value="element.props.text ?? ''" @change="e => change(() => element.props.text = e.target.value)"></label>
            <label v-for="(key, i) in element.component === 'comp-rule' ? ruleKeys : []" :key="key">{{ ruleLabels[i] }}
              <textarea rows="2" :value="element.props[key]" @change="e => change(() => element.props[key] = e.target.value)"></textarea>
            </label>
            <label>组件属性 JSON <textarea :key="element.id" rows="4" :value="JSON.stringify(element.props, null, 2)" @change="editProps"></textarea></label>
            <p v-if="propsError" role="alert">{{ propsError }}</p>
            <h3>热区</h3>
            <div v-for="(spot, index) in element.hotspots" :key="spot.id" class="hotspot-settings">
              <input aria-label="热区名称" :value="spot.label" @change="e => editSpot(spot, 'label', e.target.value)">
              <select aria-label="热区操作" :value="spot.action" @change="e => editSpot(spot, 'action', e.target.value)">
                <option value="navigate">跳转到页面</option><option value="back">返回</option><option value="close">关闭</option>
              </select>
              <select v-if="spot.action === 'navigate'" aria-label="热区目标" :value="spot.target" @change="e => editSpot(spot, 'target', e.target.value)">
                <option v-for="target in spec.pages" :key="target.id" :value="target.id">{{ target.name }}</option>
              </select>
              <div class="form-grid"><label v-for="key in ['x','y','width','height']" :key="key">{{ {x:'X',y:'Y',width:'宽',height:'高'}[key] }} %
                <input type="number" :value="spot[key]" @change="e => editSpot(spot, key, e.target.value)">
              </label></div>
              <button type="button" @click="change(() => element.hotspots.splice(index,1))">移除热区</button>
            </div>
            <button type="button" @click="addHotspot">添加热区</button>
          </template>
          <template v-else>
            <h2>页面属性</h2>
            <label>页面名称 <input :value="page.name" @change="e => e.target.value.trim() && change(() => page.name = e.target.value)"></label>
            <div class="form-grid">
              <label v-for="key in ['width','height']" :key="key">{{ key === 'width' ? '页面宽度' : '页面高度' }}
                <input type="number" :value="page[key]" @change="e => numberEdit(page, key, e)">
              </label>
            </div>
            <button type="button" @click="change(() => { page.width = 390; page.height = 844 })">移动尺寸</button>
            <button v-if="page.type === 'page' && page.id !== spec.startPage" type="button" @click="change(() => spec.startPage = page.id)">设为起始页</button>
            <button v-if="page.id !== spec.startPage" type="button" @click="removePage">删除本页</button>
          </template>
        </section>
        <section v-else-if="panel === 'layers'" class="panel">
          <h2>图层</h2>
          <div class="page-list">
            <button v-for="item in [...page.elements].reverse()" :key="item.id" type="button" :aria-pressed="selection.includes(item.id)"
              @click="e => pick(item.id, e.shiftKey || e.ctrlKey || e.metaKey)">{{ item.props.text || catalogue.find(entry => entry.id === item.component)?.label || item.component }}</button>
          </div>
          <button type="button" :disabled="!element" @click="layer(1)">上移</button>
          <button type="button" :disabled="!element" @click="layer(-1)">下移</button>
        </section>
        <section v-else-if="panel === 'comments'" class="panel">
          <h2>批注</h2>
          <label><input v-model="allPages" type="checkbox"> 显示所有页面</label>
          <div class="form-row">
            <select v-model="statusFilter" aria-label="筛选批注状态"><option value="">所有状态</option><option value="open">待处理</option><option value="closed">已关闭</option></select>
            <select v-model="severityFilter" aria-label="筛选严重度"><option value="">所有严重度</option><option v-for="(value, i) in severities" :key="value" :value="value">{{ severityLabels[i] }}</option></select>
          </div>
          <article v-for="item in annotations" :key="item.id" class="annotation">
            <strong>{{ annotationLabels[annotationTypes.indexOf(item.type)] }} · {{ severityLabels[severities.indexOf(item.severity)] }} · {{ item.status === 'open' ? '待处理' : '已关闭' }}</strong>
            <p>{{ item.text }}</p>
            <span v-if="annotationTarget(spec,item).orphan">原位置失效</span>
            <button type="button" :disabled="!annotationTarget(spec,item).page" @click="jump(item)">定位</button>
            <button v-if="annotationTarget(spec,item).orphan" type="button" @click="change(() => { item.pageId = pageId; item.elementId = element?.id ?? null })">定位到当前选择</button>
            <button type="button" @click="change(() => item.status = item.status === 'open' ? 'closed' : 'open')">{{ item.status === 'open' ? '关闭' : '重新打开' }}</button>
          </article>
          <form @submit.prevent="addAnnotation">
            <div class="form-row">
              <select v-model="draftType" aria-label="批注类型"><option v-for="(value, i) in annotationTypes" :key="value" :value="value">{{ annotationLabels[i] }}</option></select>
              <select v-model="draftSeverity" aria-label="批注严重度"><option v-for="(value, i) in severities" :key="value" :value="value">{{ severityLabels[i] }}</option></select>
            </div>
            <textarea v-model="draft" aria-label="批注内容" maxlength="2000" rows="3"></textarea>
            <button type="submit" :disabled="!draft.trim()">添加批注</button>
          </form>
        </section>
        <section v-else class="panel">
          <h2>素材</h2>
          <p>将文件放入工作区的 assets 目录，再登记路径。组件属性中的 asset 填写素材 ID。</p>
          <label>素材 ID <input v-model="assetName"></label>
          <label>文件路径 <input v-model="assetFile" placeholder="assets/video.mp4"></label>
          <button type="button" @click="setAsset">登记素材</button>
          <p v-for="(file, key) in spec.assets" :key="key">{{ key }} · {{ file }} <button type="button" @click="change(() => delete spec.assets[key])">移除</button></p>
          <h2>目录扩展</h2>
          <button type="button" @click="refresh">刷新目录</button>
          <article v-for="file in extensions" :key="file.name" class="annotation">
            <strong>{{ file.name }}</strong>
            <p>{{ { ready:'已信任', 'requires-trust':'等待确认', failed:'加载失败' }[file.status] }}</p>
            <p v-if="file.message">{{ file.message }}</p>
            <button v-if="file.status === 'requires-trust'" type="button" @click="trust(file)">确认信任</button>
          </article>
        </section>
      </aside>
    </div>
  </main>
  <p v-else role="status">{{ error || '正在读取规格…' }}</p>
</template>
