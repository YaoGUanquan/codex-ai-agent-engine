import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const mavenNames = ['pom.xml']
const gradleNames = ['build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts', 'gradle/libs.versions.toml']
const projects = [...mavenNames, ...gradleNames]
const ignored = new Set(['.git', '.gradle', '.mvn', 'node_modules', 'target', 'build', 'out', 'bin', 'src', 'gradle'])
const versions = [
  /<spring-boot\.version>\s*([34]\.[^<\s]+)\s*</,
  /<artifactId>\s*spring-boot-(?:starter-parent|dependencies)\s*<\/artifactId>\s*<version>\s*([34]\.[^<\s]+)\s*</,
  /(?:id\s*\(?\s*['"]org\.springframework\.boot['"]\s*\)?\s*version\s*\(?\s*|(?:springBoot|spring-boot|spring_boot)\s*=\s*)['"]([34]\.[^"'\s]+)['"]/,
  /id\s*=\s*"org\.springframework\.boot"[^\r\n]+version\s*=\s*"([34]\.[^"'\s]+)"/,
  /org\.springframework\.boot:spring-boot-gradle-plugin:([34]\.[\w.-]+)/,
]
const plugins = {
  surefire: /maven-surefire-plugin/, failsafe: /maven-failsafe-plugin/,
  junit: /junit|useJUnitPlatform/i, mockito: /mockito/i, jacoco: /jacoco/i,
  testcontainers: /testcontainers|@ServiceConnection/i, compose: /spring-boot-docker-compose|spring\.docker\.compose/,
}
const engines = {
  postgres: /postgres|jdbc:postgresql/i, mysql: /mysql|jdbc:mysql/i, mariadb: /mariadb/i,
  sqlserver: /mssql|sqlserver/i, oracle: /ojdbc|jdbc:oracle/i, mongodb: /mongodb/i,
  redis: /redis/i, neo4j: /neo4j/i, h2: /\bh2\b|jdbc:h2/i,
}
const configPrefix = /^(?:application(?:-[-\w]+)?\.(?:yaml|yml|properties)|(?:docker-)?compose(?:[.-][\w-]+)?\.ya?ml)$/i

function scan(root, limit, accept, descend, maxDepth = 8) {
  const results = []
  const pending = [[root, 0]]
  let visited = 0
  while (pending.length) {
    const [current, depth] = pending.pop()
    for (const child of readdirSync(current, { withFileTypes: true })) {
      if (++visited > limit) throw Error('Project discovery limit reached. Profile the intended module directly.')
      const next = join(current, child.name)
      if (child.isFile() && accept(child.name)) results.push(next)
      if (depth < maxDepth && child.isDirectory() && descend(child.name)) pending.push([next, depth + 1])
    }
  }
  return results.sort()
}

function safeSource(path) {
  if (!existsSync(path)) return null
  const file = lstatSync(path)
  if (!file.isFile() || file.size > 1024 * 1024) return null
  return readFileSync(path, 'utf8').replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, '')
}

export function profileProject(path = '.') {
  const root = realpathSync(path)
  const rel = path => relative(root, path).split(sep).join('/') || '.'
  const roots = new Set([root])
  for (const path of scan(root, 16_000, name => ['pom.xml', 'build.gradle', 'build.gradle.kts'].includes(name), name => !ignored.has(name) && !name.startsWith('.'))) {
    roots.add(resolve(path, '..'))
  }
  const rootSources = projects.map(name => join(root, name)).filter(path => safeSource(path) !== null)
  const result = { schemaVersion: 1, modules: [] }
  for (const module of roots) {
    const paths = projects.map(name => join(module, name)).filter(path => safeSource(path) !== null)
    if (!paths.length) continue
    const maven = paths.some(path => path.endsWith('pom.xml'))
    const gradle = paths.some(path => /gradle/.test(rel(path)))
    const managers = [...(maven ? ['maven'] : []), ...(gradle ? ['gradle'] : [])]
    const descriptors = [...new Set([...paths, ...rootSources])].map(path => [path, safeSource(path)])
    const directVersions = []
    const inheritedVersions = []
    for (const [path, text] of descriptors) {
      for (const re of versions) {
        const version = re.exec(text)?.[1]
        if (version) (paths.includes(path) ? directVersions : inheritedVersions).push({ version, source: rel(path) })
      }
    }
    const evidence = directVersions.length ? directVersions : inheritedVersions
    const unique = [...new Set(evidence.map(item => item.version))]
    const testRoots = ['src/test', 'src/integrationTest', 'src/it'].map(name => join(module, name))
      .filter(path => existsSync(path) && lstatSync(path).isDirectory())
    const testFiles = testRoots.flatMap(path => scan(path, 16_000,
      name => configPrefix.test(name) || /\.(java|kt|groovy)$/.test(name), () => true))
    for (const parent of [module, ...(module === root ? [] : [root])]) {
      for (const child of readdirSync(parent, { withFileTypes: true })) {
        if (child.isFile() && /^(?:docker-)?compose(?:[.-][\w-]+)?\.ya?ml$/i.test(child.name)) testFiles.push(join(parent, child.name))
      }
    }
    const sources = [...new Map([...descriptors, ...testFiles.map(path => [path, safeSource(path) ?? ''])]).entries()]
    const match = patterns => Object.fromEntries(Object.entries(patterns).flatMap(([name, expression]) => {
      const files = sources.filter(([, text]) => expression.test(text)).map(([path]) => rel(path))
      return files.length ? [[name, files]] : []
    }))
    result.modules.push({
      path: rel(module), managers,
      wrappers: [...(maven && existsSync(join(root, process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw')) ? ['maven'] : []),
        ...(gradle && existsSync(join(root, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew')) ? ['gradle'] : [])],
      boot: unique.length === 1 ? { version: unique[0], major: Number(unique[0][0]), evidence } : {
        version: null, major: null, evidence, reason: unique.length ? 'conflicting-declarations' : 'version-unresolved',
      },
      plugins: match(plugins), databases: match(engines), testRoots: testRoots.map(rel),
      resources: [...new Set(testFiles.filter(path => configPrefix.test(path.split(sep).at(-1))).map(rel))],
    })
  }
  return result
}

export function chooseIntegration({ existing, dockerReady, external }) {
  const eligible = external?.authorized === true && external?.isolated === true
    && external?.configured === true && typeof external?.profile === 'string' && /^[a-z0-9][a-z0-9_.-]*$/i.test(external.profile)
  if (existing && !['testcontainers', 'compose', 'external'].includes(existing)) throw Error('Unsupported integration resource type')
  if (existing === 'external') return eligible ? { mode: 'external', profile: external.profile } : { mode: 'blocked', reason: 'external-profile-required' }
  if (dockerReady === true) return { mode: existing ?? 'testcontainers' }
  if (eligible) return { mode: 'external', profile: external.profile }
  return { mode: 'blocked', reason: 'docker-or-isolated-profile-required' }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const [target, input, ...extra] = process.argv.slice(2)
    if (target === '--integration') {
      const source = input && safeSource(resolve(input))
      if (!source || extra.length) throw Error('Usage: node spring-profile.mjs --integration <preflight.json>')
      const selected = chooseIntegration(JSON.parse(source))
      console.log(JSON.stringify(selected, null, 2))
      if (selected.mode === 'blocked') process.exitCode = 2
    } else {
      if (input) throw Error('Usage: node spring-profile.mjs [project-root]')
      console.log(JSON.stringify(profileProject(target), null, 2))
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}
