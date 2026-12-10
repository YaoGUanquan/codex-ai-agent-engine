import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { once } from 'node:events'
import { stripVTControlCharacters } from 'node:util'

const repo = fileURLToPath(new URL('..', import.meta.url))
const provided = process.env.PROTOTYPE_TEST_WORKSPACE
// Vite compares module paths with the workspace path on Windows. Start from the
// real path so aliases and case differences in the runner's temp path agree.
const runTemp = provided ? null : mkdtempSync(join(realpathSync(process.env.RUNNER_TEMP ?? tmpdir()), 'prototype-browser-smoke-'))
const root = provided ? realpathSync(provided) : join(runTemp, 'ae', 'spec', 'smoke')
let server, browser

function node(args, { cwd = root, success = true } = {}) {
  const result = spawnSync(process.execPath, args, { cwd, timeout: 150_000, encoding: 'utf8', windowsHide: true })
  if (result.error || result.signal) throw Error('Subprocess could not finish', { cause: result.error })
  if (success !== (result.status === 0)) throw Error('Subprocess failed: ' + result.stderr)
  return result
}

const write = (name, value) => writeFileSync(join(root, name), JSON.stringify(value, null, 2))
const readSpec = () => JSON.parse(readFileSync(join(root, 'spec.json'), 'utf8'))
const waitSaved = page => page.getByText(/已保存 · 修订/).waitFor()
const element = (id, component, props = {}, extras = {}) => ({
  id, component, x: 24, y: 36, width: 155, height: 45, props, hotspots: [], ...extras,
})
const spot = (id, label, target, action = 'navigate', x = 0) => ({ id, label, target, action, x, y: 0, width: 50, height: 100 })

