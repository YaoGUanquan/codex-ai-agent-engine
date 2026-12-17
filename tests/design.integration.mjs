import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeTempDir } from './helpers.mjs'

const skills = fileURLToPath(new URL('../skills/', import.meta.url))
function install(t, name, entry = 'lint.mjs') {
  const dir = makeTempDir('design suite ')
  const cwd = join(dir, 'sample')
  mkdirSync(cwd)
  cpSync(join(skills, `ae-${name}`), join(dir, 'installed'), { recursive: true })
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  function run(code, ...args) {
    const cli = join(dir, 'installed/scripts', entry)
    const result = spawnSync(process.execPath, [cli, ...args, '--json'], { cwd, timeout: 180000, encoding: 'utf8', maxBuffer: 8e6 })
    assert.equal(result.status, code, (result.stderr + result.stdout).slice(0, 800))
    return JSON.parse(result.stdout)
  }
  const write = (name, text) => writeFileSync(join(cwd, name), text)
  return { run, write, cwd }
}

const ui = [
  ['for(const row of rows) fetch(row.url)', 'fetch(url)', 'for(const row of [a,b]) fetch(row.url)'],
  ['Promise.all(rows.map(r=>fetch(r.url)))', 'Promise.all([fetch(a),fetch(b)])', 'Promise.all(rows.slice(0,5).map(r=>fetch(r.url)))'],
  ['fetch(url); fetch(url)', 'fetch(a); fetch(b)', 'function a(){fetch(url)} function b(){fetch(url)}'],
  ['async function f(){await fetch(a);await fetch(b)}', 'async function f(){await fetch(a)}', 'async function f(){const x=await fetch(a);await fetch(x.url)}'],
  ['rows.slice(offset,offset+size)', 'rows.slice(0, 10)', 'title.slice(offset)'],
  ['rows.map(x=>all.find(y=>y.id===x.id))', 'rows.map(x=>byId.get(x.id))', 'all.find(x=>x.id===id)'],
  ['function Page(){return rows.sort()}', 'function Page(){return rows}', 'function Page(){return useMemo(()=>rows.sort(),[rows])}'],
  ['rows.map(x=>JSON.stringify(x))', 'JSON.stringify(rows)', 'rows.map(x=>String(x))'],
  ['async function search(){const r=await fetch(url);state.rows=r}', 'async function search(){return await fetch(url)}', 'async function f(){const r=await fetch(url);if(active) state.rows=r}'],
  ['useEffect(()=>{fetch(url).then(setRows)},[])', 'useEffect(()=>load(),[])', 'useEffect(()=>{fetch(url).then(setRows);return ()=>ctrl.abort()},[])'],
  ['async function f(){try{await fetch(url)}finally{loading.value=false}}','async function f(){await fetch(url)}','async function f(){try{await fetch(url)}finally{if(active)loading.value=false}}'],
  ['function submit(){api.post(url)}','function load(){api.post(url)}','function submit(){if(busy)return;api.post(url)}'],
  ['try{work()}catch(e){rows=[]}', 'try{work()}catch(e){throw e}', 'const rows=[]'],
  ['total=rows.length','total=result.total','const size=rows.length'],
  ['const count=value||10','const count=value??10',"const text=label||'empty'"],
  ['setInterval(tick, 5)','const id=setInterval(tick, 5);clearInterval(id)','other.register(tick)'],
]
const react = [
  ['useEffect(()=>{fetch(url)})','useEffect(()=>{fetch(url)},[url])','useEffect(()=>{log()})'],
  ['useEffect(fn,[{}])','useEffect(fn,[ref])','useEffect(fn,[])'],
  ['function Page(){setRows([])}','function Page(){return rows}','function Page(){return ()=>setRows([])}'],
  ['useEffect(()=>setRows(props.rows),[props.rows])','useEffect(()=>log(props.rows),[])','const rows=props.rows'],
  ['useEffect(()=>{fetch(url)},[])','useEffect(()=>{log()},[])','useEffect(()=>{fetch(url);return ()=>ctrl.abort()},[])'],
  ['const el=<li key={index}/>','const el=<li key={row.id}/>','const el=<li key={row.index}/>'],
  ui[6],
  ['useEffect(()=>{store.subscribe(fn)},[])','useEffect(()=>{store.subscribe(fn);return ()=>store.unsubscribe(fn)},[])','useEffect(()=>{log()},[])'],
]
const vue = [
  ['onMounted(load);watch(id,load,{immediate:true})','onMounted(load);watch(id,load)','onMounted(load);watch(id,save,{immediate:true})'],
  ['watch(obj,fn,{deep:true})','watch(obj,fn)','watch(obj,fn,{deep:2})'],
  ['computed(()=>{x.value=3})','computed(()=>x.value)','computed(()=>x.value===3)'],
  ['const {x}=reactive({x:1})','const x=reactive({})','const {x}=toRefs(reactive({x:1}))'],
  ['watch(id,async()=>fetch(url))','watch(id,fn)','watch(id,async()=>{onWatcherCleanup(cancel);await fetch(url)})'],
  ['<div v-for="(x,i) in rows" :key="i"/>','<div v-for="x in rows" :key="x.id"/>','<div :id="i"/>'],
  ['<div>{{rows.sort()}}</div>','<div>{{sorted}}</div>','<div>{{rows.length}}</div>'],
  ['onActivated(()=>store.subscribe(fn))','onActivated(load)','onActivated(()=>store.subscribe(fn));onDeactivated(stop)'],
]
function uiFiles(write, prefix, samples) {
  samples.forEach((cases, index) => cases.forEach((body, i) => {
    const path = `${prefix}${String(index + 1).padStart(3, '0')}-${i}`
    if (prefix !== 'VUE') return write(`${path}.tsx`, body)
    write(`${path}.vue`, body.startsWith('<') ? `<template>${body}</template>` : `<script setup>${body}</script>`)
  }))
}
test('installed UI rules distinguish triggers, valid alternatives and boundary cases', t => {
  const { run, write } = install(t, 'frontend')
  uiFiles(write, 'FE', ui)
  uiFiles(write, 'REACT', react)
  uiFiles(write, 'VUE', vue)
  const result = run(0, '--design', '--full', '.')
  assert.equal(result.files, 96)
  const errors = []
  for (const [group, cases] of Object.entries({ FE: ui, REACT: react, VUE: vue })) {
    cases.forEach((row, index) => row.forEach((text, i) => {
      const id = group + String(index + 1).padStart(3, '0')
      const detected = result.findings.some(item => item.path.startsWith(`${id}-${i}.`) && item.rule === id)
      if (detected !== (i === 0)) errors.push([id, text, detected])
    }))
  }
  assert.deepEqual(errors, [])
  assert.ok(result.findings.some(i => i.rule === 'ARCH001' && i.path.startsWith('FE002-0')))
})

