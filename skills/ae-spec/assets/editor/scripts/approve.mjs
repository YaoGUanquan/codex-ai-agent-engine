import { join } from 'node:path'
import { workspace, writeJSON } from '../core/workspace.mjs'
import { documentFor } from '../core/html.mjs'

try {
  const root = process.cwd()
  const current = workspace(root, { strict: true })
  if (process.argv[2] !== String(current.spec.revision) || process.argv.length !== 3) throw Error('请提供用户已确认的当前修订号')
  documentFor(current.spec, current.render)
  writeJSON(join(root, '.approval.json'), { revision: current.spec.revision, fingerprint: current.fingerprint })
  console.log('已记录修订 ' + current.spec.revision)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