try {
  if (!provided) {
    node([join(repo, 'skills/ae-spec/scripts/init.mjs'), 'smoke', 'Prototype smoke'], { cwd: runTemp })
    if (!process.env.npm_execpath) throw Error('Invoke this check using npm run check:prototype-browser')
    node([process.env.npm_execpath, 'ci', '--ignore-scripts', '--no-audit', '--no-fund'])
    if (!process.env.PROTOTYPE_CHROMIUM_CHANNEL) {
      const systemDependencies = process.platform === 'linux' && process.env.GITHUB_ACTIONS === 'true' ? ['--with-deps'] : []
      node([join(root, 'node_modules/playwright/cli.js'), 'install', ...systemDependencies, 'chromium'])
    }
  }
  node([join(root, 'node_modules/vite/bin/vite.js'), 'build'])
  const spec = readSpec()
  assert.equal(spec.revision, 0, 'Use a fresh synthetic workspace')
  mkdirSync(join(root, 'catalog'), { recursive: true })
  writeFileSync(join(root, 'catalog', 'custom.js'), [
    'export default {id:"comp-card",label:"自定义卡片",props:{},',
    'render(p){return "<strong>受信任组件</strong><script>document.body.dataset.custom = 1</script>"}}',
  ].join('\n'))
  const customModule = await import(pathToFileURL(join(root, 'core/workspace.mjs')).href)
  const [{ name, digest }] = customModule.workspace(root).statuses
  assert.equal(customModule.workspace(root).statuses[0].status, 'requires-trust')
  customModule.approveExtension(root, name, digest)
  const buttons = element('open', 'comp-toolbar', { items: ['详情', '帮助'] }, { y: 8, width: 170,
    hotspots: [spot('details', '打开详情', 'detail'), spot('help', '打开帮助', 'help', 'navigate', 50)] })
  const card = element('card', 'comp-card', {}, { x: 25, y: 290 })
  const qr = element('qr', 'comp-qrcode', { text: '订单二维码', value: '订单 #123' }, { x: 26, y: 350, width: 90, height: 90 })
  const signature = element('signature', 'comp-signature', {}, { x: 185, y: 370, width: 270, height: 110 })
  spec.pages[0] = { ...spec.pages[0], width: 720, height: 510, elements: [buttons, card, qr, signature] }
  spec.pages.push({ id: 'detail', name: '详情弹窗', type: 'modal', width: 390, height: 450,
    elements: [element('title', 'comp-title', { text: '明细' })] })
  spec.pages.push({ id: 'help', name: '记录抽屉', type: 'right-drawer', width: 390, height: 450,
    elements: [element('back', 'comp-button', { text: '返回' }, { hotspots: [spot('back', '返回记录', null, 'back')] })] })
  spec.pages.push({ id: 'mobile', name: '移动页', type: 'page', width: 390, height: 810, elements: [] })
  write('spec.json', spec)
  const completeCatalog = customModule.workspace(root)
  for (const { id } of completeCatalog.catalogue) {
    assert.match(completeCatalog.render(element('catalog-test', id)), /<[\w-]+/, id)
  }

  server = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), '--port', '0'], { cwd: root, windowsHide: true })
  let timeout
  const address = await new Promise((resolve, reject) => {
    let stdout = '', stderr = ''
    const startupError = message => Error(`${message}\n${stripVTControlCharacters(stdout + stderr).trim()}`.trim())
    timeout = setTimeout(() => reject(startupError('Timed out waiting for the Vite address')), 30_000)
    server.once('error', reject)
    server.once('close', (code, signal) => reject(startupError(`Vite exited: ${signal ?? code}`)))
    server.stderr.on('data', data => { stderr += data })
    server.stdout.on('data', data => {
      stdout += data
      const address = /http:\/\/127\.0\.0\.1:\d+\//.exec(stripVTControlCharacters(stdout))?.[0]
      if (address) resolve(address)
    })
  }).finally(() => clearTimeout(timeout))
  const require = createRequire(join(root, 'package.json'))
  const { chromium } = require('playwright')
  browser = await chromium.launch({ channel: process.env.PROTOTYPE_CHROMIUM_CHANNEL, headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  page.on('pageerror', error => console.error('Editor error:', error))
  page.on('response', response => {
    if (!response.ok() && response.status() >= 400) console.error(response.status(), response.url())
  })
  const workspaceResponse = page.waitForResponse(response => response.url().endsWith('/prototype-api/workspace'), { timeout: 15_000 })
  workspaceResponse.catch(() => {})
  await page.goto(address)
  const loaded = await workspaceResponse
  assert.ok(loaded.ok(), 'Editor workspace request failed: ' + await loaded.text())
  await waitSaved(page)
  const stale = await browser.newPage()
  await stale.goto(address)
  await waitSaved(stale)
  const canvas = page.getByLabel('设计画布')
  const textPalette = page.locator('.catalogue').getByRole('button', { name: '正文', exact: true })
  await textPalette.dragTo(canvas, { targetPosition: { x: 60, y: 150 } })
  const component = canvas.locator('.canvas-item').last()
  await component.dblclick({ position: { x: 25, y: 20 } })
  await page.getByLabel('就地编辑文字').fill('这里是修订后的文字')
  await page.getByLabel('就地编辑文字').press('Enter')
  await waitSaved(page)
  assert.equal(readSpec().pages[0].elements.at(-1).props.text, '这里是修订后的文字')
  await component.getByText('这里是修订后的文字').waitFor()
  const beforeMove = readSpec().pages[0].elements.at(-1)
  const box = await component.boundingBox()
  await page.mouse.move(box.x + 20, box.y + 20)
  await page.mouse.down()
  await page.mouse.move(box.x + 46, box.y + 52)
  await page.mouse.up()
  await waitSaved(page)
  assert.notEqual(readSpec().pages[0].elements.at(-1).x, beforeMove.x)
  assert.equal(await component.getByRole('button', { name: /^缩放/ }).count(), 8)
  const handle = await component.getByRole('button', { name: '缩放 se' }).boundingBox()
  await page.mouse.move(handle.x + 5, handle.y + 5)
  await page.mouse.down()
  await page.mouse.move(handle.x + 33, handle.y + 22)
  await page.mouse.up()
  await waitSaved(page)
  assert.ok(readSpec().pages[0].elements.at(-1).width > beforeMove.width)

  await page.getByRole('button', { name: '图层', exact: true }).click()
  await page.locator('.inspector').getByRole('button', { name: '自定义卡片' }).click({ modifiers: ['Shift'] })
  await page.getByRole('button', { name: '组合', exact: true }).click()
  await waitSaved(page)
  let items = readSpec().pages[0].elements
  assert.equal(items.find(item => item.id === 'card').group, items.at(-1).group)
  assert.ok(items.at(-1).group)
  await page.getByRole('button', { name: '撤销' }).click()
  await waitSaved(page)
  assert.equal(readSpec().pages[0].elements.at(-1).group, null)
  await page.getByRole('button', { name: '重做' }).click()
  await waitSaved(page)
  assert.ok(readSpec().pages[0].elements.at(-1).group)
  await page.getByRole('button', { name: '批注', exact: true }).click()
  await page.getByLabel('批注内容').fill('复核字段规则')
  await page.getByRole('button', { name: '添加批注' }).click()
  await waitSaved(page)
  await page.getByRole('button', { name: '定位', exact: true }).click()
  await page.getByRole('button', { name: '关闭', exact: true }).click()
  await waitSaved(page)
  assert.equal(readSpec().annotations[0].status, 'closed')
  await page.getByRole('button', { name: '重新打开' }).click()
  await waitSaved(page)
  await stale.getByLabel('规格名称').fill('冲突尝试')
  await stale.getByLabel('规格名称').press('Tab')
  await stale.getByText('保存失败', { exact: true }).waitFor()
  assert.equal(readSpec().title, spec.title)
  assert.equal(await stale.getByLabel('规格名称').inputValue(), '冲突尝试')
  await stale.close()
  await page.reload()
  await waitSaved(page)
  await page.locator('.canvas-item').last().getByText('这里是修订后的文字').waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: /移动页/ }).click()
  const mobile = page.locator('.canvas-controls')
  assert.match(await mobile.innerText(), /390 × 810/)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  await page.close()

  const current = readSpec()
  node(['scripts/export.mjs'], { success: false })
  node(['scripts/approve.mjs', String(current.revision)])
  write('spec.json', { ...current, revision: current.revision + 1 })
  node(['scripts/export.mjs'], { success: false })
  node(['scripts/approve.mjs', String(current.revision + 1)])
  node(['scripts/export.mjs'])
  const delivery = join(root, 'dist', 'revision-' + (current.revision + 1))
  assert.equal(readdirSync(join(delivery, 'pages')).length, spec.pages.length * 2)
  const { unzipSync } = require('fflate')
  const zip = unzipSync(readFileSync(join(delivery, 'delivery.zip')))
  assert.deepEqual(Object.keys(zip).sort(), [
    'README.txt', 'annotations.json', 'spec.html', 'spec.json',
    ...spec.pages.flatMap(({ id }) => [`pages/${id}.png`, `pages/${id}.svg`]),
  ].sort())
  assert.deepEqual([...zip['pages/home.png'].subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  assert.match(Buffer.from(zip['pages/home.svg']).toString('utf8'), /foreignObject/)
  assert.equal(JSON.parse(Buffer.from(zip['annotations.json']).toString('utf8'))[0].text, '复核字段规则')

  const offline = await browser.newContext({ offline: true })
  const exported = await offline.newPage()
  const requests = []
  exported.on('request', req => { if (/^https?:/.test(req.url())) requests.push(req.url()) })
  await exported.goto(pathToFileURL(join(delivery, 'spec.html')).href)
  await exported.getByRole('img', { name: '订单二维码' }).locator('path').waitFor()
  const signingCanvas = exported.getByLabel('签字画板')
  const signatureBox = await signingCanvas.boundingBox()
  await exported.mouse.move(signatureBox.x + 8, signatureBox.y + 10)
  await exported.mouse.down()
  await exported.mouse.move(signatureBox.x + 70, signatureBox.y + 30, { steps: 6 })
  await exported.mouse.up()
  const hasInk = () => signingCanvas.evaluate(canvas => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some((value, i) => i % 4 === 3 && value > 0))
  assert.equal(await hasInk(), true)
  await exported.getByRole('button', { name: '清空', exact: true }).click()
  assert.equal(await hasInk(), false)
  await exported.getByRole('button', { name: '打开详情' }).click()
  await exported.getByRole('dialog', { name: '详情弹窗' }).waitFor()
  await exported.keyboard.press('Escape')
  await exported.getByRole('button', { name: '打开帮助' }).click()
  await exported.getByRole('dialog', { name: '记录抽屉' }).waitFor()
  await exported.getByRole('button', { name: '返回记录' }).click()
  await exported.getByRole('button', { name: '移动页' }).click()
  await exported.getByRole('button', { name: '返回', exact: true }).click()
  assert.equal(await exported.locator('body').getAttribute('data-custom'), null)
  assert.deepEqual(requests, [])
  await offline.close()
  const beforeBrokenExtension = readSpec()
  writeFileSync(join(root, 'catalog', 'custom.js'), 'export default {id:"comp-card",label:"坏组件",render(){throw Error("renderer failed")}}')
  const broken = customModule.workspace(root).statuses[0]
  assert.equal(broken.status, 'requires-trust')
  customModule.approveExtension(root, broken.name, broken.digest)
  assert.match(node(['scripts/approve.mjs', String(beforeBrokenExtension.revision)], { success: false }).stderr, /custom\.js/)
  console.log(JSON.stringify({ editor: 'passed', export: 'passed', offlineRequests: requests.length, pages: spec.pages.length }))
} finally {
  try {
    await browser?.close()
  } finally {
    if (server?.pid && server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit')
      server.kill()
      await exited
    }
    if (runTemp) {
      assert.ok(resolve(root).startsWith(resolve(runTemp) + sep))
      rmSync(runTemp, { recursive: true, force: true })
    }
  }
}
