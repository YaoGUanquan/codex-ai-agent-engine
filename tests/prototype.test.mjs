import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { annotationTarget, newSpec, resizeBox, validateSpec } from '../skills/ae-spec/assets/editor/core/model.mjs'
import { renderBuiltin } from '../skills/ae-spec/assets/editor/core/catalog.mjs'

const core = new URL('../skills/ae-spec/assets/editor/core/', import.meta.url)
const load = name => JSON.parse(readFileSync(new URL(name, core), 'utf8'))

test('bundled directory renders all 82 entries and does not interpolate unescaped content', () => {
  const entries = load('catalog-index.json')
  assert.equal(entries.length, 82)
  assert.equal(new Set(entries.map(entry => entry.id)).size, 82)
  for (const entry of entries) {
    const markup = renderBuiltin(entry, { text: '<em>unsafe</em>' })
    assert.match(markup, /<[\w-]+/, entry.id)
    assert.doesNotMatch(markup, /<em>unsafe<\/em>/, entry.id)
  }
})

test('spec permits retained annotations on deleted elements but rejects dangling navigation and external assets', () => {
  const model = newSpec('test')
  const item = { id: 'button', component: 'comp-button', x: 0, y: 0, width: 48, height: 40, props: {}, hotspots: [] }
  const comment = { id: 'comment', pageId: 'home', elementId: item.id, status: 'open', text: 'Review', severity: 'high', type: 'issue' }
  model.pages[0].elements.push(item)
  model.annotations.push(comment)
  assert.equal(annotationTarget(validateSpec(model), comment).orphan, false)
  model.pages[0].elements.pop()
  assert.equal(annotationTarget(validateSpec(model), comment).orphan, true)
  model.pages[0].elements.push(item)
  item.hotspots = [{ id: 'hotspot', action: 'navigate', label: 'Missing', target: 'missing', x: 0, y: 0, width: 100, height: 100 }]
  assert.throws(() => validateSpec(model), /跳转目标/)
  item.hotspots = []
  model.assets.logo = 'http://example.invalid/logo.png'
  assert.throws(() => validateSpec(model), /素材/)
})

test('opposite corners remain anchored when a resize hits the minimum', () => {
  const box = { x: 15, y: 15, width: 40, height: 40 }
  assert.deepEqual(resizeBox(box, 'nw', 75, 70), { x: 43, y: 43, width: 12, height: 12 })
  assert.deepEqual(resizeBox(box, 'se', -90, -90), { x: 15, y: 15, width: 12, height: 12 })
})
