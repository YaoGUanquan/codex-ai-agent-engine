import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { zipSync } from 'fflate'
import { chromium } from 'playwright'
import { documentFor, prototypeCss } from '../core/html.mjs'
import { annotationTarget } from '../core/model.mjs'
import { toJSON, workspace } from '../core/workspace.mjs'

const root = process.cwd()
const output = join(root, 'dist')
const staging = join(output, '.export-' + randomUUID())
let browser
let completed = false
try {
  const current = workspace(root, { strict: true })
  const { spec, assets, fingerprint } = current
  const approvalFile = join(root, '.approval.json')
  if (!existsSync(approvalFile) || !lstatSync(approvalFile).isFile()) throw Error('先由用户确认修订，再运行 npm run approve -- <修订号>')
  const approval = JSON.parse(readFileSync(approvalFile, 'utf8'))
  if (approval.revision !== spec.revision || approval.fingerprint !== fingerprint) throw Error('规格、素材或扩展已改变，请重新确认后导出')
  const target = join(output, 'revision-' + spec.revision)
  if (existsSync(target)) throw Error('该修订已有正式产物。请保留原件或在确认清理后重试。')
  mkdirSync(output, { recursive: true })
  if (!lstatSync(output).isDirectory()) throw Error('导出目录须是工作区内的普通目录')
  mkdirSync(staging)
  const files = { 'spec.html': Buffer.from(documentFor(spec, current.render)), 'spec.json': Buffer.from(toJSON(spec)),
    'annotations.json': Buffer.from(toJSON(spec.annotations.map(item => ({ ...item, orphan: annotationTarget(spec, item).orphan })))),
    'README.txt': Buffer.from('双击打开 spec.html 可离线交互。PNG 与 SVG 位于 pages/。修订：' + spec.revision + '\n'),
    ...assets.files,
  }
  const channel = process.env.PROTOTYPE_CHROMIUM_CHANNEL
  if (channel && !['chrome', 'msedge', 'chromium'].includes(channel)) throw Error('请选择 chrome、msedge 或 chromium')
  browser = await chromium.launch({ channel, headless: true })
  const context = await browser.newContext({ offline: true, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const shotFile = join(staging, '.page.html')
  for (const item of spec.pages) {
    await page.setViewportSize({ width: item.width, height: item.height })
    writeFileSync(shotFile, documentFor(spec, current.render, item))
    await page.goto(pathToFileURL(shotFile).href)
    await page.evaluate(() => document.fonts.ready)
    const canvas = page.locator('.prototype-canvas')
    files['pages/' + item.id + '.png'] = await canvas.screenshot()
    const fragment = await canvas.evaluate(element => new XMLSerializer().serializeToString(element))
    files['pages/' + item.id + '.svg'] = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + item.width + '" height="' + item.height
      + '" viewBox="0 0 ' + item.width + ' ' + item.height + '"><foreignObject width="100%" height="100%">'
      + '<div xmlns="http://www.w3.org/1999/xhtml"><style><![CDATA[' + prototypeCss + ']]></style>' + fragment + '</div></foreignObject></svg>')
  }
  await browser.close()
  browser = null
  if (workspace(root, { strict: true }).fingerprint !== fingerprint) throw Error('导出期间规格已改变，请重新确认修订')
  rmSync(shotFile)
  mkdirSync(join(staging, 'pages'))
  for (const [path, data] of Object.entries(files)) {
    if (path.startsWith('assets/')) continue
    writeFileSync(join(staging, path), data)
  }
  writeFileSync(join(staging, 'delivery.zip'), zipSync(files, { level: 6 }))
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(staging, target)
      break
    } catch (failure) {
      if (attempt === 5 || !['EACCES', 'EPERM', 'EBUSY'].includes(failure.code) || existsSync(target)) throw failure
      await delay(150 * (attempt + 1))
    }
  }
  completed = true
  console.log(target)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  try {
    await browser?.close()
  } finally {
    if (!completed && existsSync(staging)) rmSync(staging, { recursive: true })
  }
}
