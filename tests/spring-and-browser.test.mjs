import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { chooseIntegration, profileProject } from '../skills/ae-integration-test/scripts/spring-profile.mjs'
import { slipwing, verifyBrowser } from '../skills/ae-spec/scripts/browser.mjs'

test('Spring profile distinguishes Maven inheritance and Boot 4 Gradle modules without emitting configuration values', t => {
  const root = mkdtempSync(join(tmpdir(), 'spring-profile-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  for (const [path, text] of Object.entries({
    'pom.xml': '<project><parent><artifactId>spring-boot-starter-parent</artifactId><version>3.5.16</version></parent></project>',
    'billing/pom.xml': '<project><artifactId>billing</artifactId><dependencies><dependency><artifactId>postgresql</artifactId></dependency></dependencies></project>',
    'billing/src/test/resources/application-test.properties': 'spring.datasource.url=jdbc:postgresql://sample/user\nspring.datasource.password=REDACTION_SENTINEL',
    'orders/build.gradle.kts': 'plugins { id("org.springframework.boot") version "4.0.10" }; tasks.test { useJUnitPlatform() }',
  })) {
    const file = join(root, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  const profile = profileProject(root)
  const modules = Object.fromEntries(profile.modules.map(item => [item.path, item]))
  assert.deepEqual(modules.billing.managers, ['maven'])
  assert.equal(modules.billing.boot.major, 3)
  assert.equal(modules.billing.boot.evidence[0].source, 'pom.xml')
  assert.ok(modules.billing.databases.postgres.length)
  assert.equal(modules.orders.boot.major, 4)
  assert.deepEqual(modules.orders.managers, ['gradle'])
  assert.doesNotMatch(JSON.stringify(profile), /REDACTION_SENTINEL/)
})

test('external integration requires all three authorization and isolation facts', () => {
  assert.deepEqual(chooseIntegration({ existing: 'compose', dockerReady: true }), { mode: 'compose' })
  assert.equal(chooseIntegration({ dockerReady: false, external: { profile: 'test', authorized: true, configured: true } }).mode, 'blocked')
  assert.deepEqual(chooseIntegration({ dockerReady: false, external: { profile: 'test', authorized: true, isolated: true, configured: true } }),
    { mode: 'external', profile: 'test' })
})

test('browser falls back on startup failure but never after a page assertion fails', async () => {
  assert.equal(slipwing({ platform: 'win32', arch: 'x64', nodeVersion: '20.19.0' }), null)
  const scenario = { url: 'http://127.0.0.1:8787/', steps: [{ action: 'expectText', text: 'Saved' }] }
  const browser = { version: 'fixture', open() {}, close() {}, snapshot: () => 'Saved' }
  const unavailable = await verifyBrowser(scenario, {
    slipwing: () => null,
    playwright: () => ({ ...browser, name: 'playwright' }),
  })
  assert.equal(unavailable.status, 'passed')
  assert.equal(unavailable.tool.name, 'playwright')
  assert.deepEqual(unavailable.startup, [{ tool: 'slipwing', status: 'unavailable' }])
  const requested = await verifyBrowser({ ...scenario, tool: 'slipwing' }, {
    slipwing: () => null,
    playwright: () => { throw Error('unexpected fallback') },
  })
  assert.equal(requested.status, 'blocked')
  const startup = await verifyBrowser(scenario, {
    slipwing: () => ({ ...browser, name: 'slipwing', open() { throw Error('Startup failed') } }),
    playwright: () => ({ ...browser, name: 'playwright' }),
  })
  assert.equal(startup.status, 'passed')
  assert.equal(startup.tool.name, 'playwright')
  const failure = await verifyBrowser(scenario, {
    slipwing: () => ({ ...browser, name: 'slipwing', snapshot: () => 'Saving' }),
    playwright: () => { throw Error('unexpected fallback') },
  })
  assert.equal(failure.status, 'failed')
  assert.equal(failure.cleanup, 'passed')
  assert.doesNotMatch(JSON.stringify(failure), /Saved|Saving|127\.0\.0\.1/)
})
