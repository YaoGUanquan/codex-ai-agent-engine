import { saveSpec, workspace, approveExtension } from './workspace.mjs'
import { documentFor } from './html.mjs'

function json(res, code, data) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(data))
}

async function body(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) throw Error('Expected JSON')
  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > 2 * 1024 * 1024) throw Error('提交内容超过 2 MiB')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export function editorService() {
  return {
    name: 'prototype-workspace-api',
    configureServer(server) {
      if (server.config.server.host !== '127.0.0.1') throw Error('原型编辑服务仅支持绑定 127.0.0.1')
      const root = server.config.root
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/prototype-api/')) return next()
        const host = req.headers.host ?? ''
        if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(host)) return json(res, 403, { error: '循环地址验证失败' })
        const route = new URL(req.url, 'http://' + host)
        if (req.method === 'POST' && (req.headers.origin !== 'http://' + host || req.headers['x-prototype-editor'] !== '1')) {
          return json(res, 403, { error: '编辑请求来源验证失败' })
        }
        try {
          if (req.method === 'GET' && route.pathname === '/prototype-api/workspace') {
            const { spec, catalogue, statuses, assets } = workspace(root)
            return json(res, 200, { spec, catalogue, statuses, assetError: assets.error })
          }
          if (req.method === 'POST' && route.pathname === '/prototype-api/save') {
            return json(res, 200, saveSpec(root, await body(req)))
          }
          if (req.method === 'POST' && route.pathname === '/prototype-api/trust') {
            const { name, digest } = await body(req)
            return json(res, 200, { name: approveExtension(root, name, digest) })
          }
          if (req.method === 'POST' && route.pathname === '/prototype-api/render') {
            const { elements } = await body(req)
            if (!Array.isArray(elements) || elements.length > 400) throw Error('无效的画布组件请求')
            const current = workspace(root)
            return json(res, 200, elements.map(element => {
              try {
                return { id: element.id, html: current.render(element) }
              } catch (error) {
                return { id: element.id, message: error.message }
              }
            }))
          }
          if (req.method === 'GET' && route.pathname === '/prototype-api/preview') {
            const current = workspace(root, { strict: true })
            const html = documentFor(current.spec, current.render)
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
            return res.end(html)
          }
          return json(res, 404, { error: '没有对应的请求' })
        } catch (error) {
          return json(res, error.status ?? 400, { error: error.message })
        }
      })
    },
  }
}