test('file baselines preserve ignored rules, resolution and machine-readable reports', t => {
  const { run, write, cwd } = install(t, 'frontend')
  write('test.js', ui[1][0])
  run(0, '--design', '--save-baseline', 'snapshot', 'test.js')
  write('test.js', '\n'+ui[1][0])
  assert.equal(run(0, '--design', '--baseline', 'snapshot', 'test.js').history, 3)
  write('test.js', ui[1][1])
  const report = run(0, '--design', '--baseline', 'snapshot', '--report-dir', 'output', 'test.js')
  assert.equal(report.resolved.length, 3)
  assert.match(readFileSync(join(cwd, 'output/findings.csv'), 'utf8'), /FE002/)
  assert.match(readFileSync(join(cwd, 'output/report.md'), 'utf8'), /resolved/)
  run(2, '--design', '--baseline', 'snapshot', '--skip', 'FE002', 'test.js')
  write('test.js', 'const bad = ;')
  run(2, '--design', '--full', 'test.js')
})

test('frontend design lint scans files from a Windows junction', { skip: process.platform !== 'win32' }, t => {
  const dir = makeTempDir('design junction ')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const actual = join(dir, 'project')
  const alias = join(dir, 'alias')
  mkdirSync(actual)
  symlinkSync(actual, alias, 'junction')
  writeFileSync(join(actual, 'test.js'), ui[1][0])

  const cli = join(skills, 'ae-frontend/scripts/lint.mjs')
  const result = spawnSync(process.execPath, [cli, '--design', '--full', '--json', 'test.js'], {
    cwd: alias, timeout: 180000, encoding: 'utf8',
  })
  assert.equal(result.status, 0, result.stderr + result.stdout)
  const report = JSON.parse(result.stdout)
  assert.equal(report.files, 1)
  assert.ok(report.findings.some(item => item.rule === 'FE002' && item.path === 'test.js'))
})

