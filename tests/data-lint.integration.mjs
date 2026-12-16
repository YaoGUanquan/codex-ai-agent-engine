import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { makeTempDir } from './helpers.mjs'

const skill = fileURLToPath(new URL('../skills/ae-backend/', import.meta.url))
const mapper = 'src/OrderMapper.java'
const service = 'src/Service.java'
const mapping = 'mappers/Order.xml'
const fragments = 'mappers/Shared.xml'

function fixture(t) {
  const cwd = makeTempDir('data-lint-consumer-')
  const installed = join(cwd, 'installed')
  const project = join(cwd, 'isolated project')
  cpSync(skill, installed, { recursive: true })
  mkdirSync(project)
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  function run(command, args, cwd = project) {
    const result = spawnSync(command, args, { cwd, encoding: 'utf8', timeout: 210_000, windowsHide: true })
    if (result.error) throw result.error
    return result
  }
  function lintFrom(cwd, status, ...args) {
    const result = run(process.execPath, [join(installed, 'scripts/lint-data.mjs'), '--json', '--source', '11', ...args], cwd)
    assert.equal(result.status, status, `${result.stdout}\n${result.stderr}`)
    return JSON.parse(result.stdout)
  }
  function lint(status, ...args) {
    return lintFrom(project, status, ...args)
  }
  function lintFromShortPath(status, ...args) {
    if (process.platform !== 'win32') return lint(status, ...args)
    const shortPath = run('cmd.exe', ['/d', '/c', 'for %I in (.) do @echo %~sI'])
    assert.equal(shortPath.status, 0, shortPath.stderr)
    return lintFrom(shortPath.stdout.trim(), status, ...args)
  }
  function git(...args) {
    const result = run('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args])
    assert.equal(result.status, 0, result.stderr)
    return result.stdout.trim()
  }
  function write(path, content) {
    const file = join(project, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, content)
  }
  return { lint, lintFromShortPath, git, write }
}

const interfaceSource = `package example;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
interface OrderMapper extends BaseMapper<Order> {
  void readOrders();
  java.util.List<Order> selectByIds(java.util.List<Long> keys);
}
`

function source(body) {
  return `package example;
import java.util.List;
class Service {
  OrderMapper mapper;
  List<Long> values;
  void list(List<Long> ids) { ${body} }
  private void lookup(Long id) { mapper.selectById(id); }
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  void sequential(List<Long> ids) { ids.forEach(mapper::updateById); }
  void custom(Runner runner) { runner.forEach(mapper::selectById); }
  void different(NotADatabase other, List<Long> ids) { ids.forEach(other::selectById); }
  void mapping() { mapper.readOrders(); }
}
`
}

function hits(report, rule, state = 'current') {
  return report.findings.filter(item => item.rule === rule && item.state === state)
}

test('changed Java diagnostics are gated by occurrence, while historical items, project skips and valid batching stay usable', t => {
  const { lint, lintFromShortPath, git, write } = fixture(t)
  git('init', '-q')
  write('.gitignore', 'Ignored.java\n')
  write(mapper, interfaceSource)
  const historical = 'for (Long id : ids) { mapper.selectById(id); }'
  write(service, source(historical))
  git('add', '.')
  git('-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=.', 'commit', '-qm', 'Fixture start')
  const base = git('rev-parse', 'HEAD')
  write(service, `// comment only\n${source(historical)}`)
  write('src/Ignored.java', 'class ThisIsBroken{')
  let report = lintFromShortPath(0, '--base', base, 'src')
  assert.equal(hits(report, 'DB001', 'history').length, 1)
  assert.equal(report.files, 2)
  report = lint(0, '--base', base, '--context', mapper, '.')
  assert.equal(hits(report, 'DB001', 'history').length, 1)
  assert.equal(report.files, 2)
  write(service, source(`for (Long id : ids) {
    mapper.selectById(id);
    mapper.selectById(id);
    mapper.insert(id);
    mapper.updateById(id);
    mapper.deleteById(id);
    lookup(id);
    values.contains(id);
    values.indexOf(id);
    for (Long value : values) { }
  }
  ids.forEach(mapper::selectById);
  ids.forEach(id -> values.stream().anyMatch(id::equals));
  for (Long id : ids) {
    Runnable deferred = () -> mapper.selectById(id);
  }
  mapper.selectByIds(ids);
  for (Long id : ids) { mapper.selectList(id); }
  mapper.selectList(ids).subList(0, 1);
  ids.stream().map(mapper::selectById).distinct();
  `))
  git('add', service)
  write('src/Added.sql', 'DELETE FROM temporary_orders;')
  report = lint(1, '--base', base, 'src')
  assert.equal(hits(report, 'DB001', 'history').length, 1)
  for (const rule of ['DB001', 'DB002', 'DB003', 'DB004', 'DB005', 'DB006', 'WRITE002'])
    assert.ok(hits(report, rule, 'new').some(item => item.level === 'error'), rule)
  for (const rule of ['DB007', 'DB008', 'DB009', 'DB010', 'MEM001', 'MEM002', 'MEM003', 'MEM004'])
    assert.ok(hits(report, rule, 'new').some(item => item.level === 'review'), rule)
  assert.ok(report.findings.filter(item => item.member.includes('sequential')).every(item => item.level === 'review'))
  assert.ok(report.findings.filter(item => item.member.includes('custom')).every(item => item.level === 'review'))
  assert.equal(hits(report, 'DB001', 'new').filter(item => item.level === 'review').length, 1)
  assert.ok(report.findings.every(item => !item.member.includes('different')))
  write(service, source(`for (List<Long> batch : batches) {
    mapper.selectByIds(batch);
    mapper.selectList(Wrappers.query().in("id", batch));
  }`))
  write('src/Added.sql', 'DELETE FROM temporary_orders WHERE tenant_id = ?;')
  report = lint(0, '--full', '--only', 'sql-write', 'src')
  assert.deepEqual(report.findings, [])
  report = lint(0, '--full', 'src')
  assert.ok(report.findings.every(item => item.level !== 'error'))
})

test('changed MyBatis includes and dynamic branches link findings without executing SQL', t => {
  const { lint, write } = fixture(t)
  write(mapper, interfaceSource)
  write(service, source(''))
  write(mapping, `<!DOCTYPE mapper SYSTEM "https://invalid.example/mapper.dtd">
<mapper namespace="example.OrderMapper">
 <select id="readOrders">SELECT id FROM orders <include refid="example.Shared.scope"/></select>
 <delete id="remove">DELETE FROM orders <where>tenant_id = #{tenant}<if test="scope != null">AND id = #{scope}</if></where></delete>
 <update id="batch"><foreach collection="items" item="item" separator=";">UPDATE orders SET state = #{item.state} WHERE id = #{item.id}</foreach></update>
 <resultMap id="order" type="Order"><association property="owner" select="loadOwner"/></resultMap>
 <select id="substitution">SELECT id FROM \${table}</select>
</mapper>`)
  write(fragments, '<mapper namespace="example.Shared"><sql id="scope">WHERE id = #{key}</sql></mapper>')
  let report = lint(0, '--save-baseline', 'baseline.json', '--context', 'mappers', '--context', 'src', fragments)
  assert.equal(report.status, 'report')
  assert.equal(hits(report, 'SQL001').length, 0)
  write(fragments, '<mapper namespace="example.Shared"><sql id="scope">ORDER BY id LIMIT 40, 10</sql></mapper>')
  report = lint(0, '--baseline', 'baseline.json', '--context', 'mappers', '--context', 'src', fragments)
  assert.ok(hits(report, 'SQL005', 'new').some(item => item.member === 'example.OrderMapper.readOrders'
    && item.dependencies.includes(fragments) && item.dependencies.includes(service)))
  report = lint(1, '--full', '--context', fragments, mapping)
  assert.equal(hits(report, 'WRITE004').length, 1)
  for (const rule of ['WRITE003', 'SQL011', 'SQL000']) assert.equal(hits(report, rule).length, 1, rule)
  assert.ok(hits(report, 'SQL000').some(item => item.level === 'gap'))
  report = lint(0, '--full', '--skip', 'WRITE004', '--context', fragments, mapping)
  assert.equal(hits(report, 'WRITE004').length, 0)
  assert.equal(lint(2, '--baseline', 'baseline.json', '--only', 'sql-write', fragments).status, 'blocked')
})

test('SQL reports bounds and fixed writes and distinguishes blocked Java or XML input', t => {
  const { lint, write } = fixture(t)
  write('statements.sql', [
    'UPDATE orders SET state = 1;', 'DELETE FROM orders WHERE 1 = 1;',
    'DELETE FROM orders WHERE tenant_id = ?;', 'UPDATE orders SET state = 1 LIMIT 2;',
    'SELECT id FROM orders;', 'SELECT a.id FROM a JOIN b ON a.id = b.order_id;',
    'SELECT id FROM orders ORDER BY id LIMIT 10 OFFSET 20;', 'SELECT id FROM orders WHERE id = ? FOR UPDATE;',
    "INSERT INTO orders (state) VALUES ('first'), ('second');",
  ].join('\n'))
  write('migrations/001.sql', 'ALTER TABLE orders ADD COLUMN note VARCHAR(20);\nUPDATE orders SET state = 1;')
  write('Annotated.java', `
    import org.apache.ibatis.annotations.Delete;
    interface Annotated { @Delete("DELETE FROM orders") void clear(); }
  `)
  write('bad/Bad.java', 'class Broken { void missing( }')
  write('bad/Bad.xml', '<mapper namespace="Malformed"><select>')
  const review = lint(0, 'statements.sql', 'migrations', 'Annotated.java')
  assert.equal(review.status, 'report')
  assert.equal(hits(review, 'WRITE001').length, 1)
  assert.equal(hits(review, 'WRITE002').length, 2)
  assert.equal(hits(review, 'WRITE002').find(item => item.path === 'statements.sql').line, 2)
  for (const rule of ['SQL001', 'SQL005', 'SQL007', 'WRITE005', 'WRITE010', 'DDL006', 'DDL007'])
    assert.ok(hits(review, rule).length, rule)
  const blocked = lint(2, '--full', 'bad', 'statements.sql')
  assert.equal(hits(blocked, 'JAVA000').length, 1)
  assert.equal(hits(blocked, 'XML000').length, 1)
  assert.equal(hits(blocked, 'WRITE001').length, 1)
})
