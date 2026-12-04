import { basename, resolve } from 'node:path'

export default async function* gateReporter(source) {
  const counts = { passed: 0, failed: 0, skipped: 0 }
  for await (const { type, data } of source) {
    if (!['test:pass', 'test:fail'].includes(type) || data.details?.type === 'suite') continue
    const fileRecord = data.file && data.line === 1 && data.column === 1
      && (data.name === basename(data.file) || resolve(data.name) === resolve(data.file))
    if (fileRecord) continue
    if (data.skip || data.todo) counts.skipped++
    else if (type === 'test:fail') counts.failed++
    else counts.passed++
  }
  yield JSON.stringify(counts) + '\n'
}