const examples = {
  python: ['py', 'async def load():\n    return requests.get(url)', 'async def load():\n    return await client.get(url)', 'ASYNC001'],
  go: ['go', 'package p\nfunc f(){ctx, _ := context.WithTimeout(p, t)}', 'package p\nfunc f(){ctx, cancel := context.WithTimeout(p, t); defer cancel()}', 'ASYNC003'],
  rust: ['rs', 'async fn f(){let g = m.lock().unwrap(); work().await;}', 'async fn f(){let g = m.lock().unwrap(); drop(g); work().await;}', 'ASYNC002'],
  c: ['c', 'void f(){char *p = malloc(50);}', 'void f(){char *p = malloc(50); free(p);}', 'RES001'],
  cpp: ['cpp', 'void f(){std::string_view v = std::string("str");}', 'void f(){std::string_view v = "str";}', 'RES001'],
  csharp: ['cs', 'class A { async Task F(){var r = task.Result;} }', 'class A { async Task F(){var r = await task;} }', 'ASYNC001'],
}
for (const [lang, [ext, bad, good, id]] of Object.entries(examples)) {
  test(`standalone ${lang} checks real syntax and valid alternatives`, t => {
    const { run, write } = install(t, 'backend')
    write(`bad.${ext}`, bad)
    write(`good.${ext}`, good)
    const result = run(0, lang, '--design', '--full', '.')
    assert.deepEqual(result.findings.filter(i => i.rule === id).map(i => i.path), [`bad.${ext}`])
  })
}

