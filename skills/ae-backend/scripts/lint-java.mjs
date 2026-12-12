import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function verifyScanned(workspace, files) {
  const report = readFileSync(join(workspace, 'target/checkstyle-result.xml'), 'utf8')
  const reported = new Set(Array.from(report.matchAll(/<file name="([^"]+)"/g), match => match[1]))
  for (const file of files) {
    const xmlPath = file.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    if (!reported.has(xmlPath)) throw Error(`Not scanned: ${file}`)
  }
  console.log(`Checked ${files.length} Java file(s)`)
  return report.includes('<error ')
}

function lint(path, selected) {
  const directory = statSync(path).isDirectory()
  const sources = directory ? path : dirname(path)
  const files = directory ? readdirSync(path, { recursive: true }).filter(f => extname(f) === '.java' && statSync(join(path, f)).isFile()).map(f => join(path, f)) : [path]
  if (!files.length || files.some(f => extname(f) !== '.java')) throw Error(`No Java sources: ${path}`)
  if (!directory && /[,*?]/.test(basename(path))) throw Error('File name cannot be expressed as a single Maven include')
  const bundled = fileURLToPath(new URL('../assets/lint/java/', import.meta.url))
  const workspace = mkdtempSync(join(tmpdir(), 'project-checkstyle-'))
  try {
    const template = readFileSync(join(bundled, 'checkstyle.xml'), 'utf8')
    const found = new Set()
    // Only filter direct TreeWalker checks in the shipped template.
    const config = template.replace(/^        <module name="([^"]+)"(?:\s*\/>|>[\s\S]*?^        <\/module>)/gm, (block, name) => {
      found.add(name)
      return !selected || selected.includes(name) ? block : ''
    })
    if (selected?.some(name => !found.has(name))) throw Error('Unknown Checkstyle rule in --only')
    writeFileSync(join(workspace, 'checkstyle.xml'), config)
    const pom = readFileSync(join(bundled, 'lint.pom.xml'), 'utf8')
    writeFileSync(join(workspace, 'lint.pom.xml'), directory ? pom : pom.replace('**/*.java', '${env.AE_LINT_JAVA_FILE}'))
    const args = ['-B', '-ntp', '-f', 'lint.pom.xml', 'validate']
    const options = {
      cwd: workspace,
      env: { ...process.env, AE_LINT_JAVA_SOURCES: sources, AE_LINT_JAVA_FILE: basename(path) },
      stdio: 'inherit',
    }
    const result = process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/d', '/c', 'mvn.cmd', ...args], options)
      : spawnSync('mvn', args, options)
    if (result.error) throw result.error
    const violations = verifyScanned(workspace, files)
    if (result.status !== 0 && !violations) throw Error('Maven failed without a Checkstyle violation')
    return violations ? 1 : 0
  } finally {
    rmSync(workspace, { recursive: true, force: true })
  }
}

const paths = process.argv.slice(2)
try {
  const selected = paths[0]?.startsWith('--only=') ? paths.shift().slice(7).split(',') : null
  if (paths.length !== 1) throw Error('Usage: node lint-java.mjs [--only=Rule,...] <java-file-or-directory>')
  // Checkstyle reports long names even when Windows supplies an 8.3 path.
  const source = process.platform === 'win32' ? realpathSync.native(paths[0]) : resolve(paths[0])
  process.exitCode = lint(source, selected)
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
