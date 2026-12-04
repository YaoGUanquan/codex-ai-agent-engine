import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { escapeHtml as text } from './model.mjs'
import { mountPrototype } from './preview.mjs'

export const prototypeCss = readFileSync(new URL('../prototype.css', import.meta.url), 'utf8')
const runtime = '(' + mountPrototype.toString() + ')(document.querySelector("[data-prototype]"), JSON.parse(document.getElementById("entry").textContent));'
const signature = createHash('sha256').update(runtime).digest('base64')

const bounds = object => 'left:' + object.x + 'px;top:' + object.y + 'px;width:' + object.width + 'px;height:' + object.height + 'px'
export function renderPage(page, render) {
  return '<div class="prototype-canvas" style="width:' + page.width + 'px;height:' + page.height + 'px">'
    + page.elements.map(element => {
      const spots = element.hotspots.map(spot => '<button type="button" class="prototype-hotspot" data-nav="' + text(spot.action)
        + '" data-target="' + text(spot.target ?? '') + '" aria-label="' + text(spot.label)
        + '" style="left:' + spot.x + '%;top:' + spot.y + '%;width:' + spot.width + '%;height:' + spot.height + '%"></button>').join('')
      return '<div class="prototype-element" style="' + bounds(element) + '">' + render(element) + spots + '</div>'
    }).join('') + '</div>'
}

export function renderPrototype(spec, render) {
  const nav = spec.pages.filter(page => page.type === 'page').map(page => '<button type="button" data-select-page="' + page.id
    + '">' + text(page.name) + '</button>').join('')
  const pages = spec.pages.map(page => '<section class="prototype-page" data-prototype-page="' + page.id + '" data-presentation="' + page.type
    + '" aria-label="' + text(page.name) + '"' + (page.type !== 'page' ? ' role="dialog" aria-modal="true"' : '') + ' hidden>'
    + '<h2 data-page-title tabindex="-1">' + text(page.name) + '</h2>'
    + (page.type !== 'page' ? '<button type="button" class="prototype-close" data-nav="close" aria-label="关闭">×</button>' : '')
    + renderPage(page, render) + '</section>').join('')
  return '<main data-prototype><header class="prototype-toolbar"><strong>' + text(spec.title) + '</strong><nav aria-label="页面">'
    + nav + '<button type="button" data-nav="back">返回</button></nav></header><div class="prototype-pages">' + pages + '</div></main>'
}

export function documentFor(spec, render, page) {
  const csp = "default-src 'none'; script-src 'sha256-" + signature
    + "'; style-src 'unsafe-inline'; img-src data:; media-src data:; base-uri 'none'; form-action 'none'; connect-src 'none'"
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<meta http-equiv="Content-Security-Policy" content="' + csp + '"><title>' + text(spec.title) + '</title><style>' + prototypeCss
    + '</style></head><body>' + (page ? renderPage(page, render) : renderPrototype(spec, render)
      + '<script type="application/json" id="entry">' + JSON.stringify({ startPage: spec.startPage }) + '</script><script>' + runtime + '</script>')
    + '</body></html>'
}