const dbCases = {
  DB001: ['for(Long x:ids) m.selectById(x);','m.selectById(id);','for(Long x:ids) use(x);'],
  DB002: ['for(Long x:ids) m.insert(x);','m.insert(id);','m.insertBatch(ids);'],
  DB003: ['for(Long x:ids) m.updateById(x);','m.updateById(id);','m.batchUpdate(ids);'],
  DB004: ['for(Long x:ids) m.deleteById(x);','m.deleteById(id);','m.deleteByIds(ids);'],
  DB005: ['ids.forEach(m::selectById);','m.selectById(id);','ids.forEach(this::use);'],
  DB006: ['for(Long x:ids) lookup(x);','lookup(id);','for(Long x:ids) use(x);'],
  DB007: ['m.selectById(id); m.selectById(id);','m.selectById(id);','m.selectById(id);m.selectById(other);'],
  DB008: ['ids.stream().map(m::selectById).distinct();','ids.stream().distinct();','m.selectByIds(ids);'],
  DB009: ['m.selectList(q).subList(0,1);','m.selectList(q);','ids.subList(0,1);'],
  DB010: ['for(Long x:ids)m.selectById(x);','m.selectByIds(ids);','for(Long x:ids)use(x);'],
  DB011: ['for(Row row:rows) lookupMany(row);','m.selectByIds(ids);','for(List<Long> batch:batches)m.selectByIds(batch);'],
  MEM001: ['for(Long x:ids)for(Long y:others)use(y);','for(Long x:ids)use(x);','for(Long x:ids)for(Long y:related(x))use(y);'],
  MEM002: ['ids.forEach(x->others.stream().findFirst());','ids.stream().findFirst();','ids.forEach(this::use);'],
  MEM003: ['for(Long x:ids)others.contains(x);','others.contains(id);','for(Long x:ids)set.contains(x);'],
  MEM004: ['for(Long x:ids)others.indexOf(x);','others.indexOf(id);','for(Long x:ids)map.get(x);'],
  WRITE008: ['for(List<Long> batch:batches)m.saveBatch(batch);','m.saveBatch(ids);','for(List<Long> batch:batches)m.selectByIds(batch);'],
  WRITE009: ['m.saveBatch(ids);','boolean ok=m.saveBatch(ids);','m.insert(id);'],
  ARCH002: ['m.legacy();','view.read();','if (fallback()) m.legacy();'],
}
const xmlCases = {
  SQL010: ['<select id="page">select id from t where a=1</select><select id="pageCount">select count(*) from t where b=1</select>',
    '<select id="page">select id from t where a=1</select><select id="pageCount">select count(*) from t where a=1</select>', '<select id="page">select id from t</select>'],
  SQL011: ['<resultMap id="r"><association select="load"/></resultMap>','<resultMap id="r"/>','<resultMap id="r"><association property="name"/></resultMap>'],
  SQL012: ['<select id="r">select id from t <where><if test="ok">a=1</if></where></select>', '<select id="r">select id from t where a=1</select>',
    '<select id="r"><bind name="ok" value="true"/>select id from t <where><if test="ok">a=1</if></where></select>'],
  WRITE003: ['<delete id="d">delete from t <where><if test="ok">a=1</if></where></delete>', '<delete id="d">delete from t where a=1</delete>', '<delete id="d">delete from t where a=1 limit 1</delete>'],
  WRITE004: ['<delete id="d"><foreach separator=";">delete from t where id=1</foreach></delete>', '<delete id="d">delete from t where id=1</delete>', '<delete id="d">delete from t where id in (<foreach separator=",">1</foreach>)</delete>'],
}
const complex = 'select distinct a.id from a join b on cast(a.id as char)=b.id join c on c.id=b.id join d on d.id=a.id join e on e.id=a.id'
const sqlCases = {
  SQL001: ['select id from t','select id from t where id=1','select id from t limit 1'],
  SQL002: ['select t.* from t','select id from t',"select '*' from t"],
  SQL003: ['select id from t where lower(name)=?', 'select id from t where name=?',"select id from t where name='lower(x)'"],
  SQL004: ["select id from t where name like '%end'", "select id from t where name like 'start%'", "select '%end' from t"],
  SQL005: ['select id from t limit 1','select id from t order by id limit 1','select id from t where id=1'],
  SQL006: ['select id from t where id in (1,2,3)','select id from t where id in (1,2)','select id from t where id=1'],
  SQL007: ['select a.id from a join b on a.id=b.id','select id from a',"select 'join' from a"],
  SQL008: ['select id from t where exists(select id from a where t.id=a.id)','select count(*) from a',"select 'select' from t"],
  SQL009: ['select distinct id from t','select id from t',"select 'distinct' from t"],
  SQL013: ["select id from t where a regexp 'secret-value'", 'select id from t where a=?',"select 'regexp' from t"],
  SQL014: ['select a.id from a join b on cast(a.id as char)=b.id','select a.id from a join b on a.id=b.id','select a.id from a join b on a.id=b.id where a.x=1 or a.y=1'],
  SQL015: [complex,complex.replace('distinct ',''),'select distinct id from t'],
  SQL016: ['select distinct id from t limit 20','select id from t limit 20','select distinct id from t'],
  ARCH001: [complex,complex.replace('distinct ',''),'select distinct id from t'],
  WRITE001: ['update t set a=1','update t set a=1 where id=1','update t set a=1 limit 2'],
  WRITE002: ['delete from t','delete from t where id=1','delete from t limit 2'],
  WRITE005: ['insert into t values(1),(2)','insert into t values(1)','insert into t select id from a'],
  WRITE006: ['update t set x=case when a=? then ? end where id=?','update t set x=? where id=?','select case when a=? then ? end from t'],
  WRITE007: ['update t set deleted=1 where id in (1,2)','update t set x=1 where id=1','delete from t where id=1'],
  WRITE010: ['select id from t for update','select id from t',"select 'for update' from t"],
  DDL001: ['create table t1 (id int)','create table t2 (id int primary key)','create table t3 (id int, primary key(id))'],
  DDL002: ['create index a on t4(x);create index b on t4(x,y)','create index a on t5(x)','create index a on t6(x);create index b on t6(y,x)'],
  DDL003: ['create index a on t7(x,y)','create index a on t8(x)','drop index a'],
  DDL004: ['create index a on t9(a,b,c,d,e,f)','create index a on t10(x)','create index b on t11(a,b,c,d,e)'],
  DDL005: ['create table t12 (a int references t(id))','create table t13(id int)','alter table t14 add a int'],
  DDL006: ['alter table t add x int','select id from t',"select 'alter table t' from t"],
  DDL007: ['update t set x=1','select id from t','create index a on t15(x)'],
  DDL008: ['create unique index a on t16(x)','create index a on t17(x)','select x,count(*) from t18 group by x having count(*)>1;create unique index a on t18(x)'],
  DDL009: ['update t19 set a=1','select count(*) from t20;update t20 set x=1','select count(*) from t21'],
  DDL010: ['drop table t','create table safe(id int)','alter table t add x int'],
}
function javaCase(name, body) {
  return `package sample;
    import java.util.List;
    class ${name} {
      OrderMapper m; List<Long> ids,others; List<Row> rows; List<List<Long>> batches;
      @Transactional void work(){${body}}
      private void lookup(Long id){m.selectById(id);}
      private void lookupMany(Row row){fetch(row.getKeys());}
      private void fetch(String json){List<Long> keys=parse(json); m.selectByIds(keys);}
    }`
}
function dataFixtures(write) {
  write('OrderMapper.java', 'package sample; import org.apache.ibatis.annotations.Mapper; @Mapper interface OrderMapper { void selectByIds(List ids); void legacy(); }')
  for (const [id, cases] of Object.entries(dbCases)) cases.forEach((body, i) => write(`${id}_${i}.java`, javaCase(`${id}_${i}`, body)))
  for (const [id, cases] of Object.entries(xmlCases)) cases.forEach((body, i) => write(`${id}_${i}.xml`, `<mapper namespace="x.${id}_${i}">${body}</mapper>`))
  for (const [id, cases] of Object.entries(sqlCases)) cases.forEach((body, i) => write(`${id.startsWith('DDL') ? 'migrations/' : ''}${id}_${i}.sql`, body))
}
test('53 data rules with failing, safe and boundary fixtures, including migration preflight and cross-method flow', t => {
  const { run, write, cwd } = install(t, 'backend', 'lint-data.mjs')
  mkdirSync(join(cwd, 'migrations'))
  dataFixtures(write)
  write('options.json', JSON.stringify({ listItems: 3, readModels: [{ old: 'sample.OrderMapper.legacy', recommended: 'sample.View.read', guards: ['fallback'] }] }))
  const result = run(1, '--full', '--report-dir', 'reports', '--config', 'options.json', '.')
  const ids = Object.keys({ ...sqlCases, ...dbCases, ...xmlCases })
  assert.equal(ids.length, 53)
  const mistakes = []
  for (const id of ids) {
    for (const i of [0, 1, 2]) {
      const found = result.findings.some(item => item.rule === id && item.path.includes(`${id}_${i}.`))
      if (found !== (i === 0)) mistakes.push(`${id}_${i}`)
    }
  }
  assert.deepEqual(mistakes, [])
  const batch = result.findings.find(item => item.rule === 'DB011')
  assert.equal(batch.level, 'error')
  assert.deepEqual(batch.evidence.callChain, ['work', 'lookupMany', 'fetch', 'm.selectByIds'])
  const sql = readFileSync(join(cwd, 'reports/sql-review.md'), 'utf8')
  assert.match(sql, /SQL013/)
  assert.doesNotMatch(sql + JSON.stringify(result), /secret-value/)
})

