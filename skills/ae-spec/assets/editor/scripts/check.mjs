import { workspace } from '../core/workspace.mjs'
import { documentFor } from '../core/html.mjs'

try {
  const current = workspace(process.cwd(), { strict: true })
  const html = documentFor(current.spec, current.render)
  console.log(JSON.stringify({ status: 'passed', pages: current.spec.pages.length, components: current.catalogue.length,
    revision: current.spec.revision, htmlBytes: Buffer.byteLength(html), fingerprint: current.fingerprint }))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
