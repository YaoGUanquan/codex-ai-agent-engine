import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { extname, resolve } from 'node:path'
import { repoRoot, walkFiles } from './files.mjs'

const files = ['tools', 'tests', 'skills'].flatMap((directory) => walkFiles(resolve(repoRoot, directory)))
  .filter((file) => ['.mjs', '.js', '.cjs'].includes(extname(file)))
const failures = []
const run = promisify(execFile)
const queue = files.values()
async function worker() {
  for (const file of queue) {
    try {
      await run(process.execPath, ['--check', file], { timeout: 10000, windowsHide: true })
    } catch (error) {
      failures.push({ file, message: error.stderr || error.message, status: error.code })
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker))
failures.sort((a, b) => a.file.localeCompare(b.file))
console.log(JSON.stringify({ status: failures.length ? 'failed' : 'ok', checked: files.length, failures }, null, 2))
process.exitCode = failures.length ? 1 : 0