test('mutually exclusive mapper branches, early limits, configuration and unknown SQL remain distinguishable', t => {
  const { write, run } = install(t, 'backend', 'lint-data.mjs')
  write('index.xml', `<mapper namespace="sample.Query">
    <select id="choose">select a.id from a
    <choose><when test="useJoin">join b on cast(a.id as char)=b.id</when>
    <when test="useRegex">where name regexp 'token'</when><otherwise>order by id</otherwise></choose></select>
    <select id="bounded">with page as (select id from t order by id limit 3) select distinct id from page</select>
    <select id="fallback">select * from \${table} where name regexp 'token'</select>
  </mapper>`)
  write('options.json', JSON.stringify({ architectureRiskKinds: 2 }))
  const report = run(0, '--full', '--config', 'options.json', 'index.xml')
  const hits = report.findings.filter(item => item.member.endsWith('.choose')).map(i => i.rule)
  assert.ok(hits.includes('SQL013') && hits.includes('SQL014'))
  assert.ok(!hits.includes('ARCH001'))
  assert.ok(!report.findings.some(i => i.rule === 'SQL016' && i.member.endsWith('.bounded')))
  assert.ok(report.findings.some(i => i.rule === 'SQL013' && i.member.endsWith('.fallback')))
  assert.equal(report.coverage.complete, false)
  assert.doesNotMatch(JSON.stringify(report), /token/)
})

test('row queries worsen with another loop, while batch, lock and caching paths keep distinct evidence', t => {
  const { write, run } = install(t, 'backend', 'lint-data.mjs')
  write('OrderMapper.java', 'package sample; import org.apache.ibatis.annotations.Mapper; @Mapper interface OrderMapper {}')
  const body = 'for(Row row:rows) lookupMany(row);'
  write('Case.java', javaCase('Case', body))
  run(0, '--save-baseline', 'baseline', '.')
  write('Case.java', javaCase('Case', `for(Group group:groups){${body}}`))
  const report = run(1, '--baseline', 'baseline', '.')
  assert.ok(report.findings.some(item => item.rule === 'DB011' && item.state === 'worsened'))
  write('Case.java', javaCase('Case', 'for(Row row:rows) cache.computeIfAbsent(row.id(), id->m.selectByIds(row.keys()));'))
  assert.ok(run(0, '--full', '.').findings.some(i => i.rule === 'DB011' && i.level === 'review'))
})

test('standalone copies share the same CLI and comparison contracts', () => {
  for (const name of ['lint-data-inputs.mjs', 'lint-report.mjs', 'lint-run.mjs']) {
    const read = skill => readFileSync(join(skills, skill, 'scripts', name), 'utf8')
    assert.equal(read('ae-backend'), read('ae-frontend'))
  }
})

test('read model exceptions apply only to the configured fallback branch', t => {
  const { run, write } = install(t, 'backend', 'lint-data.mjs')
  const config = { readModels: [{ old: 'sample.OrderMapper.legacy', recommended: 'sample.View.read', guards: ['!enabled'] }] }
  write('config.json', JSON.stringify(config))
  write('Caller.java', `package sample;
    class Caller {
      OrderMapper m; View view;
      Object fallback(boolean enabled){ return enabled ? view.read() : m.legacy(); }
      Object normal(boolean enabled){ return enabled ? m.legacy() : view.read(); }
      Object callback(){ return view.read(() -> m.legacy()); }
      Object bypass(){ return m.legacy(); }
    }`)
  const args = ['--only', 'architecture', 'Caller.java']
  assert.equal(run(0, ...args).findings.length, 0)
  const items = run(0, '--config', 'config.json', ...args).findings
  assert.deepEqual(items.map(i => i.member), ['Caller.normal(boolean)', 'Caller.bypass()'])
})

test('frequent event layout reads after writes and helper-based fan-out', t => {
  const { write, run } = install(t, 'frontend')
  write('ui.js', `function load(row){return fetch(row.url)}
    Promise.all(rows.map(row=>load(row)));
    window.addEventListener('scroll',()=>{node.style.width='10px'; read(node.offsetWidth)})
    window.addEventListener('resize',()=>{read(node.offsetHeight);node.style.width='30px'})`)
  const result = run(0, '--design', '--full', 'ui.js')
  assert.deepEqual(result.findings.filter(i => i.rule === 'ARCH001').map(i => i.line), [2,3])
})
